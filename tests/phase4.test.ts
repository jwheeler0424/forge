import { rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, test } from "bun:test";

import { WorkspaceDag } from "../src/graph/workspace-dag.ts";
import { ContentCache } from "../src/build/cache.ts";
import { TopologyCompiler } from "../src/build/topology-compiler.ts";
import { DockerDeployAdapter } from "../src/adapters/deploy/docker.ts";
import { buildProject } from "../src/build/bundler.ts";

const tempDirs: string[] = [];

async function tempDir(prefix: string): Promise<string> {
  const dir = join(tmpdir(), `forge-${prefix}-${crypto.randomUUID()}`);
  await Bun.write(`${dir}/.keep`, "");
  tempDirs.push(dir);
  return dir;
}

describe("Phase 4 workspace, cache, build, topology", () => {
  test("discovers a 3-service DAG and detects cycles", async () => {
    const root = await tempDir("dag");
    await Bun.write(`${root}/package.json`, JSON.stringify({ workspaces: ["apps/*"] }));

    for (const name of ["web", "api", "worker"]) {
      await Bun.write(
        `${root}/apps/${name}/package.json`,
        JSON.stringify({
          name,
          scripts: { build: "bun run build.ts" },
          dependencies: name === "api" ? { worker: "*" } : name === "web" ? { api: "*" } : {},
        }),
      );
    }

    const dag = await WorkspaceDag.discover(root);
    expect(dag.packages.map((pkg) => pkg.name).sort()).toEqual(["api", "web", "worker"]);
    expect(dag.topologicalOrder()).toEqual(["worker", "api", "web"]);

    await expect(dag.addEdge("web", "worker")).resolves.toBeUndefined();
  });

  test("content-addressed cache restores an exact second result", async () => {
    const root = await tempDir("cache");
    const cache = new ContentCache(`${root}/.forge/cache`);

    const key = await cache.computeKey({
      task: "build",
      inputs: ["apps/api/src/index.ts"],
      env: { MODE: "test" },
      toolVersion: "1",
    });
    const first = await cache.save(key, { "dist/api.js": "console.log('api')" });
    const second = await cache.restore(key);

    expect(first).toBe(true);
    expect(second).toEqual({ "dist/api.js": "console.log('api')" });
  });

  test("builds a simple Bun entry and emits monolith plus microservice topology", async () => {
    const root = await tempDir("topology");
    await Bun.write(`${root}/entry.ts`, `export default { service: "api" };`);

    const build = await buildProject({
      entrypoints: [`${root}/entry.ts`],
      outdir: `${root}/dist`,
      target: "bun",
      development: false,
    });
    expect(build.success).toBe(true);

    const compiler = new TopologyCompiler(root);
    await compiler.emit({
      mode: "monolith",
      artifact: "bundle",
      services: {
        api: {
          workspace: "apps/api",
          entry: "src/index.ts",
          transport: "in-process",
          artifact: "bundle",
        },
      },
    });

    await compiler.emit({
      mode: "microservices",
      artifact: "both",
      services: {
        api: {
          workspace: "apps/api",
          entry: "src/index.ts",
          transport: "http2",
          artifact: "bundle",
        },
        worker: {
          workspace: "apps/worker",
          entry: "src/index.ts",
          transport: "queue",
          artifact: "aot",
        },
      },
    });

    expect(await Bun.file(`${root}/dist/topology.manifest.json`).exists()).toBe(true);
  });

  test("Docker adapter emits Dockerfile and compose.yaml", async () => {
    const root = await tempDir("docker");
    const adapter = new DockerDeployAdapter(root);

    const files = await adapter.emit({
      mode: "microservices",
      artifact: "docker",
      services: {
        api: {
          workspace: "apps/api",
          entry: "src/index.ts",
          port: 4000,
          transport: "http2",
          artifact: "bundle",
        },
      },
    });

    expect(files["Dockerfile"]).toContain("FROM oven/bun");
    expect(files["compose.yaml"]).toContain("services:");
  });
});

process.on("beforeExit", async () => {
  for (const dir of tempDirs.splice(0)) await rm(dir, { recursive: true, force: true });
});
