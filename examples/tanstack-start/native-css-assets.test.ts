import { expect, test } from "bun:test";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../src/plugins/tanstack-start-build.ts";

test("preserves WebP image bytes referenced by Start route CSS", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-css-assets-test-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    const webp = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64");
    await Bun.write(join(root, "src/routes/fixture.webp"), webp);
    await Bun.write(join(root, "src/routes/home.css"), 'h1 { background: url("./fixture.webp"); }');

    const { serverEntry } = await buildTanStackStart({ root, outdir: "dist" });
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const pageUrl = new URL("http://localhost/");
    const page = await handler.fetch(new Request(pageUrl));
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain("TanStack Start + Forge");
    const stylesheetPath = html.match(/href="(\/_forge\/start\/[\w-]+\.css)"/)?.[1];
    expect(stylesheetPath).toBeDefined();
    const stylesheetUrl = new URL(stylesheetPath!, pageUrl);
    const stylesheet = await handler.fetch(new Request(stylesheetUrl));
    expect(stylesheet.status).toBe(200);
    expect(stylesheet.headers.get("content-type")).toBe("text/css; charset=utf-8");
    const css = await stylesheet.text();
    const reference = css.match(/url\(["']?([^"')]+)["']?\)/)?.[1];
    expect(reference).toBeDefined();
    const imageUrl = new URL(reference!, stylesheetUrl);
    if (imageUrl.protocol === "data:") {
      const image = await fetch(imageUrl);
      expect(image.headers.get("content-type")).toBe("image/webp");
      expect(Buffer.from(await image.arrayBuffer())).toEqual(webp);
      return;
    }
    expect(imageUrl.pathname).toMatch(/^\/_forge\/start\/asset-[\w-]+\.webp$/);
    const image = await handler.fetch(new Request(imageUrl));
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toBe("image/webp");
    expect(image.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(Buffer.from(await image.arrayBuffer())).toEqual(webp);
    const head = await handler.fetch(new Request(imageUrl, { method: "HEAD" }));
    expect(head.status).toBe(200);
    expect(head.headers.get("content-type")).toBe("image/webp");
    expect(await head.text()).toBe("");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
