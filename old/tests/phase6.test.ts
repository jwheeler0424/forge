import { join } from "node:path";
import { tmpdir } from "node:os";

import { describe, expect, test } from "bun:test";

import { parseConfigFile } from "../src/config/parsers.ts";
import { ContentCache } from "../src/build/cache.ts";
import { WorkspaceDag } from "../src/graph/workspace-dag.ts";

describe("Phase 6 release gate", () => {
  test("package has zero runtime dependencies", async () => {
    const packageJson = await Bun.file("./package.json").json();
    expect(packageJson.dependencies ?? {}).toEqual({});
  });

  test("JSONC parser survives fuzzed comments and trailing commas", async () => {
    for (let index = 0; index < 100; index += 1) {
      const comment = index % 2 === 0 ? `// line ${index}\n` : `/* block ${index} */ `;
      const path = join(tmpdir(), `forge-fuzz-${index}.jsonc`);
      await Bun.write(path, `{ ${comment}"mode": "development", "items": [1, 2, 3,], }`);
      expect((await parseConfigFile(path)).mode).toBe("development");
    }
  });

  test("cache keys are deterministic and collision-resistant across inputs", async () => {
    const cache = new ContentCache(".forge/cache");
    const first = await cache.computeKey({
      task: "build",
      inputs: ["b.ts", "a.ts"],
      env: { B: "2", A: "1" },
      toolVersion: "1",
    });
    const second = await cache.computeKey({
      task: "build",
      inputs: ["a.ts", "b.ts"],
      env: { A: "1", B: "2" },
      toolVersion: "1",
    });
    const third = await cache.computeKey({
      task: "build",
      inputs: ["a.ts", "c.ts"],
      env: { A: "1", B: "2" },
      toolVersion: "1",
    });

    expect(first).toBe(second);
    expect(first).not.toBe(third);
  });

  test("workspace DAG rejects a cycle", async () => {
    const root = join(tmpdir(), `forge-cycle-${crypto.randomUUID()}`);
    await Bun.write(`${root}/package.json`, JSON.stringify({ workspaces: ["packages/*"] }));
    await Bun.write(
      `${root}/packages/a/package.json`,
      JSON.stringify({ name: "a", dependencies: { b: "*" } }),
    );
    await Bun.write(
      `${root}/packages/b/package.json`,
      JSON.stringify({ name: "b", dependencies: { a: "*" } }),
    );

    const dag = await WorkspaceDag.discover(root);
    await expect(dag.addEdge("a", "b")).rejects.toThrow(/cycle/i);
  });
});
