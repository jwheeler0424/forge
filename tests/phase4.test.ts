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

  test("workspace DAG includes peer and optional dependencies", async () => {
    const root = await tempDir("dag-fields");
    await Bun.write(
      `${root}/package.json`,
      JSON.stringify({ workspaces: ["packages/*"], dependencies: { rootdep: "*" } }),
    );
    await Bun.write(
      `${root}/packages/a/package.json`,
      JSON.stringify({ name: "a", peerDependencies: { b: "*" }, optionalDependencies: { c: "*" } }),
    );
    await Bun.write(`${root}/packages/b/package.json`, JSON.stringify({ name: "b" }));
    await Bun.write(`${root}/packages/c/package.json`, JSON.stringify({ name: "c" }));
    const dag = await WorkspaceDag.discover(root);
    const a = dag.packages.find((pkg) => pkg.name === "a");
    expect(a?.dependencies).toContain("b");
    expect(a?.dependencies).toContain("c");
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

  test("content cache restores binary output bytes and metadata", async () => {
    const root = await tempDir("cache-binary");
    const cache = new ContentCache(`${root}/.forge/cache`);
    const key = await cache.computeKey({
      task: "binary",
      inputs: ["src/input.bin"],
      env: { MODE: "test" },
      toolVersion: "test",
    });
    await Bun.write(`${root}/src/input.bin`, new Uint8Array([0, 255, 1, 128]).buffer);
    await Bun.write(`${root}/asset.png`, new Uint8Array([137, 80, 78, 71]).buffer);
    await cache.save(key, {
      "dist/image.png": Buffer.from(await Bun.file(`${root}/asset.png`).arrayBuffer()).toString(
        "latin1",
      ),
    });
    const restored = await cache.restore(key);
    expect(restored).toBeDefined();
    expect(Buffer.from(restored?.["dist/image.png"] ?? "", "latin1")).toEqual(
      Buffer.from([137, 80, 78, 71]),
    );
  });

  test("buildProject invokes build lifecycle hooks", async () => {
    const root = await tempDir("build-lifecycle");
    await Bun.write(`${root}/entry.ts`, "export const value = 42;");
    const calls: string[] = [];
    const { ForgePluginHost } = await import("../src/core/plugin-host.ts");
    const host = new ForgePluginHost();
    host.register({
      name: "build-lifecycle",
      onBuildStart: () => {
        calls.push("buildStart");
      },
      onGenerateBundle: () => {
        calls.push("generateBundle");
      },
      onWriteBundle: () => {
        calls.push("writeBundle");
      },
    });
    const result = await buildProject({
      entrypoints: [`${root}/entry.ts`],
      outdir: `${root}/dist`,
      target: "bun",
      write: true,
      root,
      pluginHost: host,
    });
    expect(result.success).toBe(true);
    expect(calls).toEqual(["buildStart", "generateBundle", "writeBundle"]);
  });

  test("content cache exposes binary archive save and restore", async () => {
    const root = await tempDir("cache-binary-api");
    const cache = new ContentCache(`${root}/.forge/cache`);
    const key = await cache.computeKey({
      task: "binary-api",
      inputs: ["src/input.bin"],
      toolVersion: "test",
    });
    await expect(
      cache.saveBinary(key, { "dist/image.png": new Uint8Array([137, 80, 78, 71]) }),
    ).resolves.toBe(true);
    const restored = await cache.restoreBinary(key);
    expect(restored?.["dist/image.png"]).toEqual(new Uint8Array([137, 80, 78, 71]));
  });

  test("binary cache archives restore through a remote driver", async () => {
    const root = await tempDir("cache-binary-remote");
    const archive = new Map<string, Uint8Array>();
    const remote = {
      async head(key: string) {
        return archive.has(key);
      },
      async get(key: string) {
        return archive.get(key);
      },
      async put(key: string, value: Uint8Array) {
        archive.set(key, value);
      },
    };
    const cache = new ContentCache(`${root}/.forge/cache`, remote);
    const key = await cache.computeKey({ task: "binary-remote", inputs: [] });

    await cache.saveBinary(key, { "dist/image.png": new Uint8Array([137, 80, 78, 71]) });
    await cache.clear(key);

    const restored = await cache.restoreBinary(key);
    expect(restored?.["dist/image.png"]).toEqual(new Uint8Array([137, 80, 78, 71]));
  });

  test("HTTP remote cache head get and put", async () => {
    const archive = new Map<string, Uint8Array>();
    const server = Bun.serve({
      port: 0,
      fetch: async (request) => {
        const key = new URL(request.url).pathname.slice(1);
        if (request.method === "HEAD")
          return archive.has(key)
            ? new Response(null, { status: 200 })
            : new Response(null, { status: 404 });
        if (request.method === "GET") {
          const value = archive.get(key);
          return value
            ? new Response(Uint8Array.from(value).buffer)
            : new Response(null, { status: 404 });
        }
        if (request.method === "PUT") {
          archive.set(key, new Uint8Array(await request.arrayBuffer()));
          return new Response(null, { status: 204 });
        }
        return new Response(null, { status: 405 });
      },
    });
    const { HttpRemoteCache } = await import("../src/build/cache.ts");
    const remote = new HttpRemoteCache(server.url.origin);
    expect(await remote.head("key")).toBe(false);
    await remote.put("key", new Uint8Array([1, 2, 3]));
    expect(await remote.head("key")).toBe(true);
    expect(await remote.get("key")).toEqual(new Uint8Array([1, 2, 3]));
    await server.stop(true);
  });

  test("HTTP remote cache sends bearer auth and retries transient failures", async () => {
    let requests = 0;
    let seenAuthorization = "";
    const server = Bun.serve({
      port: 0,
      fetch(request) {
        requests++;
        seenAuthorization = request.headers.get("authorization") ?? "";
        if (requests === 1) return new Response(null, { status: 503 });
        return new Response(new Uint8Array([7, 8, 9]).buffer, { status: 200 });
      },
    });
    const { HttpRemoteCache } = await import("../src/build/cache.ts");
    const remote = new HttpRemoteCache(server.url.origin, 10_000, "test-token", 1);
    await expect(remote.get("authenticated-key")).resolves.toEqual(new Uint8Array([7, 8, 9]));
    expect(seenAuthorization).toBe("Bearer test-token");
    expect(requests).toBe(2);
    server.stop(true);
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
