import { expect, spyOn, test } from "bun:test";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { join } from "node:path";

import { createMiddlewareGraphResolver } from "../../../src/plugins/tanstack-start-middleware.ts";

test("middleware snapshots reject a missing browser target instead of using the server target", async () => {
  const graph = createMiddlewareGraphResolver({
    root: import.meta.dir,
    runtime: "react",
    development: false,
    watched: new Set(),
  });
  const resolver = spyOn(graph, "resolve").mockImplementation(
    async (_importer, _specifier, browser) => {
      if (browser) throw new Error("browser target unavailable");
      return { resolved: "/private/server.ts", packageRoot: undefined };
    },
  );
  try {
    await expect(graph.resolutionSnapshot("/fixture/actions.ts", "./selector")).rejects.toThrow(
      "browser target unavailable",
    );
    expect(resolver.mock.calls.filter((call) => call[2])).toHaveLength(1);
    expect(resolver.mock.calls.filter((call) => !call[2])).toHaveLength(1);
  } finally {
    resolver.mockRestore();
  }
});

test("missing browser exports fail privately and a fresh graph recovers", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".middleware-snapshot-recovery-"));
  const importer = join(root, "src/actions.ts");
  const browser = join(root, "node_modules/selector-fixture/browser.ts");
  const server = join(root, "node_modules/selector-fixture/server.ts");
  const provisional = new Set<string>();
  try {
    await Promise.all([
      Bun.write(join(root, "package.json"), '{"type":"module"}'),
      Bun.write(importer, "export {};"),
      Bun.write(
        join(root, "node_modules/selector-fixture/package.json"),
        '{"name":"selector-fixture","exports":{"browser":"./browser.ts","default":"./server.ts"}}',
      ),
      Bun.write(server, 'export const secret = "private-snapshot-marker";'),
    ]);
    const graph = createMiddlewareGraphResolver({
      root: await realpath(root),
      runtime: "react",
      development: true,
      provisional,
      watched: new Set(),
    });
    let diagnostic = "";
    try {
      await graph.resolutionSnapshot(importer, "selector-fixture");
    } catch (error) {
      diagnostic = String(error);
    }
    expect(diagnostic).toContain("Cannot prove middleware resolution");
    expect(diagnostic).not.toContain("private-snapshot-marker");
    expect(provisional.has(browser)).toBe(true);

    await Bun.write(browser, "export const selected = true;");
    const next = createMiddlewareGraphResolver({
      root: await realpath(root),
      runtime: "react",
      development: true,
      provisional: new Set(),
      watched: new Set(),
    });
    expect(await next.resolutionSnapshot(importer, "selector-fixture")).toMatchObject({
      browser: { resolved: await realpath(browser) },
      server: { resolved: await realpath(server) },
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
