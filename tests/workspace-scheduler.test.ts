import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ContentCache } from "../src/build/cache.ts";
import { type TaskNode, WorkspaceTaskRunner } from "../src/graph/task-runner.ts";

function task(name: string, ...dependsOn: string[]): TaskNode {
  return { name, task: "build", dependsOn, cache: false };
}

function runner(parallelism: number): WorkspaceTaskRunner {
  return new WorkspaceTaskRunner({
    root: ".",
    cache: new ContentCache(".unused-scheduler-cache"),
    parallelism,
  });
}

test.each([
  {
    name: "unknown dependency",
    nodes: [task("parent", "child:build"), task("child", "missing:build")],
    error: "Unknown workspace task dependency: missing:build",
  },
  {
    name: "dependency cycle",
    nodes: [task("parent", "child:build"), task("child", "parent:build")],
    error: "Workspace task cycle detected",
  },
  {
    name: "self dependency",
    nodes: [task("parent", "parent:build")],
    error: "Workspace task cycle detected at parent:build",
  },
  {
    name: "duplicate task ID",
    nodes: [task("parent"), task("parent")],
    error: "Duplicate workspace task: parent:build",
  },
])("preflights $name before any executor runs", async ({ nodes, error }) => {
  const started: string[] = [];
  await expect(
    runner(2).run([task("independent"), ...nodes], (node) => {
      started.push(node.name);
    }),
  ).rejects.toThrow(error);
  expect(started).toEqual([]);
});

test("dispatches ready tasks by ID, fills free slots, and runs shared tasks once", async () => {
  const slow = Promise.withResolvers<void>();
  const fast = Promise.withResolvers<void>();
  const started: string[] = [];
  let active = 0;
  let peak = 0;
  const execution = runner(2).run(
    [
      task("join", "slow:build", "a-unlocked:build", "fast:build", "fast:build"),
      task("z-queued"),
      task("a-unlocked", "fast:build"),
      task("slow"),
      task("fast"),
    ],
    async (node) => {
      started.push(node.name);
      peak = Math.max(peak, ++active);
      if (node.name === "slow") await slow.promise;
      if (node.name === "fast") await fast.promise;
      active--;
    },
  );

  try {
    await Bun.sleep(0);
    expect(started).toEqual(["fast", "slow"]);
    fast.resolve();
    await Bun.sleep(0);
    expect(started).toEqual(["fast", "slow", "a-unlocked", "z-queued"]);
  } finally {
    fast.resolve();
    slow.resolve();
    await execution;
  }
  expect(started).toEqual(["fast", "slow", "a-unlocked", "z-queued", "join"]);
  expect(peak).toBe(2);
});

test("stops dispatch after a failure and waits for active tasks", async () => {
  const active = Promise.withResolvers<void>();
  const failure = new Error("build failed");
  const started: string[] = [];
  let settled = false;
  const execution = runner(2)
    .run(
      [
        task("a-failing"),
        task("b-active"),
        task("c-ready"),
        task("d-dependent", "a-failing:build"),
      ],
      (node) => {
        started.push(node.name);
        if (node.name === "a-failing") throw failure;
        if (node.name === "b-active") return active.promise;
      },
    )
    .catch((error: unknown) => {
      settled = true;
      return error;
    });

  try {
    await Bun.sleep(0);
    expect(started).toEqual(["a-failing", "b-active"]);
    expect(settled).toBe(false);
  } finally {
    active.resolve();
    await execution;
  }
  expect(await execution).toBe(failure);
  expect(started).toEqual(["a-failing", "b-active"]);
});

test("invalidates downstream cache keys transitively when prerequisite inputs change", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-scheduler-"));
  try {
    const workspace = new WorkspaceTaskRunner({
      root,
      cache: new ContentCache(join(root, "cache")),
    });
    const source = join(root, "source.txt");
    const output = join(root, "output.txt");
    const nodes: TaskNode[] = [
      { name: "app", task: "build", dependsOn: ["lib:build"], outputs: ["output.txt"] },
      { name: "lib", task: "build", dependsOn: ["source:build"] },
      { name: "source", task: "build", inputs: ["source.txt"] },
      { name: "unrelated", task: "build" },
    ];
    const started: string[] = [];
    const run = () =>
      workspace.run(nodes, async (node) => {
        started.push(node.name);
        if (node.name === "app") await Bun.write(output, await Bun.file(source).text());
      });

    await Bun.write(source, "before");
    await run();
    expect(started).toEqual(["source", "lib", "app", "unrelated"]);

    started.length = 0;
    await rm(output);
    await run();
    expect(started).toEqual([]);
    expect(await Bun.file(output).text()).toBe("before");

    await Bun.write(source, "after");
    await run();
    expect(started).toEqual(["source", "lib", "app"]);
    expect(await Bun.file(output).text()).toBe("after");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test.each([{ cache: false }, { persistent: true }])(
  "bypasses downstream caching when a prerequisite cannot be cached (%j)",
  async (options) => {
    const root = await mkdtemp(join(tmpdir(), "forge-scheduler-"));
    try {
      const workspace = new WorkspaceTaskRunner({
        root,
        cache: new ContentCache(join(root, "cache")),
      });
      const nodes: TaskNode[] = [
        { name: "source", task: "build", ...options },
        { name: "lib", task: "build", dependsOn: ["source:build"] },
        { name: "app", task: "build", dependsOn: ["lib:build"] },
      ];
      const started: string[] = [];
      for (let run = 0; run < 2; run++) {
        await workspace.run(nodes, (node) => {
          started.push(node.name);
        });
      }
      expect(started).toEqual(["source", "lib", "app", "source", "lib", "app"]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);
