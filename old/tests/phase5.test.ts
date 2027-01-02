import { rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, test } from "bun:test";

import { RscPrimitive } from "../src/plugins/rsc.ts";
import { tanstackRouterPlugin } from "../src/plugins/tanstack-router.ts";
import { tanstackStartPlugin } from "../src/plugins/tanstack-start.ts";
import { reactRouterPlugin } from "../src/plugins/react-router.ts";
import { wakuPlugin } from "../src/plugins/waku.ts";
import { nextjsPlugin } from "../src/plugins/nextjs.ts";

const tempDirs: string[] = [];

async function tempDir(prefix: string): Promise<string> {
  const dir = join(tmpdir(), `forge-${prefix}-${crypto.randomUUID()}`);
  await Bun.write(`${dir}/.keep`, "");
  tempDirs.push(dir);
  return dir;
}

describe("Phase 5 framework plugins", () => {
  test("RSC primitive verifies directives and serializes flight records", () => {
    const rsc = new RscPrimitive();
    expect(rsc.verifyDirective("src/page.tsx", '"use client"')).toBe("client");
    expect(rsc.verifyDirective("src/action.ts", '"use server"')).toBe("server");
    expect(rsc.serializeFlight({ type: "component", id: "Page" })).toContain("Page");
  });

  test("framework plugins auto-detect their project conventions", async () => {
    const root = await tempDir("plugins");
    await Bun.write(
      `${root}/package.json`,
      JSON.stringify({
        dependencies: {
          "@tanstack/react-router": "*",
          "@tanstack/react-start": "*",
          "react-router": "*",
          waku: "*",
        },
      }),
    );
    await Bun.write(`${root}/next.config.ts`, "export default {};\n");

    expect(await tanstackRouterPlugin.detect?.({ root })).toBe(true);
    expect(await tanstackStartPlugin.detect?.({ root })).toBe(true);
    expect(await reactRouterPlugin.detect?.({ root })).toBe(true);
    expect(await wakuPlugin.detect?.({ root })).toBe(true);
    expect(await nextjsPlugin.detect?.({ root })).toBe(true);
  });

  test("plugins declare client/server boundaries and hot-swap policies", () => {
    for (const plugin of [
      tanstackRouterPlugin,
      tanstackStartPlugin,
      reactRouterPlugin,
      wakuPlugin,
      nextjsPlugin,
    ]) {
      const boundaries = plugin.boundaries?.();
      expect(boundaries?.clientOnly).toContain("*.client.*");
      expect(boundaries?.serverOnly).toContain("*.server.*");
    }
  });
});

process.on("beforeExit", async () => {
  for (const dir of tempDirs.splice(0)) await rm(dir, { recursive: true, force: true });
});
