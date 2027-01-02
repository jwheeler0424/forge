import { rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { describe, expect, test } from "bun:test";

import { TopologyCompiler } from "../src/build/topology-compiler.ts";
import { DockerDeployAdapter } from "../src/adapters/deploy/docker.ts";
import { TransportAdapters } from "../src/adapters/transport.ts";

describe("Step 0.4.0 runnable topology", () => {
  test("emits a runnable monolith entrypoint", async () => {
    const root = join(tmpdir(), `forge-monolith-${crypto.randomUUID()}`);
    await Bun.write(`${root}/services/web.ts`, `export default () => new Response("web")`);
    await Bun.write(
      `${root}/services/api.ts`,
      `export default {
      prefix: "api",
      async fetch(request) { return new Response(this.prefix + ":" + await request.text(), { status: 201 }); },
    };`,
    );

    const compiler = new TopologyCompiler(root);
    await compiler.emit({
      mode: "monolith",
      artifact: "bundle",
      services: {
        web: {
          workspace: "services",
          entry: "services/web.ts",
          transport: "in-process",
          artifact: "bundle",
        },
        api: {
          workspace: "services",
          entry: "services/api.ts",
          transport: "in-process",
          artifact: "bundle",
        },
      },
    });

    try {
      const { default: app } = await import(pathToFileURL(join(root, "dist/monolith.ts")).href);
      const response = await app.fetch(
        new Request("http://localhost/api/items", { method: "POST", body: "item" }),
      );
      expect(response.status).toBe(201);
      expect(await response.text()).toBe("api:item");
      expect(await (await app.fetch(new Request("http://localhost/web"))).text()).toBe("web");
      expect((await app.fetch(new Request("http://localhost/apix"))).status).toBe(404);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("emits runnable microservice entries and transport adapters", async () => {
    const root = join(tmpdir(), `forge-microservices-${crypto.randomUUID()}`);
    await Bun.write(`${root}/services/api.ts`, `export default () => new Response("api")`);

    const compiler = new TopologyCompiler(root);
    await compiler.emit({
      mode: "microservices",
      artifact: "bundle",
      services: {
        api: {
          workspace: "services",
          entry: "services/api.ts",
          port: 4100,
          transport: "http2",
          artifact: "bundle",
        },
      },
    });

    expect(await Bun.file(`${root}/dist/api/entry.ts`).exists()).toBe(true);
    expect(await Bun.file(`${root}/dist/topology.manifest.json`).exists()).toBe(true);
    const { default: app } = await import(pathToFileURL(join(root, "dist/api/entry.ts")).href);
    expect(await (await app.fetch(new Request("http://localhost/"))).text()).toBe("api");

    const transport = new TransportAdapters();
    expect(transport.describe("http2")).toContain("HTTP/2");
    expect(transport.describe("in-process")).toContain("in-process");

    await rm(root, { recursive: true, force: true });
  });

  test("Docker output includes health and service topology metadata", async () => {
    const root = join(tmpdir(), `forge-docker-${crypto.randomUUID()}`);
    const adapter = new DockerDeployAdapter(root);
    const files = await adapter.emit({
      mode: "microservices",
      artifact: "docker",
      services: {
        api: {
          workspace: "services",
          entry: "services/api.ts",
          port: 4100,
          transport: "http2",
          artifact: "bundle",
        },
      },
    });

    expect(files["compose.yaml"]).toContain("healthcheck:");
    expect(files["compose.yaml"]).toContain("4100:4100");

    await rm(root, { recursive: true, force: true });
  });
});
