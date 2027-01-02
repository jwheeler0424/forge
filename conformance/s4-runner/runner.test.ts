import { afterAll, afterEach, expect, test } from "bun:test";
import { RestartHarness, type Cleanup } from "./harness.ts";

const harnesses: RestartHarness[] = [];
const evidence: Cleanup[] = [];
function create(options: ConstructorParameters<typeof RestartHarness>[0] = {}) {
  const harness = new RestartHarness(options);
  harnesses.push(harness);
  return harness;
}

async function bounded<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Signal wait did not settle")), 1_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

afterEach(async () => {
  await Promise.all(harnesses.map((harness) => harness.close()));
  for (const harness of harnesses.splice(0)) {
    for (const record of harness.cleanup) {
      expect(record.reaped).toBe(true);
      expect(record.exitCode).not.toBeNull();
      let absent = false;
      try {
        process.kill(record.pid, 0);
      } catch (error: unknown) {
        absent =
          typeof error === "object" && error !== null && "code" in error && error.code === "ESRCH";
      }
      expect(absent).toBe(true);
      evidence.push(record);
    }
  }
});

afterAll(() => {
  console.log(
    `S4 cleanup: ${evidence.length} children awaited; ${evidence.length} PIDs absent (ESRCH); 0 retained children`,
  );
  console.log(
    `S4 runtime: Bun ${Bun.version} (${Bun.revision}), ${process.platform}/${process.arch}`,
  );
});

test("replacement pins existing requests to the old native child", async () => {
  const harness = create();
  try {
    await harness.replace("version-one");
    const oldPid = harness.currentPid;
    const held = harness.request(true);
    await held.started;
    await harness.replace("version-two");
    expect(harness.currentPid).not.toBe(oldPid);
    expect(await harness.request().result).toEqual({ version: 2 });
    held.release();
    expect(await held.result).toEqual({ version: 1 });
  } finally {
    await harness.close();
  }
  expect(harness.cleanup.every((entry) => entry.reaped)).toBe(true);
  expect(harness.cleanup).toHaveLength(2);
}, 10_000);

const semanticCases = [
  ["cycles", { left: "left", right: "right", roundTrip: "left" }],
  ["live-bindings", { before: 1, imported: 2, namespace: 2 }],
  ["concurrent-imports", { sameNamespace: true, sameSingleton: true, evaluations: 1 }],
  ["tla-overlap", { started: ["left", "right"], completed: ["left", "right"] }],
  ["externals", { local: "local-external", builtin: "fixture.txt" }],
] as const;

for (const [fixture, expected] of semanticCases) {
  test(`native baseline equals fresh runner: ${fixture}`, async () => {
    const harness = create();
    const baseline = await harness.baseline(fixture);
    expect(baseline).toEqual(expected);
    await harness.replace(fixture);
    expect(await harness.request().result).toEqual(baseline);
    expect(harness.cleanup[0]!.pid).not.toBe(harness.currentPid);
    if (fixture === "tla-overlap") {
      expect(harness.signals.filter((name) => name === "left-started")).toHaveLength(2);
      expect(harness.signals.filter((name) => name === "right-started")).toHaveLength(2);
    }
  }, 10_000);
}

test("restart of the identical immutable fixture releases its module state", async () => {
  const harness = create();
  expect(await harness.baseline("state")).toEqual({ count: 1 });
  await harness.replace("state");
  const firstPid = harness.currentPid;
  expect(await harness.request().result).toEqual({ count: 1 });
  expect(await harness.request().result).toEqual({ count: 2 });
  await harness.replace("state");
  expect(harness.currentPid).not.toBe(firstPid);
  expect(await harness.request().result).toEqual({ count: 1 });
}, 10_000);

test("native TLA rejection during preparation retains last-good requests", async () => {
  const harness = create();
  await harness.replace("version-one");
  const oldPid = harness.currentPid;
  await expect(harness.baseline("rejection")).rejects.toThrow("fixture-rejection");
  await expect(harness.replace("rejection")).rejects.toThrow("fixture-rejection");
  expect(harness.currentPid).toBe(oldPid);
  expect(await harness.request().result).toEqual({ version: 1 });
  expect(harness.cleanup.slice(1).every((entry) => entry.reaped)).toBe(true);
}, 10_000);

test("request rejection does not kill or replace the active runtime", async () => {
  const harness = create();
  await harness.replace("request-rejection");
  const pid = harness.currentPid;
  await expect(harness.request().result).rejects.toThrow("request-rejection");
  expect(harness.currentPid).toBe(pid);
  await expect(harness.request().result).rejects.toThrow("request-rejection");
}, 10_000);

test("sequential TLA control cannot cross the independent two-party barrier", async () => {
  const harness = create();
  const preparing = harness.replace("tla-sequential");
  const rejected = expect(preparing).rejects.toThrow("Child exited");
  await harness.waitForSignal("left-started");
  expect(harness.signals).toEqual(["left-started"]);
  expect(harness.currentPid).toBeUndefined();
  await harness.close();
  await rejected;
}, 10_000);

test("signal regression: concurrent waitForSignal callers observe the same native event", async () => {
  const harness = create();
  const preparing = harness.replace("tla-sequential");
  const rejected = expect(preparing).rejects.toThrow("Child exited");
  try {
    const first = harness.waitForSignal("left-started");
    const second = harness.waitForSignal("left-started");
    await expect(bounded(Promise.all([first, second]))).resolves.toEqual([undefined, undefined]);
    expect(harness.signals).toEqual(["left-started"]);
  } finally {
    await harness.close();
    await rejected;
  }
}, 10_000);

test("signal regression: close rejects every concurrent pending signal wait", async () => {
  const harness = create();
  await harness.replace("version-one");
  const rejected = Promise.all([
    expect(bounded(harness.waitForSignal("never-emitted"))).rejects.toThrow("Child exited"),
    expect(bounded(harness.waitForSignal("never-emitted"))).rejects.toThrow("Child exited"),
  ]);
  await harness.close();
  await rejected;
}, 10_000);

test("signal regression: late wait after native child exit rejects without registration", async () => {
  const harness = create();
  await harness.baseline("version-one");
  expect(harness.cleanup[0]!.reaped).toBe(true);
  await expect(bounded(harness.waitForSignal("never-emitted"))).rejects.toThrow("Child exited");
}, 10_000);

test("signal regression: late wait after terminal preparation failure preserves the error", async () => {
  const harness = create();
  await expect(harness.replace("rejection")).rejects.toThrow("fixture-rejection");
  expect(harness.cleanup[0]!.reaped).toBe(true);
  await expect(bounded(harness.waitForSignal("never-emitted"))).rejects.toThrow(
    "fixture-rejection",
  );
}, 10_000);

test("cancelled preparation leaves old child serving and reaps candidate", async () => {
  const harness = create();
  await harness.replace("version-one");
  const oldPid = harness.currentPid;
  const controller = new AbortController();
  const preparing = harness.replace("tla-sequential", controller.signal);
  const rejected = expect(preparing).rejects.toThrow("Child exited");
  await harness.waitForSignal("left-started");
  controller.abort();
  await rejected;
  expect(harness.currentPid).toBe(oldPid);
  expect(await harness.request().result).toEqual({ version: 1 });
  expect(harness.cleanup[1]!.reaped).toBe(true);
}, 10_000);

test("drain deadline aborts a pinned request and reaps its old child", async () => {
  const harness = create({ drainMs: 50 });
  await harness.replace("version-one");
  const held = harness.request(true);
  const rejected = expect(held.result).rejects.toThrow("Child exited");
  await held.started;
  await harness.replace("version-two");
  await rejected;
  expect(await harness.request().result).toEqual({ version: 2 });
  await harness.close();
  expect(harness.cleanup[0]!.reason).toBe("drain-deadline");
}, 10_000);

test("close is idempotent and aborts active requests plus pending preparation", async () => {
  const harness = create();
  await harness.replace("version-one");
  const held = harness.request(true);
  const requestRejected = expect(held.result).rejects.toThrow("Child exited");
  await held.started;
  const preparing = harness.replace("tla-sequential");
  const prepareRejected = expect(preparing).rejects.toThrow("Child exited");
  await harness.waitForSignal("left-started");
  const closing = harness.close();
  expect(harness.close()).toBe(closing);
  await closing;
  await Promise.all([requestRejected, prepareRejected]);
  expect(() => harness.request()).toThrow("No active child");
  await expect(harness.replace("version-two")).rejects.toThrow("Harness closed");
}, 10_000);

test("stdout and stderr limits terminate noisy preparation without replacement", async () => {
  const harness = create({ outputLimit: 1_024 });
  await harness.replace("version-one");
  for (const fixture of ["noisy-stdout", "noisy-stderr"]) {
    await expect(harness.replace(fixture)).rejects.toThrow("output limit exceeded");
    expect(harness.cleanup.at(-1)!.reason).toBe("output-limit");
    expect(harness.cleanup.at(-1)!.reaped).toBe(true);
  }
  expect(await harness.request().result).toEqual({ version: 1 });
}, 10_000);

test("forced shutdown reaps a child blocked synchronously in native import", async () => {
  const harness = create();
  const preparing = harness.replace("blocked-import");
  const rejected = expect(preparing).rejects.toThrow("Child exited");
  await harness.waitForSignal("blocked-import-started");
  await harness.close();
  await rejected;
  expect(harness.cleanup[0]!.forced).toBe(true);
  expect(harness.cleanup[0]!.reaped).toBe(true);
}, 10_000);
