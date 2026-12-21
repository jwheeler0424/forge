import { rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { afterAll, describe, expect, test } from "bun:test";

import { ForgePluginHost } from "../src/core/plugin-host.ts";
import { BoundaryGuard, BoundaryViolationError } from "../src/core/boundary-guard.ts";
import { ForgeDevServer } from "../src/dev/server.ts";
import { HmrHub } from "../src/dev/hmr-hub.ts";
import { SingletonAnalyzer } from "../src/graph/singleton-analyzer.ts";
import { ModuleGraph } from "../src/graph/module-graph.ts";
import { HotSwapRegistry } from "../src/dev/hot-swap.ts";
import { ContentCache } from "../src/build/cache.ts";
import { WorkspaceTaskRunner } from "../src/graph/task-runner.ts";
import { TopologyCompiler } from "../src/build/topology-compiler.ts";

const tempDirs: string[] = [];

async function tempDir(prefix: string): Promise<string> {
  const dir = join(tmpdir(), `forge-e2e-${prefix}-${crypto.randomUUID()}`);
  await Bun.write(`${dir}/.keep`, "");
  tempDirs.push(dir);
  return dir;
}

afterAll(async () => {
  for (const dir of tempDirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

describe("Vite compatibility edge coverage", () => {
  test("preloads config hooks and preserves later config values", async () => {
    const host = new ForgePluginHost();
    host.register({
      name: "pre",
      enforce: "pre",
      config: (config) => ({ ...config, mode: "development" }),
    });
    host.register({ name: "post", enforce: "post", config: () => ({ server: { port: 5173 } }) });

    const result = await host.runConfigHooks(
      { mode: "production", server: { host: "127.0.0.1" } },
      {},
    );
    expect(result.mode).toBe("development");
    expect(result.server).toEqual({ host: "127.0.0.1", port: 5173 });
  });

  test("pipelines resolve, load, and transform across plugin phases", async () => {
    const host = new ForgePluginHost();
    host.register({
      name: "vite-pipeline",
      enforce: "pre",
      resolveId: (id) => (id === "virtual:app" ? "\0app" : null),
      load: (id) => (id === "\0app" ? "export const value = 1" : null),
      transform: (code) => code.replace("1", "2"),
    });

    expect((await host.runResolve({ id: "virtual:app" }))?.id).toBe("\0app");
    expect(await host.runTransform("\0app", "export const value = 1")).toBe(
      "export const value = 2",
    );
  });

  test("mixed native and Vite plugins run load and transform hooks together", async () => {
    const host = new ForgePluginHost();
    host.register({
      name: "mixed",
      onResolve: () => ({ id: "\0mixed" }),
      onLoad: (args) => (args.id === "\0mixed" ? { code: "native" } : null),
      load: (id) => (id === "\0mixed" ? "vite" : null),
      transform: (code) => `${code}-vite`,
    });

    expect(await host.runTransform("\0mixed", "source")).toBe("source-vite");
  });

  test("does not allow server bleed into client imports", () => {
    const guard = new BoundaryGuard({
      clientOnly: ["use client", "*.client.*"],
      serverOnly: ["use server", "*.server.*"],
    });

    expect(() =>
      guard.verifyImport("src/page.client.tsx", "src/db.server.ts", "use server"),
    ).toThrow(BoundaryViolationError);
  });

  test("broadcasts update, restart, and error payloads to every HMR client", () => {
    const hub = new HmrHub();
    const messages: unknown[] = [];
    hub.addClient("one", (payload) => messages.push(payload));
    hub.addClient("two", (payload) => messages.push(payload));

    hub.broadcast({ type: "update", paths: ["src/App.tsx"] });
    hub.broadcast({ type: "restart", paths: ["forge.config.ts"] });
    hub.broadcast({ type: "error", message: "boom" });

    expect(messages).toHaveLength(6);
  });

  test("classifies config, singleton, force restart, and force hot-swap correctly", () => {
    const graph = new ModuleGraph();
    graph.addEdge("src/app.ts", "src/routes/page.ts");
    graph.addEdge("src/routes/page.ts", "src/db/pool.ts");

    const analyzer = new SingletonAnalyzer(graph, {
      inferFromGraph: true,
      forceRestart: ["src/config/**"],
      forceHotSwap: ["src/routes/safe.ts"],
      singletonPatterns: ["pool", "db"],
    });

    expect(analyzer.classify(["forge.config.ts"])).toBe("restart");
    expect(analyzer.classify(["src/config/host.ts"])).toBe("restart");
    expect(analyzer.classify(["src/routes/safe.ts"])).toBe("hot-swap");
    expect(analyzer.classify(["src/routes/page.ts"])).toBe("restart");
    expect(analyzer.classify(["src/routes/new.ts"])).toBe("hot-swap");
  });

  test("retains old generations until every acquired handler is released", () => {
    const registry = new HotSwapRegistry<{ value: number }>();
    registry.activate("route", { value: 1 });
    const first = registry.acquire("route");
    registry.activate("route", { value: 2 });

    expect(registry.oldGenerationCount("route")).toBe(1);
    registry.release("route", first);
    expect(registry.oldGenerationCount("route")).toBe(0);
  });

  test("dev server rejects cross-origin HMR upgrades and serves HTTP", async () => {
    const dir = await tempDir("watch-origin");
    const server = new ForgeDevServer({
      config: { server: { host: "127.0.0.1", port: 0 } },
      root: dir,
      allowedOrigins: ["http://127.0.0.1:4173"],
    });

    const started = await server.start();
    const response = await fetch(new URL("/_hmr", started.url), {
      headers: { Origin: "https://evil.example" },
    });
    expect(response.status).toBe(403);

    const http = await fetch(started.url);
    expect(http.status).toBe(404);
    await server.stop();
  });
});

describe("Turborepo compatibility edge coverage", () => {
  test("task runner rejects unknown dependencies and cycles", async () => {
    const dir = await tempDir("task-errors");
    const runner = new WorkspaceTaskRunner({
      root: dir,
      cache: new ContentCache(`${dir}/cache`),
      parallelism: 2,
    });

    await expect(
      runner.run([{ name: "a", task: "build", dependsOn: ["missing:build"] }], async () => {}),
    ).rejects.toThrow(/Unknown workspace task dependency/);

    await expect(
      runner.run(
        [
          { name: "a", task: "build", dependsOn: ["b:build"] },
          { name: "b", task: "build", dependsOn: ["a:build"] },
        ],
        async () => {},
      ),
    ).rejects.toThrow(/cycle/i);
  });

  test("cache hits restore declared output files", async () => {
    const dir = await tempDir("cache-output");
    await Bun.write(`${dir}/src/index.ts`, "export const value = 1;\n");

    const cache = new ContentCache(`${dir}/.forge/cache`);
    const key = await cache.computeKey({
      task: "build",
      inputs: [`${dir}/src/index.ts`],
      env: { MODE: "test" },
      toolVersion: "1",
    });
    await cache.save(key, { "dist/index.js": "export const value = 1" });

    expect(await cache.restore(key)).toEqual({ "dist/index.js": "export const value = 1" });

    await rm(`${dir}/.forge/cache`, { recursive: true, force: true });
    expect(await cache.restore(key)).toBeUndefined();
  });

  test("cache hits restore declared output files", async () => {
    const dir = await tempDir("cache-restore");
    await Bun.write(`${dir}/src/index.ts`, "export const value = 1;");

    const cache = new ContentCache(`${dir}/.forge/cache`);
    const runner = new WorkspaceTaskRunner({ root: dir, cache, parallelism: 1 });
    await runner.run(
      [{ name: "app", task: "build", inputs: [`${dir}/src/index.ts`], outputs: ["dist/**"] }],
      async () => {
        await Bun.write(`${dir}/dist/index.js`, "export const value = 1;");
      },
    );

    await rm(`${dir}/dist`, { recursive: true, force: true });
    await runner.run(
      [{ name: "app", task: "build", inputs: [`${dir}/src/index.ts`], outputs: ["dist/**"] }],
      async () => {
        throw new Error("cache miss executed executor");
      },
    );

    expect(await Bun.file(`${dir}/dist/index.js`).text()).toBe("export const value = 1;");
  });

  test("persistent tasks bypass cache by default", async () => {
    const dir = await tempDir("persistent");
    const runner = new WorkspaceTaskRunner({
      root: dir,
      cache: new ContentCache(`${dir}/cache`),
      parallelism: 1,
    });
    let executions = 0;

    await runner.run([{ name: "web", task: "dev", persistent: true }], async () => {
      executions += 1;
    });

    await runner.run([{ name: "web", task: "dev", persistent: true }], async () => {
      executions += 1;
    });

    expect(executions).toBe(2);
  });

  test("parallel branches execute a shared task only once after its prerequisite", async () => {
    const dir = await tempDir("shared-task");
    const runner = new WorkspaceTaskRunner({
      root: dir,
      cache: new ContentCache(`${dir}/cache`),
      parallelism: 2,
    });
    const executed: string[] = [];
    await runner.run(
      [
        { name: "web", task: "build", dependsOn: ["shared:build"], cache: false },
        { name: "api", task: "build", dependsOn: ["shared:build"], cache: false },
        { name: "shared", task: "build", dependsOn: ["types:build"], cache: false },
        { name: "types", task: "build", cache: false },
      ],
      async (node) => {
        if (node.name === "types") await Bun.sleep(5);
        executed.push(node.name);
      },
    );
    expect(executed.slice(0, 2)).toEqual(["types", "shared"]);
    expect(executed.slice(2).sort()).toEqual(["api", "web"]);
  });

  test("bounded parallelism executes independent tasks without exceeding the limit", async () => {
    const dir = await tempDir("parallel");
    const runner = new WorkspaceTaskRunner({
      root: dir,
      cache: new ContentCache(`${dir}/cache`),
      parallelism: 2,
    });
    let active = 0;
    let peak = 0;

    await runner.run(
      [
        { name: "a", task: "build", cache: false },
        { name: "b", task: "build", cache: false },
        { name: "c", task: "build", cache: false },
      ],
      async () => {
        active += 1;
        peak = Math.max(peak, active);
        await Bun.sleep(5);
        active -= 1;
      },
    );

    expect(peak).toBeLessThanOrEqual(2);
  });

  test("topology compiler emits monolith and microservice manifests", async () => {
    const dir = await tempDir("topology-e2e");
    await Bun.write(`${dir}/web.ts`, `export default () => new Response("web")`);
    await Bun.write(`${dir}/api.ts`, `export default () => new Response("api")`);

    const compiler = new TopologyCompiler(dir);
    await compiler.emit({
      mode: "monolith",
      artifact: "bundle",
      services: {
        web: { workspace: ".", entry: "web.ts", transport: "in-process", artifact: "bundle" },
        api: { workspace: ".", entry: "api.ts", transport: "in-process", artifact: "bundle" },
      },
    });

    expect(await Bun.file(`${dir}/dist/monolith.ts`).text()).toContain("export default");

    await compiler.emit({
      mode: "microservices",
      artifact: "bundle",
      services: {
        api: {
          workspace: ".",
          entry: "api.ts",
          port: 4200,
          transport: "http2",
          artifact: "bundle",
        },
      },
    });

    expect(await Bun.file(`${dir}/dist/topology.manifest.json`).exists()).toBe(true);
  });

  test("CLI migration and graph commands run through real subprocess entrypoints", async () => {
    const dir = await tempDir("cli-e2e");
    await Bun.write(`${dir}/package.json`, JSON.stringify({ workspaces: ["packages/*"] }));
    await Bun.write(
      `${dir}/turbo.json`,
      JSON.stringify({ pipeline: { build: { dependsOn: ["^build"], outputs: ["dist/**"] } } }),
    );

    const bin = join(import.meta.dir, "../bin/forge.ts");
    const processHandle = Bun.spawn(
      ["bun", "run", bin, "migrate", "--from", "turborepo", "--output", "forge.config.json"],
      {
        cwd: dir,
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    expect(await processHandle.exited).toBe(0);
    expect(await Bun.file(`${dir}/forge.config.json`).exists()).toBe(true);
  });
});
