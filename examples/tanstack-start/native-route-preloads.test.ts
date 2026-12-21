import { expect, test } from "bun:test";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../src/plugins/tanstack-start-build.ts";

test("preloads the matched lazy route chunk but not on an unrelated route", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-route-preloads-test-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
    await rm(join(root, "src/server.ts"));
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    const rootRoute = join(root, "src/routes/__root.tsx");
    await Bun.write(
      rootRoute,
      `import "../global.css";\n${(await Bun.file(rootRoute).text())
        .replace("createRootRoute,", "createRootRoute, Link,")
        .replace("<body>", '<body><Link to="/reports">Reports</Link>')}`,
    );
    await Bun.write(join(root, "src/global.css"), ".forge-global { color: green; }");
    await Bun.write(join(root, "src/routes/reports.css"), ".forge-reports { color: red; }");
    await Bun.write(
      join(root, "src/routes/reports.tsx"),
      `import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/reports")({});`,
    );
    await Bun.write(
      join(root, "src/routes/reports.lazy.tsx"),
      `import { createLazyFileRoute } from "@tanstack/react-router";
    import "../global.css";
    import "./reports.css";
    export const Route = createLazyFileRoute("/reports")({ component: () => <h1 className="forge-reports">Forge lazy reports</h1> });`,
    );

    const { serverEntry, clientUrl } = await buildTanStackStart({ root, outdir: "dist" });
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const reportsUrl = new URL("http://localhost/reports");
    const options = { responseLinkHeader: true };
    const reports = await handler.fetch(new Request(reportsUrl), options);
    expect(reports.status).toBe(200);
    const reportsHtml = await reports.text();
    expect(reportsHtml).toContain("Forge lazy reports");
    const home = await handler.fetch(new Request(new URL("/", reportsUrl)), options);
    expect(home.status).toBe(200);
    const homeHtml = await home.text();
    expect(homeHtml).toContain("TanStack Start + Forge");
    const homeLinks = home.headers.get("link") ?? "";
    expect(homeLinks).toContain(`<${clientUrl}>; rel=modulepreload`);

    const routeChunks = [
      ...(reports.headers.get("link") ?? "").matchAll(
        /<(\/_forge\/start\/chunk-[\w-]+\.js)>; rel=modulepreload/g,
      ),
    ]
      .map((match) => match[1]!)
      .filter((url) => !homeLinks.includes(`<${url}>`));
    const scripts = await Promise.all(
      routeChunks.map(async (url) => {
        const chunk = await handler.fetch(new Request(new URL(url, reportsUrl)));
        expect(chunk.status).toBe(200);
        return chunk.text();
      }),
    );
    expect(scripts.some((source) => source.includes("Forge lazy reports"))).toBe(true);

    const stylesheetUrls = (html: string) =>
      [...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map(
        (match) => match[1]!,
      );
    const reportsStyles = stylesheetUrls(reportsHtml);
    const homeStyles = stylesheetUrls(homeHtml);
    const styles = await Promise.all(
      reportsStyles.map(async (url) => {
        const response = await handler.fetch(new Request(new URL(url, reportsUrl)));
        expect(response.status).toBe(200);
        return { url, text: await response.text() };
      }),
    );
    const globalStyle = styles.find(({ text }) => text.includes(".forge-global"));
    const routeStyle = styles.find(
      ({ url, text }) => !homeStyles.includes(url) && text.includes(".forge-reports"),
    );
    expect(globalStyle).toBeDefined();
    expect(routeStyle).toBeDefined();
    expect(homeStyles).toContain(globalStyle!.url);
    expect(homeStyles).not.toContain(routeStyle!.url);
    expect(reports.headers.get("link")).toContain(`<${routeStyle!.url}>; rel=preload; as=style`);
    expect(homeLinks).not.toContain(`<${routeStyle!.url}>`);
    expect(new Set(reportsStyles).size).toBe(reportsStyles.length);
    expect(reportsStyles.filter((url) => url === globalStyle!.url)).toHaveLength(1);
    expect((reports.headers.get("link") ?? "").split(`<${globalStyle!.url}>`).length - 1).toBe(1);

    const server = Bun.serve({ port: 0, fetch: (request) => handler.fetch(request) });
    let view: Bun.WebView | undefined;
    try {
      view = new Bun.WebView({ backend: { type: "chrome", url: false } });
      const origin = `http://localhost:${server.port}`;
      const loaded = (url: string) => `new Promise((resolve, reject) => {
        const timeout = setTimeout(() => { clearInterval(interval); reject(new Error("stylesheet did not load")); }, 5000);
        const interval = setInterval(() => {
          const heading = document.querySelector(".forge-reports");
          const sheet = [...document.styleSheets].find((item) => item.href?.endsWith(${JSON.stringify(url)}));
          if (heading && sheet && [...sheet.cssRules].some((rule) => rule.selectorText === ".forge-reports") && getComputedStyle(heading).color === "rgb(255, 0, 0)") {
            clearTimeout(timeout); clearInterval(interval); resolve(sheet.cssRules.length);
          }
        }, 20);
      })`;
      await view.navigate(`${origin}/reports`);
      expect(await view.evaluate(loaded(routeStyle!.url))).toBeGreaterThan(0);
      await view.navigate(origin);
      await view.evaluate(`new Promise((resolve, reject) => {
        const timeout = setTimeout(() => { clearInterval(interval); reject(new Error("hydration timed out")); }, 5000);
        const interval = setInterval(() => {
          if (document.querySelector('[data-hydrated="true"]')) {
            clearTimeout(timeout); clearInterval(interval); resolve(true);
          }
        }, 20);
      })`);
      const timeOrigin = await view.evaluate("performance.timeOrigin");
      await view.click('a[href="/reports"]');
      expect(await view.evaluate(loaded(globalStyle!.url))).toBeGreaterThan(0);
      expect(await view.evaluate("performance.timeOrigin")).toBe(timeOrigin);
    } finally {
      view?.close();
      server.stop(true);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 15000);
