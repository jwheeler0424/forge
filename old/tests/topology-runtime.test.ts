import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { TopologyCompiler } from "../src/build/topology-compiler.ts";
import { runTopology } from "../src/build/topology-runtime.ts";
import type { TopologyConfig } from "../src/config/types.ts";

const host = "127.0.0.1";
const serviceUrl = (port: number) => `http://${host}:${port}/`;

async function waitForService(port: number) {
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      return await (await fetch(serviceUrl(port), { signal: AbortSignal.timeout(100) })).text();
    } catch (error) {
      if (attempt === 99) throw error;
      await Bun.sleep(20);
    }
  }
  throw new Error(`Service on port ${port} did not respond`);
}

async function withTopology(
  check: (root: string, topology: TopologyConfig, ports: [number, number]) => Promise<void>,
) {
  const root = await mkdtemp(join(tmpdir(), "forge-topology-runtime-"));
  try {
    const first = Bun.serve({ hostname: host, port: 0, fetch: () => new Response() });
    const second = Bun.serve({ hostname: host, port: 0, fetch: () => new Response() });
    const ports: [number, number] = [first.port!, second.port!];
    await Promise.all([first.stop(true), second.stop(true)]);
    await Bun.write(join(root, "services", "message.ts"), 'export const message = "bundled";');
    await Bun.write(
      join(root, "services", "api.ts"),
      'import { message } from "./message"; export default { message, fetch() { return new Response(this.message); } };',
    );
    await Bun.write(join(root, "services", "web.ts"), 'export default () => new Response("web");');
    await check(
      root,
      {
        mode: "microservices",
        artifact: "bundle",
        services: {
          api: { workspace: "services", entry: "services/api.ts", port: ports[0] },
          web: { workspace: "services", entry: "services/web.ts", port: ports[1] },
        },
      },
      ports,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test("builds independently runnable Fetch bundles and launches only the selected service", async () => {
  await withTopology(async (root, topology, [apiPort, webPort]) => {
    const manifest = await new TopologyCompiler(root).build(topology);
    await rm(join(root, "services"), { recursive: true });
    const child = Bun.spawn(
      [process.execPath, join(root, "dist", "topology", manifest.services[0]!.entry)],
      {
        cwd: tmpdir(),
        stdout: "ignore",
        stderr: "inherit",
      },
    );
    try {
      expect(await waitForService(apiPort)).toBe("bundled");
    } finally {
      child.kill("SIGKILL");
      await child.exited;
    }

    const controller = new AbortController();
    const running = runTopology(root, { services: ["web"], signal: controller.signal });
    try {
      expect(await waitForService(webPort)).toBe("web");
      await expect(fetch(serviceUrl(apiPort))).rejects.toThrow();
    } finally {
      controller.abort();
      await running;
    }
    await expect(fetch(serviceUrl(webPort))).rejects.toThrow();
  });
});

test("launches all services and stops the siblings of an unexpected exit", async () => {
  await withTopology(async (root, topology, [apiPort, webPort]) => {
    await Bun.write(
      join(root, "services", "web.ts"),
      'export default (request) => { if (new URL(request.url).pathname === "/exit") process.exit(7); return new Response("web"); };',
    );
    await new TopologyCompiler(root).build(topology);
    const controller = new AbortController();
    const outcome = runTopology(root, { signal: controller.signal }).catch(
      (error: unknown) => error,
    );
    try {
      expect(await Promise.all([waitForService(apiPort), waitForService(webPort)])).toEqual([
        "bundled",
        "web",
      ]);
      await expect(fetch(`${serviceUrl(webPort)}exit`)).rejects.toThrow();
      expect(await outcome).toEqual(new Error("Production service web exited unexpectedly (7)"));
      await expect(fetch(serviceUrl(apiPort))).rejects.toThrow();
    } finally {
      controller.abort();
      await outcome;
    }
  });
});

test("cleans up after a bind failure without disturbing the existing listener", async () => {
  await withTopology(async (root, topology, [apiPort, webPort]) => {
    await new TopologyCompiler(root).build(topology);
    const listener = Bun.serve({
      hostname: host,
      port: webPort,
      fetch: () => new Response("existing listener"),
    });
    try {
      await expect(runTopology(root, { signal: AbortSignal.timeout(2000) })).rejects.toThrow(
        "Production service web exited unexpectedly",
      );
      await expect(fetch(serviceUrl(apiPort))).rejects.toThrow();
      expect(await (await fetch(serviceUrl(webPort))).text()).toBe("existing listener");
    } finally {
      await listener.stop(true);
    }
  });
});

test("rejects unsupported production settings and preflights service selection", async () => {
  await withTopology(async (root, topology, [apiPort]) => {
    const compiler = new TopologyCompiler(root);
    const api = topology.services.api!;
    api.transport = "http2";
    await expect(compiler.build(topology)).rejects.toThrow(
      "unsupported production transport http2",
    );
    delete api.transport;
    api.artifact = "aot";
    await expect(compiler.build(topology)).rejects.toThrow("unsupported production artifact aot");
    delete api.artifact;

    const manifest = await compiler.build(topology);
    await expect(runTopology(root, { services: ["api", "missing"] })).rejects.toThrow(
      "Unknown production service: missing",
    );
    await rm(join(root, "dist", "topology", manifest.services[1]!.entry));
    await expect(runTopology(root)).rejects.toThrow("Missing production bundle for service web");
    await expect(fetch(serviceUrl(apiPort))).rejects.toThrow();
  });
});
