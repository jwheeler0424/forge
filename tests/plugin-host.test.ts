import { describe, expect, test } from "bun:test";

import { adaptVitePlugin } from "../src/core/vite-adapter.ts";
import { ForgePluginHost } from "../src/core/plugin-host.ts";
import { BoundaryGuard, BoundaryViolationError } from "../src/core/boundary-guard.ts";

describe("Phase 2 plugin host", () => {
  test("runs native plugins in pre, normal, post phase order", async () => {
    const host = new ForgePluginHost();
    const calls: string[] = [];

    host.register({
      name: "normal",
      onConfig() {
        calls.push("normal");
      },
    });
    host.register({
      name: "post",
      enforce: "post",
      onConfig() {
        calls.push("post");
      },
    });
    host.register({
      name: "pre",
      enforce: "pre",
      onConfig() {
        calls.push("pre");
      },
    });

    await host.runConfigHooks({}, {});
    expect(calls).toEqual(["pre", "normal", "post"]);
  });

  test("auto-adapts an unmodified Vite plugin", async () => {
    const vitePlugin = {
      name: "vite-example",
      enforce: "pre" as const,
      config() {
        return { mode: "development" as const };
      },
      resolveId(id: string) {
        return id === "virtual-example" ? "\0virtual-example" : null;
      },
    };

    const adapted = adaptVitePlugin(vitePlugin);
    expect(adapted.name).toBe("vite-example");
    expect(adapted.enforce).toBe("pre");

    const host = new ForgePluginHost();
    host.register(vitePlugin);

    const config = await host.runConfigHooks({}, {});
    expect(config.mode).toBe("development");

    const resolved = await host.runResolve({ id: "virtual-example", importer: undefined });
    expect(resolved?.id).toBe("\0virtual-example");
  });

  test("detects plugins and adapts configResolved/build lifecycle hooks", async () => {
    const host = new ForgePluginHost();
    host.register({
      name: "vite-lifecycle",
      detect: ({ root }: { root: string }) => root === "/workspace" || root === "C:/workspace",
      configResolved() {
        return;
      },
      buildStart() {
        return;
      },
      generateBundle() {
        return;
      },
      writeBundle() {
        return;
      },
      transformIndexHtml(html: string) {
        return html;
      },
    } as never);

    expect(await host.runDetect("/workspace")).toBe(true);

    const normalized = host.registered()[0];
    expect(normalized).toBeDefined();
    expect(normalized?.onConfigResolved).toBeTypeOf("function");
    expect(normalized?.onBuildStart).toBeTypeOf("function");
    expect(normalized?.onGenerateBundle).toBeTypeOf("function");
    expect(normalized?.onWriteBundle).toBeTypeOf("function");
    expect(normalized?.onTransformIndexHtml).toBeTypeOf("function");
  });

  test("supports mixed native and Vite hooks in deterministic phase order", async () => {
    const host = new ForgePluginHost();
    const calls: string[] = [];

    host.register({
      name: "mixed",
      enforce: "normal",
      onConfig() {
        calls.push("native");
      },
      config() {
        calls.push("vite");
        return {};
      },
    });

    await host.runConfigHooks({}, {});
    expect(calls).toEqual(["native", "vite"]);
  });

  test("rejects a client import of a server-only module", () => {
    const guard = new BoundaryGuard({
      clientOnly: ["*.client.*", "use client"],
      serverOnly: ["*.server.*", "use server"],
    });

    expect(() =>
      guard.verifyImport("src/page.client.ts", "src/database.server.ts", "use server"),
    ).toThrow(BoundaryViolationError);
  });

  test("allows shared and matching boundaries", () => {
    const guard = new BoundaryGuard({
      clientOnly: ["*.client.*", "use client"],
      serverOnly: ["*.server.*", "use server"],
    });

    expect(() =>
      guard.verifyImport("src/page.client.ts", "src/button.ts", "use client"),
    ).not.toThrow();
    expect(() =>
      guard.verifyImport("src/database.server.ts", "src/schema.server.ts", "use server"),
    ).not.toThrow();
  });
});
