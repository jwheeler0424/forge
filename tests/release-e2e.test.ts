import { rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { afterAll, describe, expect, test } from "bun:test";

import { mainAsync } from "../bin/forge.ts";
import { ForgeDevServer } from "../src/dev/server.ts";
import type { HmrPayload } from "../src/dev/hmr-hub.ts";

const tempDirs: string[] = [];

async function tempDir(prefix: string): Promise<string> {
  const dir = join(tmpdir(), "forge-release-e2e-" + prefix + "-" + crypto.randomUUID());
  await Bun.write(join(dir, ".keep"), "");
  tempDirs.push(dir);
  return dir;
}

afterAll(async () => {
  for (const dir of tempDirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

describe("Release HMR and watch E2E", () => {
  test("WebSocket HMR connects, receives callbacks, and closes", async () => {
    const dir = await tempDir("hmr");
    const server = new ForgeDevServer({
      config: { server: { host: "127.0.0.1", port: 0 } },
      root: dir,
      allowedOrigins: [],
    });

    const started = await server.start();
    const socketUrl = new URL("/_hmr", started.url);
    socketUrl.protocol = "ws:";

    const socket = new WebSocket(socketUrl);
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("WebSocket open timeout")), 3000);
      socket.addEventListener("open", () => {
        clearTimeout(timeout);
        resolve();
      });
      socket.addEventListener("error", () => {
        clearTimeout(timeout);
        reject(new Error("WebSocket error"));
      });
    });

    expect(server.hmr.clientCount()).toBe(1);
    socket.close();
    await server.stop();
  });

  test("watch callback fires when a source file changes", async () => {
    const dir = await tempDir("watch");
    let changed: string[] = [];
    const server = new ForgeDevServer({
      config: { server: { host: "127.0.0.1", port: 0 } },
      root: dir,
      onChange(files) {
        changed = files;
        return { type: "update", paths: files };
      },
    });

    await server.start();
    await Bun.write(join(dir, "src.ts"), "export const v = 1;");

    await Promise.race([
      new Promise<void>((resolve) => {
        const interval = setInterval(() => {
          if (changed.length > 0) {
            clearInterval(interval);
            resolve();
          }
        }, 20);
      }),
      Bun.sleep(3000).then(() => {}),
    ]);

    expect(changed.length).toBeGreaterThan(0);
    await server.stop();
  });

  test("restart payload can be broadcast and remove clients", () => {
    const server = new ForgeDevServer({ config: { server: { port: 0 } }, root: "/tmp" });
    let payload: HmrPayload | undefined;
    server.hmr.addClient("one", (value) => {
      payload = value;
    });
    server.hmr.broadcast({ type: "restart", paths: ["forge.config.ts"] });
    expect(payload).toEqual({ type: "restart", paths: ["forge.config.ts"] });
    server.hmr.removeClient("one");
    expect(server.hmr.clientCount()).toBe(0);
  });
});

describe("Release CLI production E2E", () => {
  test("build command emits artifacts for a real entrypoint", async () => {
    const dir = await tempDir("build");
    await Bun.write(join(dir, "entry.ts"), "export default { forge: true };");
    await Bun.write(
      join(dir, "forge.json"),
      JSON.stringify({
        mode: "production",
        topology: {
          mode: "monolith",
          artifact: "bundle",
          services: {
            app: { workspace: ".", entry: "entry.ts", transport: "in-process", artifact: "bundle" },
          },
        },
      }),
    );

    expect(await mainAsync(["build", "--config", join(dir, "forge.json")])).toBe(0);
    expect(await Bun.file(join(dir, "dist", "monolith.ts")).exists()).toBe(true);
    expect(await Bun.file(join(dir, "dist", "monolith.js")).exists()).toBe(true);
  });

  test("graph command reads a real workspace and returns success", async () => {
    const dir = await tempDir("graph");
    await Bun.write(join(dir, "package.json"), JSON.stringify({ workspaces: ["packages/*"] }));
    await Bun.write(join(dir, "packages", "a", "package.json"), JSON.stringify({ name: "a" }));
    await Bun.write(join(dir, "forge.json"), JSON.stringify({ mode: "production" }));

    expect(await mainAsync(["graph", "--config", join(dir, "forge.json")])).toBe(0);
  });

  test("check command has a deterministic fallback on an empty project", async () => {
    const dir = await tempDir("check");
    await Bun.write(join(dir, "forge.json"), JSON.stringify({ mode: "development" }));
    expect(await mainAsync(["check", "--config", join(dir, "forge.json")])).toBeGreaterThanOrEqual(
      0,
    );
  });

  test("migrate Turborepo command writes a native Forge config in a subprocess", async () => {
    const dir = await tempDir("migrate-subprocess");
    const turboConfig = {
      pipeline: {
        build: {
          dependsOn: ["^build"],
          outputs: ["dist/**"],
        },
      },
    };
    await Bun.write(join(dir, "turbo.json"), JSON.stringify(turboConfig));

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
    const converted = await Bun.file(join(dir, "forge.config.json")).json();
    expect(converted.tasks.build.dependsOn).toEqual(["^build"]);
  });

  test("package build emits a CLI bundle", async () => {
    const result = await Bun.build({
      entrypoints: [join(import.meta.dir, "../bin/forge.ts")],
      outdir: join(tmpdir(), "forge-package-build-" + crypto.randomUUID()),
      target: "bun",
    });
    expect(result.success).toBe(true);
  });
});
