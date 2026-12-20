import { rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { describe, expect, test } from "bun:test";

import { WorkspaceTaskRunner } from "../src/graph/task-runner.ts";
import { ContentCache } from "../src/build/cache.ts";

describe("Step 0.3.0 workspace task execution", () => {
  test("executes dependencies before dependents", async () => {
    const root = join(tmpdir(), `forge-task-order-${crypto.randomUUID()}`);
    const runner = new WorkspaceTaskRunner({
      root,
      cache: new ContentCache(`${root}/.forge/cache`),
      parallelism: 2,
    });

    const order: string[] = [];
    await runner.run(
      [
        { name: "worker", task: "build", dependsOn: [] },
        { name: "api", task: "build", dependsOn: ["worker:build"] },
        { name: "web", task: "build", dependsOn: ["api:build"] },
      ],
      async (node) => {
        order.push(`${node.name}:${node.task}`);
      },
    );

    expect(order.indexOf("worker:build")).toBeLessThan(order.indexOf("api:build"));
    expect(order.indexOf("api:build")).toBeLessThan(order.indexOf("web:build"));

    await rm(root, { recursive: true, force: true });
  });

  test("returns a cache hit for identical task inputs and records a miss for changed inputs", async () => {
    const root = join(tmpdir(), `forge-task-cache-${crypto.randomUUID()}`);
    const cache = new ContentCache(`${root}/.forge/cache`);

    const firstKey = await cache.computeKey({
      task: "build",
      inputs: ["src/index.ts"],
      env: { MODE: "test" },
      toolVersion: "0.3.0",
    });
    await cache.save(firstKey, { "dist/index.js": "console.log('built')" });

    expect(await cache.restore(firstKey)).toEqual({ "dist/index.js": "console.log('built')" });

    const changedKey = await cache.computeKey({
      task: "build",
      inputs: ["src/index.ts"],
      env: { MODE: "test" },
      toolVersion: "0.3.1",
    });
    expect(await cache.restore(changedKey)).toBeUndefined();

    await rm(root, { recursive: true, force: true });
  });
});
