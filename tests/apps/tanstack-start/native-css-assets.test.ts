import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build.ts";

const chrome = [
  Bun.which("chrome"),
  Bun.which("google-chrome"),
  Bun.which("chromium"),
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((path) => path && existsSync(path));
const realFont = [
  "C:/Windows/Fonts/arial.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  "/System/Library/Fonts/Supplemental/Arial.ttf",
].find((path) => existsSync(path));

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

test("emits fonts referenced by JavaScript-linked Start route CSS", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-css-assets-test-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    const fonts = [
      { extension: "ttf", type: "font/ttf", bytes: Buffer.alloc(131072, 1) },
      { extension: "otf", type: "font/otf", bytes: Buffer.alloc(131072, 2) },
      { extension: "woff", type: "font/woff", bytes: Buffer.alloc(131072, 3) },
      { extension: "woff2", type: "font/woff2", bytes: Buffer.alloc(131072, 4) },
    ];
    for (const font of fonts) {
      await Bun.write(join(root, `src/routes/fixture.font.${font.extension}`), font.bytes);
    }
    await Bun.write(
      join(root, "src/routes/home.css"),
      fonts
        .map(
          (font) =>
            `@font-face { font-family: "Fixture-${font.extension}"; src: url("./fixture.font.${font.extension}"); }`,
        )
        .join("\n"),
    );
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
    const css = await stylesheet.text();
    const references = [...css.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map((match) => match[1]!);
    expect(references).toHaveLength(fonts.length);
    for (const font of fonts) {
      const reference = references.find((value) => value.endsWith(`.${font.extension}`));
      expect(reference).toBeDefined();
      const fontUrl = new URL(reference!, stylesheetUrl);
      expect(fontUrl.pathname).toMatch(
        new RegExp(`^/_forge/start/asset-[\\w-]+\\.${font.extension}$`),
      );
      const response = await handler.fetch(new Request(fontUrl));
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe(font.type);
      expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
      expect(Buffer.from(await response.arrayBuffer())).toEqual(font.bytes);
      const head = await handler.fetch(new Request(fontUrl, { method: "HEAD" }));
      expect(head.status).toBe(200);
      expect(head.headers.get("content-type")).toBe(font.type);
      expect(head.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
      expect(await head.text()).toBe("");
    }
    const routePath = join(root, "src/routes/index.tsx");
    const route = await Bun.file(routePath).text();
    await Bun.write(
      routePath,
      route
        .replace(
          'import "./home.css";',
          'import "./home.css";\nimport fontUrl from "./fixture.font.woff2";',
        )
        .replace("data-hydrated={hydrated}", "data-hydrated={hydrated} data-font={fontUrl}"),
    );
    const direct = await buildTanStackStart({ root, outdir: "direct-import" });
    const { default: directHandler } = await import(pathToFileURL(direct.serverEntry).href);
    const directHtml = await (await directHandler.fetch(new Request(pageUrl))).text();
    const directFont = directHtml.match(/data-font="([^"]+)"/)?.[1];
    expect(directFont).toMatch(/^\/_forge\/start\/asset-[\w-]+\.woff2$/);
    const directResponse = await directHandler.fetch(new Request(new URL(directFont!, pageUrl)));
    expect(Buffer.from(await directResponse.arrayBuffer())).toEqual(fonts[3]!.bytes);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test.skipIf(!chrome || !realFont)(
  "loads an emitted route font in Chrome",
  async () => {
    if (!realFont) throw new Error("A real font is required");
    const root = await mkdtemp(join(import.meta.dir, ".native-css-assets-test-"));
    try {
      await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
      await Bun.write(join(root, "package.json"), '{"type":"module"}');
      await cp(realFont, join(root, "src/routes/fixture.ttf"));
      await Bun.write(
        join(root, "src/routes/home.css"),
        '@font-face { font-family: "Forge Fixture"; src: url("./fixture.ttf"); } h1 { font-family: "Forge Fixture"; }',
      );
      const { serverEntry } = await buildTanStackStart({ root, outdir: "dist" });
      const { default: handler } = await import(pathToFileURL(serverEntry).href);
      const requests: string[] = [];
      const server = Bun.serve({
        port: 0,
        fetch(request) {
          requests.push(new URL(request.url).pathname);
          return handler.fetch(request);
        },
      });
      try {
        await using browser = new Bun.WebView({
          backend:
            process.platform === "linux"
              ? {
                  type: "chrome",
                  path: "/usr/bin/chromium",
                  argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
                  url: false,
                }
              : { type: "chrome", url: false },
        });
        await browser.navigate(server.url.href);
        expect(
          await browser.evaluate(`document.fonts.ready.then(() =>
        Array.from(document.fonts).some(face => face.family === "Forge Fixture" && face.status === "loaded") &&
        getComputedStyle(document.querySelector("h1")).fontFamily.includes("Forge Fixture"))`),
        ).toBe(true);
        expect(requests.some((path) => /^\/_forge\/start\/asset-[\w-]+\.ttf$/.test(path))).toBe(
          true,
        );
      } finally {
        await server.stop(true);
      }
    } finally {
      await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  },
  30_000,
);
