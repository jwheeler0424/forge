import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../src/plugins/tanstack-start-build.ts";

const chrome = [
  Bun.which("chrome"),
  Bun.which("google-chrome"),
  Bun.which("chromium"),
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((path) => path && existsSync(path));

async function checkCssModules(browserPath?: string) {
  const root = await mkdtemp(join(import.meta.dir, ".native-css-modules-test-"));
  let browser: ReturnType<typeof Bun.spawn> | undefined;
  let server: ReturnType<typeof Bun.serve> | undefined;
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(join(root, "src/routes/base.module.css"), ".base { padding-left: 13px; }");
    await Bun.write(
      join(root, "src/routes/probe.module.css"),
      `
      @import "./base.module.css";
      .probe { composes: base from "./base.module.css"; color: rgb(12, 34, 56); }
    `,
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      `
      import { createFileRoute } from "@tanstack/react-router";
      import { useEffect } from "react";
      import styles from "./probe.module.css";
      export const Route = createFileRoute("/")({ component: Page });
      function Page() {
        useEffect(() => {
          const element = document.getElementById("css-module-probe");
          const style = getComputedStyle(element);
          void fetch("/observation", { method: "POST", body: JSON.stringify({
            className: element.className, exported: styles.probe,
            color: style.color, padding: style.paddingLeft,
            stylesheets: document.querySelectorAll('link[rel="stylesheet"]').length,
          }) });
        }, []);
        return <h1 id="css-module-probe" className={styles.probe}>CSS Modules</h1>;
      }
    `,
    );

    const { serverEntry } = await buildTanStackStart({ root, outdir: "dist" });
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const pageUrl = new URL("http://localhost/");
    const page = await handler.fetch(new Request(pageUrl));
    expect(page.status).toBe(200);
    const html = await page.text();
    const className = html.match(/id="css-module-probe" class="([^"]+)"/)?.[1];
    expect(className?.split(/\s+/)).toHaveLength(2);
    expect(className?.split(/\s+/)).not.toContain("probe");
    const sheets = [...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/g)];
    expect(sheets).toHaveLength(1);
    const href = sheets[0]?.[0].match(/href="([^"]+)"/)?.[1];
    expect(href).toBeDefined();
    const stylesheet = await handler.fetch(new Request(new URL(href!, pageUrl)));
    expect(stylesheet.status).toBe(200);
    const css = await stylesheet.text();
    for (const token of className!.split(/\s+/)) {
      expect(css.split(`.${token}`)).toHaveLength(2);
    }

    expect([...new Bun.Glob("*.css").scanSync(join(root, "dist"))]).toEqual([]);

    if (!browserPath) return;
    const observation = Promise.withResolvers<unknown>();
    server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        if (new URL(request.url).pathname === "/observation" && request.method === "POST") {
          observation.resolve(await request.json());
          return new Response(null, { status: 204 });
        }
        return handler.fetch(request);
      },
    });
    browser = Bun.spawn(
      [
        browserPath,
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        `--user-data-dir=${join(root, "profile")}`,
        server.url.href,
      ],
      {
        stdout: "ignore",
        stderr: "ignore",
      },
    );
    expect(
      await Promise.race([
        observation.promise,
        browser.exited.then((code) => {
          throw new Error(`Chrome exited before hydration: ${code}`);
        }),
        Bun.sleep(8_000).then(() => {
          throw new Error("Chrome did not hydrate the CSS module fixture");
        }),
      ]),
    ).toEqual({
      className,
      exported: className,
      color: "rgb(12, 34, 56)",
      padding: "13px",
      stylesheets: 1,
    });
  } finally {
    browser?.kill();
    await browser?.exited;
    await server?.stop(true);
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}

test(
  "renders scoped CSS module classes with one browser stylesheet in Start SSR",
  () => checkCssModules(),
  30_000,
);
test.skipIf(!chrome)(
  "hydrates with the SSR class mapping and stylesheet in Chrome",
  () => {
    if (!chrome) throw new Error("Chrome is required for the CSS module hydration test");
    return checkCssModules(chrome);
  },
  30_000,
);
