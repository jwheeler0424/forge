type Deferred<T> = ReturnType<typeof Promise.withResolvers<T>>;
type Request = {
  started: Promise<void>;
  result: Promise<unknown>;
  release(): void;
};
export type Cleanup = {
  pid: number;
  reaped: boolean;
  exitCode: number | null;
  stdoutBytes: number;
  stderrBytes: number;
  reason: string;
  forced: boolean;
};
type Options = { deadlineMs?: number; drainMs?: number; outputLimit?: number };

class NativeChild {
  readonly ready = Promise.withResolvers<unknown>();
  readonly requests = new Map<number, { started: Deferred<void>; result: Deferred<unknown> }>();
  readonly record: Cleanup;
  readonly process: ReturnType<typeof Bun.spawn>;
  readonly done: Promise<void>;
  readonly events: string[] = [];
  private eventWaiters = new Map<string, Deferred<void>>();
  private sequence = 0;
  private stopping?: Promise<void>;
  private drainTimer?: ReturnType<typeof setTimeout>;
  private retired = false;
  private failure?: Error;

  constructor(
    fixture: string,
    mode: string,
    private options: Options,
  ) {
    if (!/^[a-z][a-z-]*$/.test(fixture)) throw new Error("Invalid fixture name");
    this.ready.promise.catch(() => {});
    this.process = Bun.spawn(
      [
        process.execPath,
        "--no-env-file",
        `--config=${import.meta.dir}/bunfig.toml`,
        "--no-install",
        `${import.meta.dir}/child.ts`,
        mode,
        fixture,
      ],
      {
        cwd: import.meta.dir,
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
        timeout: options.deadlineMs ?? 4_000,
        killSignal: "SIGKILL",
        ipc: (message) => this.receive(message),
        serialization: "json",
      },
    );
    this.record = {
      pid: this.process.pid,
      reaped: false,
      exitCode: null,
      stdoutBytes: 0,
      stderrBytes: 0,
      reason: "exit",
      forced: false,
    };
    const streams = Promise.all([
      this.read(this.process.stdout as ReadableStream<Uint8Array>, "stdoutBytes"),
      this.read(this.process.stderr as ReadableStream<Uint8Array>, "stderrBytes"),
    ]);
    const childProcess = this.process;
    const record = this.record;
    this.done = (async () => {
      record.exitCode = await childProcess.exited;
      clearTimeout(this.drainTimer);
      const error = this.failure ?? new Error(`Child exited (${record.exitCode})`);
      this.ready.reject(error);
      for (const pending of this.requests.values()) {
        pending.started.reject(error);
        pending.result.reject(error);
      }
      this.requests.clear();
      for (const waiter of this.eventWaiters.values()) waiter.reject(error);
      this.eventWaiters.clear();
      await streams;
      record.reaped = true;
    })();
  }

  private async read(stream: ReadableStream<Uint8Array>, key: "stdoutBytes" | "stderrBytes") {
    const reader = stream.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        this.record[key] += value.byteLength;
        if (this.record[key] > (this.options.outputLimit ?? 8_192)) {
          this.failure = new Error(`${key} output limit exceeded`);
          this.record.reason = "output-limit";
          this.process.kill("SIGKILL");
          await reader.cancel();
          break;
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  private receive(message: unknown) {
    if ((JSON.stringify(message)?.length ?? 0) > 8_192 || this.events.length > 64) {
      this.failure = new Error("IPC output limit exceeded");
      this.record.reason = "output-limit";
      this.process.kill("SIGKILL");
      return;
    }
    if (typeof message !== "object" || message === null || !("type" in message)) return;
    if (message.type === "signal") {
      if (!("name" in message) || typeof message.name !== "string") return;
      this.events.push(message.name);
      this.eventWaiters.get(message.name)?.resolve();
      this.eventWaiters.delete(message.name);
    } else if (message.type === "ready") {
      this.ready.resolve("value" in message ? message.value : undefined);
    } else if (message.type === "error" && (!("id" in message) || message.id === undefined)) {
      if (!("error" in message) || typeof message.error !== "string") return;
      this.failure = new Error(message.error);
      this.ready.reject(this.failure);
    } else {
      if (!("id" in message) || typeof message.id !== "number") return;
      if (message.type === "error" && (!("error" in message) || typeof message.error !== "string"))
        return;
      const pending = this.requests.get(message.id);
      if (!pending) return;
      if (message.type === "held") pending.started.resolve();
      if (message.type === "result" || message.type === "error") {
        if (message.type === "result")
          pending.result.resolve("value" in message ? message.value : undefined);
        else if ("error" in message && typeof message.error === "string")
          pending.result.reject(new Error(message.error));
        pending.started.resolve();
        this.requests.delete(message.id);
        if (this.retired && this.requests.size === 0) void this.stop("drained");
      }
    }
  }

  signal(name: string) {
    if (this.failure) return Promise.reject(this.failure);
    if (this.record.exitCode !== null || this.process.exitCode !== null) {
      return Promise.reject(
        new Error(`Child exited (${this.record.exitCode ?? this.process.exitCode})`),
      );
    }
    if (this.events.includes(name)) return Promise.resolve();
    const existing = this.eventWaiters.get(name);
    if (existing) return existing.promise;
    const waiter = Promise.withResolvers<void>();
    waiter.promise.catch(() => {});
    this.eventWaiters.set(name, waiter);
    return waiter.promise;
  }

  request(hold: boolean): Request {
    if (this.retired || this.stopping || this.record.exitCode !== null)
      throw new Error("Child unavailable");
    if (this.requests.size >= 16) throw new Error("Request limit exceeded");
    const id = ++this.sequence;
    const started = Promise.withResolvers<void>();
    const result = Promise.withResolvers<unknown>();
    started.promise.catch(() => {});
    result.promise.catch(() => {});
    this.requests.set(id, { started, result });
    this.process.send({ type: "request", id, hold });
    return {
      started: started.promise,
      result: result.promise,
      release: () => {
        if (this.requests.has(id) && !this.stopping) this.process.send({ type: "release", id });
      },
    };
  }

  retire() {
    this.retired = true;
    if (this.requests.size === 0) void this.stop("drained");
    else
      this.drainTimer = setTimeout(
        () => void this.stop("drain-deadline"),
        this.options.drainMs ?? 500,
      );
  }

  stop(reason: string) {
    if (this.stopping) return this.stopping;
    if (this.record.reason === "exit") this.record.reason = reason;
    clearTimeout(this.drainTimer);
    this.stopping = (async () => {
      const force = setTimeout(() => {
        if (this.process.exitCode === null) {
          this.record.forced = true;
          this.process.kill("SIGKILL");
        }
      }, 150);
      try {
        if (this.process.exitCode === null) {
          try {
            this.process.send({ type: "close" });
          } catch {
            this.process.kill("SIGKILL");
          }
        }
        await this.done;
      } finally {
        clearTimeout(force);
      }
    })();
    return this.stopping;
  }
}

export class RestartHarness {
  private children: NativeChild[] = [];
  private current?: NativeChild;
  private closed = false;
  private epoch = 0;
  private closing?: Promise<void>;

  constructor(private options: Options = {}) {}
  get currentPid() {
    return this.current?.record.pid;
  }
  get cleanup() {
    return this.children.map((child) => child.record);
  }
  get signals() {
    return this.children.flatMap((child) => child.events);
  }

  private spawn(fixture: string, mode: string) {
    if (this.closed) throw new Error("Harness closed");
    if (this.children.length >= 64) throw new Error("Child limit exceeded");
    const child = new NativeChild(fixture, mode, this.options);
    this.children.push(child);
    return child;
  }

  async baseline(fixture: string) {
    const child = this.spawn(fixture, "baseline");
    try {
      return await child.ready.promise;
    } finally {
      await child.stop("baseline-complete");
    }
  }

  async replace(fixture: string, signal?: AbortSignal) {
    if (signal?.aborted) throw new Error("Preparation aborted");
    const epoch = ++this.epoch;
    const candidate = this.spawn(fixture, "runner");
    const abort = () => void candidate.stop("preparation-aborted");
    signal?.addEventListener("abort", abort, { once: true });
    try {
      await candidate.ready.promise;
      if (this.closed || signal?.aborted || epoch !== this.epoch)
        throw new Error("Preparation superseded or aborted");
      const previous = this.current;
      this.current = candidate;
      previous?.retire();
    } catch (error) {
      await candidate.stop("preparation-failed");
      throw error;
    } finally {
      signal?.removeEventListener("abort", abort);
    }
  }

  request(hold = false) {
    if (this.closed || !this.current) throw new Error("No active child");
    return this.current.request(hold);
  }

  waitForSignal(name: string) {
    const candidate = this.children.at(-1);
    if (!candidate) throw new Error("No child");
    return candidate.signal(name);
  }

  close() {
    if (this.closing) return this.closing;
    this.closed = true;
    ++this.epoch;
    this.closing = Promise.all(this.children.map((child) => child.stop("close"))).then(() => {});
    return this.closing;
  }
}
