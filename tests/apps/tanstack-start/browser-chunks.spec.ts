import { expect, test } from "bun:test";
import { cp, mkdtemp, readdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build.ts";

test("serves linked browser chunks and keeps dynamic imports out of SSR preloads", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".browser-chunks-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
    await cp(join(import.meta.dir, "package.json"), join(root, "package.json"));
    await Bun.write(join(root, "src/shared.ts"), 'export const shared = "forge-shared-chunk";');
    const rootRoute = join(root, "src/routes/__root.tsx");
    await Bun.write(
      rootRoute,
      (await Bun.file(rootRoute).text())
        .replace("HeadContent, Outlet", "HeadContent, Link, Outlet")
        .replace("<Outlet />", '<Link to="/split">Split route</Link><Outlet />'),
    );
    await Bun.write(
      join(root, "src/routes/split.tsx"),
      `import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/split")({});`,
    );
    await Bun.write(
      join(root, "src/routes/split.lazy.tsx"),
      `import { createLazyFileRoute } from "@tanstack/react-router";
import { shared } from "../shared";
export const Route = createLazyFileRoute("/split")({
  component: () => <p id="split-content">{shared}:forge-lazy-chunk</p>,
});`,
    );
    await Bun.write(
      join(root, "src/client.tsx"),
      `import { StartClient } from "@tanstack/react-start/client";
import { hydrateRoot } from "react-dom/client";
import { shared } from "./shared";
export { shared };
document.documentElement.dataset.shared = shared;
hydrateRoot(document, <StartClient />);`,
    );

    const { serverEntry, clientEntry, clientUrl } = await buildTanStackStart({
      root,
      outdir: "dist",
    });
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const requests: string[] = [];
    using server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(request) {
        requests.push(new URL(request.url).pathname);
        return handler.fetch(request);
      },
    });
    const visit = (path: string, method = "GET") => fetch(new URL(path, server.url), { method });
    const entry = await visit(clientUrl);
    expect(entry.status).toBe(200);
    const entryCode = await entry.text();
    expect(entryCode.includes("forge-lazy-chunk")).toBe(false);
    expect(entryCode.includes("forge-start-server-only")).toBe(false);
    const imports = new Bun.Transpiler({ loader: "js" }).scanImports(entryCode);
    const assetUrl = (path: string) => new URL(path, new URL(clientUrl, server.url)).pathname;
    const sharedUrls = imports
      .filter((item) => item.kind === "import-statement" && /chunk-[^/]+\.js$/.test(item.path))
      .map((item) => assetUrl(item.path));
    expect(sharedUrls.length).toBeGreaterThan(0);
    const assetDir = dirname(clientEntry);
    const chunks = (await readdir(assetDir)).filter((name) => /^chunk-.*\.js$/.test(name));
    const lazyChunks = await Promise.all(
      chunks.map(async (name) => {
        const code = await Bun.file(join(assetDir, name)).text();
        expect(code.includes("forge-start-server-only")).toBe(false);
        return { name, lazy: code.includes("forge-lazy-chunk") };
      }),
    );
    const lazyChunk = lazyChunks.find(({ lazy }) => lazy);
    if (!lazyChunk) throw new Error("Missing browser artifact for the lazy route");
    const lazyUrl = assetUrl(lazyChunk.name);
    const page = await visit("/");
    expect(page.status).toBe(200);
    const html = await page.text();
    const preloads: string[] = [];
    new HTMLRewriter()
      .on('link[rel="modulepreload"][href]', {
        element(link) {
          const href = link.getAttribute("href");
          if (href) preloads.push(href);
        },
      })
      .transform(html);
    for (const url of sharedUrls) expect(preloads).toContain(url);
    expect(preloads).not.toContain(lazyUrl);
    expect(html).toContain(clientUrl);

    const lazy = await visit(lazyUrl);
    expect(lazy.status).toBe(200);
    expect(lazy.headers.get("content-type")).toContain("text/javascript");
    expect(lazy.headers.get("cache-control")).toContain("immutable");
    expect(await lazy.text()).toContain("forge-lazy-chunk");
    const head = await visit(lazyUrl, "HEAD");
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
    expect((await visit(lazyUrl, "POST")).status).toBe(404);
    await Bun.write(join(assetDir, "unlisted.js"), "not a build artifact");
    expect((await visit(assetUrl("unlisted.js"))).status).toBe(404);
    expect((await visit("/_forge/start/server.mjs")).status).toBe(404);
    const direct = await visit("/split");
    expect(direct.status).toBe(200);
    expect(await direct.text()).toContain("forge-lazy-chunk");

    requests.length = 0;
    await using browser = new Bun.WebView({ backend: "chrome" });
    await browser.navigate(server.url.href);
    const waitFor = async (expression: string, expected: string) => {
      const deadline = AbortSignal.timeout(3000);
      while (!deadline.aborted) {
        const value = await browser.evaluate(expression);
        if (value === expected) return;
        await Bun.sleep(25);
      }
      expect(await browser.evaluate(expression)).toBe(expected);
    };
    await waitFor('document.querySelector("h1")?.dataset.hydrated', "true");
    expect(await browser.evaluate("document.documentElement.dataset.shared")).toBe(
      "forge-shared-chunk",
    );
    for (const url of sharedUrls) expect(requests).toContain(url);
    expect(requests).not.toContain(lazyUrl);
    await browser.evaluate(`document.querySelector('a[href="/split"]').click()`);
    await waitFor(
      'document.querySelector("#split-content")?.textContent',
      "forge-shared-chunk:forge-lazy-chunk",
    );
    expect(requests).toContain(lazyUrl);
    expect(requests).not.toContain("/split");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 15_000);
