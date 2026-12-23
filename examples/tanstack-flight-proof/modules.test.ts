import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { join } from "node:path";
import {
  createTanStackFlightModules,
  loadFlightParser,
  lowerFlightServerFile,
} from "../../src/plugins/tanstack-flight-modules";

const root = import.meta.dir;
const source = join(root, "counter.tsx");
const boundary = {
  id: "counter",
  source,
  exports: ["Counter", "default"],
  artifact: "counter.mjs",
};

const parse = loadFlightParser(root);
const lower = (source: string) =>
  lowerFlightServerFile("src/actions.ts", source, parse, (name) => name);

test("plans inline Flight actions without exposing module exports", () => {
  const lowered = lower(`
    import { offset } from './state';
    function Provider() {
      async function add(value: number) { 'use server'; return value + offset; }
      return add;
    }
  `);
  expect(lowered?.exports.size).toBe(0);
  expect(lowered?.contents).toContain('"inline:Provider:add"');
});

test("binds provider parameters and earlier constants at the inline declaration", () => {
  const lowered = lower(`
    function Provider({ label }: { label: string }) {
      const offset = label.length;
      async function add(value: number) { 'use server'; return label + (offset + value + offset); }
      return add;
    }
  `);
  expect(lowered?.exports.size).toBe(0);
  expect(lowered?.contents).toContain('"inline:Provider:add"');
  expect(lowered?.contents).toContain("__forgeInlineFlightAction(label, offset, value: number)");
  expect(lowered?.contents).toContain(
    "__forgeBindFlightAction(__forgeInlineFlightAction, label, offset)",
  );
});

test("binds shared object captures supported by the pinned Parcel text serializer", async () => {
  const require = createRequire(join(root, "package.json"));
  const { encodeReply } = require("react-server-dom-parcel/client.browser") as {
    encodeReply(value: unknown): Promise<string | FormData>;
  };
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const runtime = new Function(
    "registerServerReference",
    generated.replace(/^import .*?;\n/, "").replaceAll("export ", "") +
      "\nreturn { registerFlightFileFunction, bindFlightFileFunction };",
  )((fn: unknown) => fn) as {
    registerFlightFileFunction(name: string, fn: typeof action, captures: number): typeof action;
    bindFlightFileFunction(fn: typeof action, ...captures: unknown[]): () => Promise<unknown>;
  };
  async function action(first: unknown, second: unknown) {
    return first === second;
  }
  const shared = { nested: ["value", 1] };
  const bound = runtime.bindFlightFileFunction(
    runtime.registerFlightFileFunction("0123456789abcdef01234567", action, 2),
    shared,
    shared,
  );
  expect(await bound()).toBe(true);
  const encoded = await encodeReply([shared, shared]);
  expect(typeof encoded).toBe("string");
  expect(encoded).toContain('"$0:0"');
});

test("dispatches shared object captures through the pinned Parcel decoder", async () => {
  const require = createRequire(join(root, "package.json"));
  const { encodeReply } = require("react-server-dom-parcel/client.browser") as {
    encodeReply(value: unknown): Promise<string | FormData>;
  };
  const shared = { nested: ["value", 1] };
  const encoded = await encodeReply([shared, shared]);
  expect(typeof encoded).toBe("string");
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const script = `${generated}
    async function action(first, second) {
      return first === second && first.nested[0] === "value" ? "identity preserved" : "identity lost";
    }
    registerFlightFileFunction("0123456789abcdef01234567", action, 2);
    const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
      method: "POST",
      headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:file#0123456789abcdef01234567" },
      body: ${JSON.stringify(encoded)}
    }));
    console.log(JSON.stringify({ status: response.status, body: await response.text() }));`;
  const process = Bun.spawn(["bun", "--no-env-file", "--conditions=react-server", "-e", script], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [output, error, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const result = JSON.parse(output) as { status: number; body: string };
  expect(result.status).toBe(200);
  expect(result.body).toContain("identity preserved");
});

test("dispatches the maximum capture count alongside bounded ordinary arguments", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const script = `${generated}
    async function action(...values) { return values.length; }
    registerFlightFileFunction("0123456789abcdef01234567", action, 32);
    bindFlightFileFunction(action, ...Array(32).fill(1));
    const results = [];
    for (const count of [1, 32, 33]) {
      const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
        method: "POST",
        headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:file#0123456789abcdef01234567" },
        body: JSON.stringify([...Array(32).fill(1), ...Array(count).fill("argument")])
      }));
      results.push({ status: response.status, body: await response.text() });
    }
    console.log(JSON.stringify(results));`;
  const process = Bun.spawn(["bun", "--no-env-file", "--conditions=react-server", "-e", script], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [output, error, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const results = JSON.parse(output) as { status: number; body: string }[];
  expect(results.map((result) => result.status)).toEqual([200, 200, 400]);
  expect(results[0]!.body).toContain("33");
  expect(results[1]!.body).toContain("64");
});

test("round-trips Parcel numeric capture markers without losing values", async () => {
  const require = createRequire(join(root, "package.json"));
  const { encodeReply } = require("react-server-dom-parcel/client.browser") as {
    encodeReply(value: unknown): Promise<string | FormData>;
  };
  const encoded = await encodeReply([
    { negativeZero: -0, nan: NaN, infinity: Infinity, negativeInfinity: -Infinity, bigint: 123n },
  ]);
  expect(typeof encoded).toBe("string");
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const script = `${generated}
    async function action(value) {
      return Object.is(value.negativeZero, -0) && Number.isNaN(value.nan) &&
        value.infinity === Infinity && value.negativeInfinity === -Infinity && value.bigint === 123n ? "exact" : "lost";
    }
    registerFlightFileFunction("0123456789abcdef01234567", action, 1);
    bindFlightFileFunction(action, { negativeZero: -0, nan: NaN, infinity: Infinity, negativeInfinity: -Infinity, bigint: 123n });
    const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
      method: "POST",
      headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:file#0123456789abcdef01234567" },
      body: ${JSON.stringify(encoded)}
    }));
    console.log(JSON.stringify({ status: response.status, body: await response.text() }));`;
  const process = Bun.spawn(["bun", "--no-env-file", "--conditions=react-server", "-e", script], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [output, error, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const result = JSON.parse(output) as { status: number; body: string };
  expect(result.status).toBe(200);
  expect(result.body).toContain("exact");
});

test("real Flight runtime rejects cyclic captures and oversized encoded arguments", async () => {
  const require = createRequire(join(root, "package.json"));
  const { encodeReply } = require("react-server-dom-parcel/client.browser") as {
    encodeReply(value: unknown): Promise<string | FormData>;
  };
  const atLimit = await encodeReply(["x".repeat(16_380)]);
  const overLimit = await encodeReply(["x".repeat(16_381)]);
  expect(typeof atLimit).toBe("string");
  expect(typeof overLimit).toBe("string");
  expect(new TextEncoder().encode(atLimit as string).length).toBe(16_384);
  expect(new TextEncoder().encode(overLimit as string).length).toBe(16_385);
  expect(atLimit).toBe(JSON.stringify(["x".repeat(16_380)]));
  expect(overLimit).toBe(JSON.stringify(["x".repeat(16_381)]));
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const script = `${generated}
    let calls = 0;
    async function action(value) { calls++; return value.length; }
    registerFlightFileFunction("0123456789abcdef01234567", action, 1);
    const cycle = {}; cycle.self = cycle;
    let cyclicRejected = false;
    try { bindFlightFileFunction(action, cycle); } catch { cyclicRejected = true; }
    const statuses = [];
    for (const length of [16_380, 16_381]) {
      const body = JSON.stringify(["x".repeat(length)]);
      const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
        method: "POST",
        headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:file#0123456789abcdef01234567" },
        body
      }));
      statuses.push(response.status);
      await response.body?.cancel();
    }
    console.log(JSON.stringify({ cyclicRejected, statuses, calls }));`;
  const process = Bun.spawn(["bun", "--no-env-file", "--conditions=react-server", "-e", script], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [output, error, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  expect(JSON.parse(output)).toEqual({ cyclicRejected: true, statuses: [200, 413], calls: 1 });
});

test("bounds encoded captures before binding and leaves room for call arguments", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const script = `${generated}
    async function action(capture, argument) { return capture.length + argument.length; }
    registerFlightFileFunction("0123456789abcdef01234567", action, 1);
    const accepted = "x".repeat(16_380);
    const rejected = "x".repeat(16_381);
    bindFlightFileFunction(action, accepted);
    let oversizedRejected = false;
    try { bindFlightFileFunction(action, rejected); } catch { oversizedRejected = true; }
    const results = [];
    for (const length of [16_380, 16_381]) {
      const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
        method: "POST",
        headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:file#0123456789abcdef01234567" },
        body: JSON.stringify([accepted, "y".repeat(length)])
      }));
      results.push({ status: response.status, body: await response.text() });
    }
    console.log(JSON.stringify({ oversizedRejected, results }));`;
  const process = Bun.spawn(["bun", "--no-env-file", "--conditions=react-server", "-e", script], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [output, error, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const result = JSON.parse(output) as {
    oversizedRejected: boolean;
    results: { status: number; body: string }[];
  };
  expect(result.oversizedRejected).toBe(true);
  expect(result.results.map((entry) => entry.status)).toEqual([200, 413]);
  expect(result.results[0]!.body).toContain("32760");
});

test("matches Parcel byte boundaries for escaped, multibyte, and shared captures", async () => {
  const require = createRequire(join(root, "package.json"));
  const { encodeReply } = require("react-server-dom-parcel/client.browser") as {
    encodeReply(value: unknown): Promise<string | FormData>;
  };
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const runtime = new Function(
    "registerServerReference",
    generated.replace(/^import .*?;\n/, "").replaceAll("export ", "") +
      "\nreturn { registerFlightFileFunction, bindFlightFileFunction };",
  )((fn: unknown) => fn) as {
    registerFlightFileFunction(
      name: string,
      fn: () => Promise<void>,
      captures: number,
    ): () => Promise<void>;
    bindFlightFileFunction(fn: () => Promise<void>, ...captures: unknown[]): unknown;
  };
  const action = runtime.registerFlightFileFunction("0123456789abcdef01234567", async () => {}, 1);
  const size = async (value: unknown) => {
    const encoded = await encodeReply([value]);
    if (typeof encoded !== "string") throw new Error("Expected Parcel text encoding");
    return new TextEncoder().encode(encoded).byteLength;
  };
  const shared = { value: "" };
  for (const value of [
    "é".repeat(8190),
    '"'.repeat(8190),
    "$" + "x".repeat(16_378),
    [shared, shared],
  ]) {
    if (Array.isArray(value)) {
      shared.value = "x".repeat(16_384 - (await size(value)));
    }
    expect(await size(value)).toBe(16_384);
    expect(() => runtime.bindFlightFileFunction(action, value)).not.toThrow();
    const oversized = Array.isArray(value) ? ((shared.value += "x"), value) : value + "x";
    expect(await size(oversized)).toBeGreaterThan(16_384);
    expect(() => runtime.bindFlightFileFunction(action, oversized)).toThrow(
      "compatible plain-data",
    );
  }
});

test("renders and calls a captured reference through the pinned Parcel codecs", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const script = `${generated}
    async function action(first, second) { return first === second; }
    registerFlightFileFunction("0123456789abcdef01234567", action, 2);
    const shared = { nested: ["value", 1], negativeZero: -0, nan: NaN, infinity: Infinity, negativeInfinity: -Infinity, bigint: 123n };
    const bound = bindFlightFileFunction(action, shared, shared);
    const stream = renderToReadableStream(bound, { onError: () => {} });
    console.log(JSON.stringify(await new Response(stream).text()));`;
  const process = Bun.spawn(["bun", "--no-env-file", "--conditions=react-server", "-e", script], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [output, error, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const require = createRequire(join(root, "package.json"));
  const codec = require("react-server-dom-parcel/client.browser") as {
    setServerCallback(callback: (id: string, args: unknown[]) => unknown): void;
    createFromReadableStream(
      stream: ReadableStream<Uint8Array>,
    ): Promise<(...args: unknown[]) => Promise<unknown>>;
    encodeReply(value: unknown): Promise<string | FormData>;
  };
  let received: unknown[] = [];
  codec.setServerCallback((_id, args) => {
    received = args;
    return Promise.resolve("called");
  });
  const previous = Object.getOwnPropertyDescriptor(globalThis, "parcelRequire");
  Object.defineProperty(globalThis, "parcelRequire", { value: { meta: {} }, configurable: true });
  try {
    const reference = await codec.createFromReadableStream(
      new Response(JSON.parse(output) as string).body!,
    );
    expect(await reference()).toBe("called");
    expect(received[0]).toBe(received[1]);
    expect(received[0]).toEqual({
      nested: ["value", 1],
      negativeZero: -0,
      nan: NaN,
      infinity: Infinity,
      negativeInfinity: -Infinity,
      bigint: 123n,
    });
    expect(Object.is((received[0] as { negativeZero: number }).negativeZero, -0)).toBe(true);
    expect(typeof (await codec.encodeReply(received))).toBe("string");
  } finally {
    if (previous) Object.defineProperty(globalThis, "parcelRequire", previous);
    else Reflect.deleteProperty(globalThis, "parcelRequire");
  }
});

test("generated browser callback posts Parcel text for shared captures", async () => {
  const require = createRequire(join(root, "package.json"));
  const { encodeReply } = require("react-server-dom-parcel/client.browser") as {
    encodeReply(value: unknown): Promise<string | FormData>;
  };
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    actionEndpoint: "/action",
  }).source("browser", "virtual:tanstack-rsc-browser-decode");
  let callback: ((id: string, args: unknown[]) => Promise<unknown>) | undefined;
  let posted: RequestInit | undefined;
  new Function(
    "codec",
    "globalThis",
    "fetch",
    "location",
    generated.replace(/^import .*?;\n/, "").replaceAll("export ", ""),
  )(
    {
      encodeReply,
      setServerCallback(value: typeof callback) {
        callback = value;
      },
      createFromFetch() {
        return Promise.resolve("decoded");
      },
    },
    {},
    async (_url: string, init: RequestInit) => {
      posted = init;
      return new Response("result", { headers: { "content-type": "text/x-component" } });
    },
    { pathname: "/" },
  );
  const shared = { nested: [1, "$value"] };
  expect(await callback!("forge:file#action", [shared, shared])).toBe("decoded");
  expect(posted?.body).toBe(await encodeReply([shared, shared]));
  expect(posted?.headers).toEqual({
    "content-type": "text/plain",
    "x-forge-flight-action": "forge:file#action",
  });
  await expect(callback!("forge:file#action", [new Map([["key", "value"]])])).rejects.toThrow(
    "text-encoded Server Function arguments",
  );
});

test("captured references remain unavailable to native form dispatch", async () => {
  const id = "forge:file#0123456789abcdef01234567";
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", id]]),
  }).source("rsc", "forge-start:flight-functions");
  const script = `${generated}
    async function action() {}
    registerFlightFileFunction("0123456789abcdef01234567", action, 1);
    const response = await dispatchNativeForm(new Request("https://example.test/form", { method: "POST" }));
    console.log(response.status);`;
  const process = Bun.spawn(["bun", "--no-env-file", "--conditions=react-server", "-e", script], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [output, error, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  expect(output.trim()).toBe("404");
});

test("dispatches ordinary actions and native forms from the same registry", async () => {
  const id = "forge:action#submit";
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", id]]),
  }).source("rsc", "forge-start:flight-functions");
  const script = `${generated}
    registerFlightServerFunction("plain", async (value) => "action:" + value);
    registerFlightServerFunction("submit", async (previous, fields) => previous + Number(fields.get("amount")));
    const action = await dispatchFlightServerFunction(new Request("https://example.test/action", {
      method: "POST",
      headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:action#plain" },
      body: JSON.stringify(["ok"])
    }));
    const fields = new FormData();
    fields.set("amount", "3");
    fields.set("$ACTION_REF_forge", "");
    fields.set("$ACTION_forge:0", JSON.stringify({ id: ${JSON.stringify(id)}, bound: "$@1" }));
    fields.set("$ACTION_forge:1", JSON.stringify([2]));
    fields.set("$ACTION_KEY", "p/form");
    const form = await dispatchNativeForm(new Request("https://example.test/form", {
      method: "POST", headers: { origin: "https://example.test" }, body: fields
    }));
    console.log(JSON.stringify({ status: action.status, body: await action.text(), form }));`;
  const process = Bun.spawn(["bun", "--no-env-file", "--conditions=react-server", "-e", script], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [output, error, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  const result = JSON.parse(output) as { status: number; body: string; form: unknown };
  expect(result.status).toBe(200);
  expect(result.body).toContain("action:ok");
  expect(result.form).toEqual([5, "p/form", id, 0]);
});

test("aborts stalled action and form body reads even when cancellation stalls", async () => {
  const id = "forge:action#submit";
  const generated = createTanStackFlightModules({
    root,
    boundaries: [],
    nativeForms: new Map([["/form", id]]),
  }).source("rsc", "forge-start:flight-functions");
  let expire: (() => void) | undefined;
  let timerCleared = false;
  const runtime = new Function(
    "registerServerReference",
    "setTimeout",
    "clearTimeout",
    generated.replace(/^import .*?;\n/, "").replaceAll("export ", "") +
      "\nreturn { registerFlightServerFunction, dispatchFlightServerFunction, dispatchNativeForm };",
  )(
    (fn: unknown) => fn,
    (callback: () => void, delay: number) => {
      expect(delay).toBe(10_000);
      expire = callback;
      return 42;
    },
    (timer: number) => {
      expect(timer).toBe(42);
      timerCleared = true;
    },
  ) as {
    registerFlightServerFunction(name: string, fn: () => Promise<void>): void;
    dispatchFlightServerFunction(request: Request): Promise<Response>;
    dispatchNativeForm(request: Request): Promise<Response>;
  };
  let calls = 0;
  runtime.registerFlightServerFunction("submit", async () => {
    calls++;
  });
  for (const kind of ["action", "form"]) {
    for (const reason of ["request", "timeout"]) {
      timerCleared = false;
      const controller = new AbortController();
      let canceled = false;
      let released = false;
      let finishRead: ((result: ReadableStreamReadResult<Uint8Array>) => void) | undefined;
      const request = {
        method: "POST",
        url: "https://example.test/form",
        signal: controller.signal,
        headers: new Headers({
          origin: "https://example.test",
          "content-type": kind === "form" ? "multipart/form-data; boundary=example" : "text/plain",
          "x-forge-flight-action": id,
        }),
        body: {
          getReader: () => ({
            read: () =>
              new Promise((resolve) => {
                finishRead = resolve;
              }),
            cancel: () => {
              canceled = true;
              return new Promise(() => {});
            },
            releaseLock: () => {
              released = true;
            },
          }),
        },
      } as unknown as Request;
      const response =
        kind === "form"
          ? runtime.dispatchNativeForm(request)
          : runtime.dispatchFlightServerFunction(request);
      if (reason === "request") controller.abort();
      else expire?.();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const status = await Promise.race([
        response.then((value) => value.status),
        new Promise<string>((resolve) => {
          timer = setTimeout(() => resolve("stalled"), 100);
        }),
      ]);
      clearTimeout(timer);
      finishRead?.({ done: true, value: undefined });
      await response;
      expect({ kind, reason, status, canceled, released, timerCleared }).toEqual({
        kind,
        reason,
        status: 408,
        canceled: true,
        released: true,
        timerCleared: true,
      });
    }
  }
  expect(calls).toBe(0);
});

test("rejects captures that cannot round-trip as plain Parcel text data", () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const runtime = new Function(
    "registerServerReference",
    generated.replace(/^import .*?;\n/, "").replaceAll("export ", "") +
      "\nreturn { registerFlightFileFunction, bindFlightFileFunction };",
  )((fn: unknown) => fn) as {
    registerFlightFileFunction(
      name: string,
      fn: () => Promise<void>,
      captures: number,
    ): () => Promise<void>;
    bindFlightFileFunction(fn: () => Promise<void>, ...captures: unknown[]): unknown;
  };
  const action = runtime.registerFlightFileFunction("0123456789abcdef01234567", async () => {}, 1);
  expect(() => runtime.bindFlightFileFunction(action)).toThrow("compatible plain-data");
  expect(() => runtime.bindFlightFileFunction(action, 1, 2)).toThrow("compatible plain-data");
  expect(() => runtime.bindFlightFileFunction(async () => {}, 1)).toThrow("compatible plain-data");
  const sparse = Array(1);
  Object.defineProperty(sparse, "extra", { value: "lost", enumerable: true });
  const cycle: { self?: unknown } = {};
  cycle.self = cycle;
  const getter = Object.defineProperty({}, "value", { enumerable: true, get: () => 1 });
  for (const value of [
    undefined,
    10n ** 300n,
    Symbol("value"),
    () => {},
    new Date(),
    new Map(),
    Object.create(null),
    { value: undefined },
    { "a:b": 1 },
    { constructor: 1 },
    { [Symbol("value")]: 1 },
    getter,
    cycle,
    sparse,
  ]) {
    expect(() => runtime.bindFlightFileFunction(action, value)).toThrow("compatible plain-data");
  }
});

test("rejects untrusted Parcel tokens and non-capture object arguments", async () => {
  const generated = createTanStackFlightModules({ root, boundaries: [] }).source(
    "rsc",
    "forge-start:flight-functions",
  );
  const models = [
    '[{"x":1},"$0:0"]',
    '[{"x":1},"$$@1"]',
    '[{"x":1},"$@1"]',
    '[{"x":"$0:0"},null]',
    '[{"x":1},"$0:0:constructor"]',
    '[{"__proto__":{"polluted":true}},null]',
    '[{"constructor":{}},null]',
    '[{"x":1},{"not":"a scalar argument"}]',
  ];
  const script = `${generated}
    async function action() { return "ok"; }
    registerFlightFileFunction("0123456789abcdef01234567", action, 1);
    const statuses = [];
    for (const body of ${JSON.stringify(models)}) {
      const response = await dispatchFlightServerFunction(new Request("https://example.test/action", {
        method: "POST",
        headers: { origin: "https://example.test", "content-type": "text/plain", "x-forge-flight-action": "forge:file#0123456789abcdef01234567" },
        body
      }));
      statuses.push(response.status);
      await response.body?.cancel();
    }
    console.log(JSON.stringify(statuses));`;
  const process = Bun.spawn(["bun", "--no-env-file", "--conditions=react-server", "-e", script], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [output, error, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  expect({ exitCode, error }).toEqual({ exitCode: 0, error: "" });
  expect(JSON.parse(output)).toEqual([400, 200, 400, 400, 400, 400, 400, 400]);
});

test.each([
  ["let offset = 1;", "", 'captures unsupported local binding "offset"'],
  ["", "const offset = 1;", 'captures unsupported local binding "offset"'],
  ["const offset = 1; const early = add;", "", "referenced before its declaration"],
])(
  "rejects inline captures that cannot bind at the declaration: %s %s",
  (before, after, reason) => {
    expect(() =>
      lower(`
    function Provider() {
      ${before}
      async function add() { 'use server'; return offset; }
      ${after}
      return add;
    }
  `),
    ).toThrow(reason);
  },
);

test.each([
  ["return value;", "value = offset", 'captures local binding "offset" in action parameters'],
  [
    "return value; const offset = 1;",
    "value = offset",
    'captures local binding "offset" in action parameters',
  ],
  ["offset++;", "", "cannot hoist UpdateExpression"],
  ["return arguments;", "", "cannot hoist arguments"],
  ["return eval('offset');", "", "cannot hoist eval"],
])("fails closed on unsafe inline action body: %s (%s)", (body, params, reason) => {
  expect(() =>
    lower(`
    function Provider(offset: number) {
      async function add(${params}) { 'use server'; ${body} }
      return add;
    }
  `),
  ).toThrow(reason);
});

test("registers only direct value exports of a file-level use server module", () => {
  const lowered = lower(`
    // Leading comment
    'use server'
    export type Input = string;
    async function helper() {}
    export async function first(input: Input) { return input; }
    export async function second() {}
  `);
  expect(lowered?.contents).toContain('__forgeRegisterFlightFile("first", first)');
  expect(lowered?.contents).toContain('__forgeRegisterFlightFile("second", second)');
  expect(lowered?.contents).not.toContain('__forgeRegisterFlightFile("helper", helper)');
  expect(lowered?.contents).not.toContain('__forgeRegisterFlightFile("Input", Input)');
  expect(() => lower('export async function nested() { "use server"; }')).toThrow(
    "file-level directive",
  );
  expect(lower('"use server"\n+ other; export async function valid() {}')).toBeUndefined();
  expect(lower('const text = "use server"; export async function valid() {}')).toBeUndefined();
});

test("plans runtime export names around unique defining async bindings", () => {
  const lowered = lower(`
    'use strict';
    /* module directive */ "use server";
    const bait = /export async function unrelated/;
    export default async function (value: string) { return value; }
    export const save = (async <Value,>(value: Value) => value) satisfies Function;
    async function local() { return bait; }
    export { local as renamed, local as again, save as alias };
    export { type Input } from './types';
  `);
  expect([...lowered!.exports]).toEqual([
    ["default", "default"],
    ["save", "save"],
    ["renamed", "local"],
    ["again", "local"],
    ["alias", "save"],
  ]);
  expect(lowered?.contents.match(/__forgeRegisterFlightFile\(/g)).toHaveLength(3);
  expect(lowered?.contents).toContain('__forgeRegisterFlightFile("local", local)');
  expect(lowered?.contents).not.toContain('__forgeRegisterFlightFile("again",');
});

test.each([
  "export function sync() {}",
  "export const value = 42;",
  "export async function* generator() {}",
  "export let action = async () => {};",
  "const action = Promise.resolve; export { action };",
  'export { action } from "./other";',
  'export * from "./other";',
  'export async function action() {} export /* gap */ * /* gap */ from "./other";',
  "const fake = `export async function sync() {}`; export function sync() {}",
  'export async function action() { return "use server"; } export const invalid = 1;',
])("fails closed on unsupported use server exports: %s", (source) => {
  expect(() => lower(`"use server"; ${source}`)).toThrow("unsupported Flight use server export");
});

test("lowers a default arrow without colliding with escaped identifiers", () => {
  const lowered = lower(String.raw`"use server";
    const \u005f_forgeDefaultFlightFile = 12;
    const \u005f_forgeRegisterFlightFile = 30;
    export default (async () => __forgeDefaultFlightFile + __forgeRegisterFlightFile);
  `);
  expect(lowered?.exports.get("default")).toBe("default");
  expect(lowered?.contents).toContain(
    '__forgeRegisterFlightFile_("default", __forgeDefaultFlightFile_)',
  );
  expect(new Bun.Transpiler({ loader: "ts" }).scan(lowered!.contents).exports).toEqual(["default"]);
});

test("generates graph-specific modules and stable Parcel references", () => {
  const modules = createTanStackFlightModules({ root, boundaries: [boundary] });
  expect(modules.source("rsc", "virtual:tanstack-rsc-runtime")).toContain(
    "react-server-dom-parcel/server.node",
  );
  expect(modules.source("browser", "virtual:tanstack-rsc-browser-decode")).toContain(
    "react-server-dom-parcel/client.browser",
  );
  expect(modules.source("ssr", "virtual:tanstack-rsc-ssr-decode")).toContain(
    "react-server-dom-parcel/client.node",
  );
  expect(modules.source("ssr", "#tanstack-start-plugin-adapters")).toContain(
    "/serialization/server",
  );
  expect(modules.source("browser", "virtual:tanstack-start-plugin-adapters/client")).toContain(
    "/serialization/client",
  );
  expect(modules.referenceSource(source)).toContain(
    'createClientReference("forge:counter", "default", ["forge:counter"])',
  );
  expect(() => modules.source("browser", "virtual:tanstack-rsc-runtime")).toThrow("browser graph");
  expect(() => modules.source("rsc", "#tanstack-start-plugin-adapters")).toThrow("rsc graph");
});

test("rejects ambiguous boundaries and paths outside the owned root", () => {
  expect(() => createTanStackFlightModules({ root, boundaries: [boundary, boundary] })).toThrow(
    "Duplicate",
  );
  expect(() =>
    createTanStackFlightModules({
      root,
      boundaries: [{ ...boundary, source: join(root, "..", "counter.tsx") }],
    }),
  ).toThrow("outside");
  expect(() =>
    createTanStackFlightModules({
      root,
      boundaries: [{ ...boundary, artifact: "../counter.mjs" }],
    }),
  ).toThrow("artifact");
});
