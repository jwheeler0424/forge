import { expect, test } from "bun:test";
import { cp, mkdtemp, readdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { importedRouteComponent } from "../../src/plugins/tanstack-start-auto-route-components.ts";
import { buildTanStackStart } from "../../src/plugins/tanstack-start-build.ts";

test("splits an imported file route view without splitting its loader", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-route-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    const rootRoute = join(root, "src/routes/__root.tsx");
    await Bun.write(
      rootRoute,
      `import { useEffect } from "react";\n${(await Bun.file(rootRoute).text())
        .replace("createRootRoute,", "createRootRoute, Link,")
        .replace("<body>", '<body><Ready /><Link to="/reports" preload={false}>Reports</Link>')}
function Ready() {
  useEffect(() => { document.body.dataset.ready = 'true'; }, []);
  return null;
}`,
    );
    await Bun.write(
      join(root, "src/routes/reports.tsx"),
      `import { createFileRoute as fileRoute } from "@tanstack/react-router";
import { Report as ReportView } from "../report-view";
export const Route = fileRoute("/reports")({
  loader: () => ({ title: "eager-report-loader-proof" }),
  component: ReportView,
});`,
    );
    await Bun.write(
      join(root, "src/report-view.tsx"),
      `import { getRouteApi } from "@tanstack/react-router";
import "./report-view.css";
const route = getRouteApi("/reports");
export function Report() {
  return <h1 className="auto-report">auto-report-view-proof:{route.useLoaderData().title}</h1>;
}`,
    );
    await Bun.write(join(root, "src/report-view.css"), ".auto-report { color: rgb(17, 83, 149); }");
    const plugin = pathToFileURL(
      resolve(import.meta.dir, "../../src/plugins/tanstack-start.ts"),
    ).href;
    await Bun.write(
      join(root, "forge.config.ts"),
      `import { tanstackStartPlugin } from ${JSON.stringify(plugin)};
export default { plugins: [tanstackStartPlugin], tanstackStart: { autoSplitRouteComponents: true } };`,
    );
    const build = Bun.spawnSync(
      [process.execPath, "--no-env-file", resolve(import.meta.dir, "../../bin/forge.ts"), "build"],
      { cwd: root },
    );
    if (build.exitCode !== 0) throw new Error(build.stderr.toString());
    const assetDir = join(root, "dist/public/_forge/start");
    const assets = await Promise.all(
      (await readdir(assetDir))
        .filter((name) => /\.(?:js|css)$/.test(name))
        .map(async (name) => ({
          url: `/_forge/start/${name}`,
          text: await Bun.file(join(assetDir, name)).text(),
        })),
    );
    const { default: handler } = await import(pathToFileURL(join(root, "dist/server.mjs")).href);
    const requests: string[] = [];
    const server = Bun.serve({
      port: 0,
      fetch(request) {
        requests.push(new URL(request.url).pathname);
        return handler.fetch(request);
      },
    });
    try {
      const origin = `http://localhost:${server.port}`;
      const home = await (await fetch(origin)).text();
      const report = await (await fetch(`${origin}/reports`)).text();
      expect(report).toContain('class="auto-report">auto-report-view-proof:');
      expect(report).toContain("eager-report-loader-proof");
      const viewAsset = assets.find(({ text }) => text.includes("auto-report-view-proof"))!;
      const loaderAsset = assets.find(({ text }) => text.includes("eager-report-loader-proof"))!;
      const styleAsset = assets.find(({ text }) => text.includes(".auto-report"))!;
      expect(home).toContain(loaderAsset.url);
      for (const asset of [viewAsset, styleAsset]) {
        expect(home).not.toContain(asset.url);
        expect(report).toContain(asset.url);
      }
      expect(report).toContain(`rel="modulepreload" href="${viewAsset.url}"`);
      expect(report).toContain(`rel="stylesheet" href="${styleAsset.url}"`);

      requests.length = 0;
      await using chrome = new Bun.WebView({ backend: { type: "chrome", url: false } });
      await chrome.navigate(origin);
      const waitFor = (condition: string) =>
        chrome.evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 5000;
        function check() {
          if (${condition}) return resolve(true);
          if (performance.now() > deadline) return reject(new Error('Browser condition did not settle'));
          requestAnimationFrame(check);
        }
        check();
      })`);
      await waitFor("document.body.dataset.ready === 'true'");
      expect(requests).not.toContain(viewAsset.url);
      expect(requests).not.toContain(styleAsset.url);
      const timeOrigin = await chrome.evaluate("performance.timeOrigin");
      await chrome.click('a[href="/reports"]');
      await waitFor(`(() => {
        const heading = document.querySelector('.auto-report');
        return heading?.textContent === 'auto-report-view-proof:eager-report-loader-proof' &&
          getComputedStyle(heading).color === 'rgb(17, 83, 149)';
      })()`);
      expect(await chrome.evaluate("performance.timeOrigin")).toBe(timeOrigin);
      expect(requests).toContain(viewAsset.url);
      expect(requests).toContain(styleAsset.url);
    } finally {
      server.stop(true);
    }

    const eagerView = async (outdir: string, autoSplitRouteComponents = false) => {
      const { serverEntry } = await buildTanStackStart({ root, outdir, autoSplitRouteComponents });
      const { default: eagerHandler } = await import(pathToFileURL(serverEntry).href);
      const response = await eagerHandler.fetch(new Request("http://localhost/"));
      const html = await response.text();
      const preloads = [...html.matchAll(/rel="modulepreload" href="\/_forge\/start\/([^"]+)"/g)];
      return (
        await Promise.all(
          preloads.map(([, name]) =>
            Bun.file(join(root, outdir, "public/_forge/start", name!)).text(),
          ),
        )
      ).join("\n");
    };
    expect(await eagerView("opt-out")).toContain("auto-report-view-proof");
    const homeRoute = join(root, "src/routes/index.tsx");
    await Bun.write(
      homeRoute,
      `import { Report } from "../report-view";\n${(await Bun.file(homeRoute).text()).replace(
        "component: Page",
        "component: Page, loader: () => Report.name",
      )}`,
    );
    expect(await eagerView("shared", true)).toContain("auto-report-view-proof");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 30000);

test("only lifts a single-use import binding from the official route factory", () => {
  const file = join(import.meta.dir, "src/routes/index.tsx");
  const transform = importedRouteComponent(import.meta.dir);
  const route = 'import { createFileRoute as fileRoute } from "@tanstack/react-router";';
  const imported = 'import View from "../router";';
  const source = `${route}\n${imported}\nexport const Route = fileRoute("/")({ component: View });`;
  expect(transform(file, "/", source)?.contents).toContain('import("../router"), "default"');
  expect(
    transform(file, "/", source.replace("component: View", '"component": View')),
  ).toBeDefined();
  for (const unsupported of [
    source.replace("component: View", "component: () => View()"),
    source.replace("component: View", "component: View, loader: () => View"),
    source.replace("component: View", "component: View, ...options"),
    source.replace(imported, 'import View from "react";'),
    source.replace(imported, 'import View, { getRouter } from "../router";'),
    source.replace(imported, 'import * as View from "../router";'),
    source.replace(route, "const fileRoute = () => () => null;"),
  ]) {
    expect(transform(file, "/", unsupported)).toBeUndefined();
  }
});
