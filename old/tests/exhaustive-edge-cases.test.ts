import { rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { afterAll, describe, expect, test } from "bun:test";

import { parseConfigFile } from "../src/config/parsers.ts";
import { mergeForgeConfigs } from "../src/config/merger.ts";
import { validateForgeConfig, ConfigValidationError } from "../src/config/schema.ts";
import { ForgePluginHost } from "../src/core/plugin-host.ts";
import { BoundaryGuard, BoundaryViolationError } from "../src/core/boundary-guard.ts";
import { ModuleGraph } from "../src/graph/module-graph.ts";
import { SingletonAnalyzer } from "../src/graph/singleton-analyzer.ts";
import { ContentCache } from "../src/build/cache.ts";
import { WorkspaceTaskRunner } from "../src/graph/task-runner.ts";
import { RscPrimitive } from "../src/plugins/rsc.ts";

const tempDirs: string[] = [];

async function tempDir(prefix: string): Promise<string> {
  const dir = join(tmpdir(), `forge-edge-${prefix}-${crypto.randomUUID()}`);
  await Bun.write(`${dir}/.keep`, "");
  tempDirs.push(dir);
  return dir;
}

afterAll(async () => {
  for (const dir of tempDirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

describe("Configuration edge cases", () => {
  test("JSONC preserves comment markers inside strings", async () => {
    const dir = await tempDir("jsonc-string");
    const path = `${dir}/forge.jsonc`;
    await Bun.write(path, `{ "envPrefix": ["https://example.test/*"], "mode": "development", }`);
    expect(await parseConfigFile(path)).toEqual({
      envPrefix: ["https://example.test/*"],
      mode: "development",
    });
  });

  test("malformed JSONC reports the source path", async () => {
    const dir = await tempDir("jsonc-bad");
    const path = `${dir}/forge.jsonc`;
    await Bun.write(path, `{ "mode": "development", `);
    await expect(parseConfigFile(path)).rejects.toThrow(/forge\.jsonc/i);
  });

  test("TOML nested tables and arrays parse", async () => {
    const dir = await tempDir("toml-nested");
    const path = `${dir}/forge.toml`;
    await Bun.write(
      path,
      `[server]\nhost = "localhost"\nport = 5173\n[server.tls]\ncert = "cert.pem"\nkey = "key.pem"\n[hotSwap]\nforceRestart = ["db/**", "*.env"]\n`,
    );
    const config = await parseConfigFile(path);
    expect(config.server?.tls).toEqual({ cert: "cert.pem", key: "key.pem" });
  });

  test("schema rejects invalid nested values with key paths", () => {
    expect(() =>
      validateForgeConfig({ tasks: { build: { dependsOn: [42] } } }, "forge.json"),
    ).toThrow(ConfigValidationError);
    expect(() => validateForgeConfig({ topology: { mode: "unknown" } }, "forge.json")).toThrow(
      /topology\.mode/i,
    );
  });

  test("merge replaces scalar values, merges objects, and deduplicates named plugins", () => {
    const merged = mergeForgeConfigs(
      { mode: "development", envPrefix: ["A"], plugins: [{ name: "one" }] },
      { mode: "production", envPrefix: ["B"], plugins: [{ name: "one" }, { name: "two" }] },
    );
    expect(merged.mode).toBe("production");
    expect(merged.envPrefix).toEqual(["A", "B"]);
    expect(merged.plugins).toHaveLength(2);
  });
});

describe("Plugin and boundary edge cases", () => {
  test("pre, normal, and post phase order is stable across async hooks", async () => {
    const host = new ForgePluginHost();
    const order: string[] = [];
    host.register({
      name: "post",
      enforce: "post",
      onResolve: async () => {
        order.push("post");
        return null;
      },
    });
    host.register({
      name: "normal",
      onResolve: async () => {
        order.push("normal");
        return null;
      },
    });
    host.register({
      name: "pre",
      enforce: "pre",
      onResolve: async () => {
        order.push("pre");
        return null;
      },
    });

    await host.runResolve({ id: "source" });
    expect(order).toEqual(["pre", "normal", "post"]);
  });

  test("plugin transform pipeline preserves each output", async () => {
    const host = new ForgePluginHost();
    host.register({
      name: "one",
      enforce: "pre",
      onTransform: ({ code }) => ({ code: code + "-a" }),
    });
    host.register({ name: "two", onTransform: ({ code }) => ({ code: code + "-b" }) });
    expect(await host.runTransform("source.ts", "start")).toBe("start-a-b");
  });

  test("client/server, server-only, and shared imports are classified", () => {
    const guard = new BoundaryGuard({
      clientOnly: ["use client", "*.client.*"],
      serverOnly: ["use server", "*.server.*"],
    });

    expect(() => guard.verifyImport("page.client.tsx", "db.server.ts", "use server")).toThrow(
      BoundaryViolationError,
    );
    expect(() => guard.verifyImport("db.server.ts", "schema.ts", "use server")).not.toThrow();
    expect(() => guard.verifyImport("page.client.tsx", "shared.ts", "use client")).not.toThrow();
  });

  test("RSC analysis handles directives, actions, and both import classes", () => {
    const rsc = new RscPrimitive();
    const analysis = rsc.analyzeSource(
      "app/page.tsx",
      '"use client";\nimport { db } from "./db.server";\nimport { Button } from "./button.client";\nexport default function Page(){ return null }',
    );
    expect(analysis.boundary).toBe("client");
    expect(analysis.serverImports).toEqual(["./db.server"]);
    expect(analysis.clientImports).toEqual(["./button.client"]);
  });
});

describe("Graph and cache edge cases", () => {
  test("module graph supports edges, reverse closure, invalidate, and re-add", () => {
    const graph = new ModuleGraph();
    graph.addEdge("app", "page", "ssr");
    graph.addEdge("page", "db", "server");
    expect(graph.reverseImporters("db")).toEqual(["page", "app"]);

    graph.invalidate(["page"]);
    expect(graph.hasEdge("app", "page")).toBe(false);
    graph.addEdge("app", "page", "ssr");
    expect(graph.hasEdge("app", "page")).toBe(true);
  });

  test("singleton analyzer prioritizes config, force restart, and force hot-swap", () => {
    const graph = new ModuleGraph();
    graph.addEdge("app", "route", "ssr");
    graph.addEdge("route", "database", "server");
    const analyzer = new SingletonAnalyzer(graph, {
      inferFromGraph: true,
      forceRestart: ["src/config/**"],
      forceHotSwap: ["src/routes/safe.ts"],
      singletonPatterns: ["database", "pool"],
    });

    expect(analyzer.classify(["src/config/env.ts"])).toBe("restart");
    expect(analyzer.classify(["src/routes/safe.ts"])).toBe("hot-swap");
    expect(analyzer.classify(["route"])).toBe("restart");
    expect(analyzer.classify(["src/routes/new.ts"])).toBe("hot-swap");
  });

  test("cache keys change on file content and environment but not input order", async () => {
    const dir = await tempDir("cache-content");
    const file = `${dir}/src.ts`;
    await Bun.write(file, "export const value = 1;");
    const cache = new ContentCache(`${dir}/cache`);

    const first = await cache.computeKey({
      task: "build",
      inputs: [file, "b"],
      env: { B: "2", A: "1" },
      toolVersion: "1",
    });
    const reordered = await cache.computeKey({
      task: "build",
      inputs: ["b", file],
      env: { A: "1", B: "2" },
      toolVersion: "1",
    });
    await Bun.write(file, "export const value = 2;");
    const changed = await cache.computeKey({
      task: "build",
      inputs: [file, "b"],
      env: { A: "1", B: "2" },
      toolVersion: "1",
    });

    expect(first).toBe(reordered);
    expect(changed).not.toBe(first);
  });

  test("task runner reports dependency failures and does not mark a failed task done", async () => {
    const dir = await tempDir("task-failure");
    const runner = new WorkspaceTaskRunner({
      root: dir,
      cache: new ContentCache(`${dir}/cache`),
      parallelism: 2,
    });

    await expect(
      runner.run([{ name: "a", task: "build", cache: false }], async () => {
        throw new Error("build failed");
      }),
    ).rejects.toThrow(/build failed/);
  });

  test("task runner executes persistent tasks and respects duplicate-task errors", async () => {
    const dir = await tempDir("task-persistent");
    const runner = new WorkspaceTaskRunner({
      root: dir,
      cache: new ContentCache(`${dir}/cache`),
      parallelism: 1,
    });

    await expect(
      runner.run(
        [
          { name: "a", task: "dev", cache: false, persistent: true },
          { name: "a", task: "dev", cache: false, persistent: true },
        ],
        async () => {},
      ),
    ).rejects.toThrow(/Duplicate workspace task/);
  });
});
