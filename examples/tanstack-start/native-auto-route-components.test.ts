import { expect, test } from "bun:test";
import { cp, mkdtemp, readdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { importedRouteComponent } from "../../src/plugins/tanstack-start-auto-route-components.ts";
import { buildTanStackStart } from "../../src/plugins/tanstack-start-build.ts";

test("splits an imported file route view without splitting its loader", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-route-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), {
      recursive: true,
    });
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
      await using chrome = new Bun.WebView({
        backend: { type: "chrome", url: false },
      });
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
      const { serverEntry } = await buildTanStackStart({
        root,
        outdir,
        autoSplitRouteComponents,
      });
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

test("builds a local component closure with shared bindings and lazy CSS", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-local-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    const rootRoute = join(root, "src/routes/__root.tsx");
    await Bun.write(
      rootRoute,
      `import { useEffect } from "react";\n${(await Bun.file(rootRoute).text())
        .replace("createRootRoute,", "createRootRoute, Link,")
        .replace("<body>", '<body><Ready /><Link to="/reports" preload={false}>Reports</Link>')}
function Ready() { useEffect(() => { document.body.dataset.ready = 'true'; }, []); return null; }`,
    );
    await Bun.write(
      join(root, "src/routes/reports.tsx"),
      `import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { label } from "../report-view";
const shared = { count: 0 };
shared.count++;
const route = getRouteApi("/reports");
function identity() { return shared; }
function View() { return <h1 className="local-report">{label}:{identity() === shared ? shared.count : "wrong"}:{route.useLoaderData()}</h1>; }
export const Route = createFileRoute("/reports")({ loader: () => shared.count, component: View });`,
    );
    await Bun.write(
      join(root, "src/routes/fallback.tsx"),
      `import { createFileRoute } from "@tanstack/react-router";
let count = 0;
function View() { return <h1>unsupported-eager-proof:{++count}</h1>; }
export const Route = createFileRoute("/fallback")({ component: View });`,
    );
    await Bun.write(
      join(root, "src/report-view.ts"),
      'import "./report-view.css"; export const label = "local-closure-proof";',
    );
    await Bun.write(
      join(root, "src/report-view.css"),
      ".local-report { color: rgb(17, 83, 149); }",
    );
    const { serverEntry } = await buildTanStackStart({
      root,
      outdir: "dist",
      autoSplitRouteComponents: true,
    });
    const assetDir = join(root, "dist/public/_forge/start");
    const assets = await Promise.all(
      (await readdir(assetDir))
        .filter((name) => /\.(?:js|css)$/.test(name))
        .map(async (name) => ({
          url: `/_forge/start/${name}`,
          text: await Bun.file(join(assetDir, name)).text(),
        })),
    );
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
      const origin = `http://localhost:${server.port}`;
      const home = await (await fetch(origin)).text();
      const report = await (await fetch(`${origin}/reports`)).text();
      const fallback = await (await fetch(`${origin}/fallback`)).text();
      expect(report).toContain(
        'class="local-report">local-closure-proof<!-- -->:<!-- -->1<!-- -->:<!-- -->1',
      );
      expect(fallback).toContain("unsupported-eager-proof:");
      const fallbackAsset = assets.find(({ text }) => text.includes("unsupported-eager-proof"))!;
      expect(fallbackAsset).toBeDefined();
      expect(home).toContain(fallbackAsset.url);
      const viewAsset = assets.find(({ text }) => text.includes("local-closure-proof"))!;
      const styleAsset = assets.find(({ text }) => text.includes(".local-report"))!;
      expect(viewAsset).toBeDefined();
      expect(styleAsset).toBeDefined();
      for (const asset of [viewAsset, styleAsset]) {
        expect(home).not.toContain(asset.url);
        expect(report).toContain(asset.url);
      }
      requests.length = 0;
      await using chrome = new Bun.WebView({ backend: { type: "chrome", url: false } });
      await chrome.navigate(origin);
      const waitFor = (condition: string) =>
        chrome.evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 5000;
        function check() { if (${condition}) return resolve(true); if (performance.now() > deadline) return reject(new Error('Browser condition did not settle')); requestAnimationFrame(check); }
        check();
      })`);
      await waitFor("document.body.dataset.ready === 'true'");
      expect(requests).not.toContain(viewAsset.url);
      expect(requests).not.toContain(styleAsset.url);
      const timeOrigin = await chrome.evaluate("performance.timeOrigin");
      await chrome.click('a[href="/reports"]');
      await waitFor(
        `(() => { const heading = document.querySelector('.local-report'); return heading?.textContent === 'local-closure-proof:1:1' && getComputedStyle(heading).color === 'rgb(17, 83, 149)'; })()`,
      );
      expect(await chrome.evaluate("performance.timeOrigin")).toBe(timeOrigin);
      expect(requests).toContain(viewAsset.url);
      expect(requests).toContain(styleAsset.url);
    } finally {
      server.stop(true);
    }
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

test("splits a local route component closure while keeping its loader eager", () => {
  const file = join(import.meta.dir, "src/routes/index.tsx");
  const transform = importedRouteComponent(import.meta.dir, { local: true });
  const source = `import { createFileRoute } from "@tanstack/react-router";
const label = "local-view-proof";
function View() { return <h1>{label}</h1>; }
export const Route = createFileRoute("/")({
  loader: () => "eager-loader-proof",
  component: View,
});`;
  expect(importedRouteComponent(import.meta.dir)(file, "/", source)).toBeUndefined();
  const result = transform(file, "/", source);
  expect(result).toBeDefined();
  expect(result?.contents).toContain('loader: () => "eager-loader-proof"');
  expect(result?.contents).not.toContain("function View()");
  expect(result).toMatchObject({
    virtualContents: expect.stringContaining("function View()"),
  });
  expect(result).toMatchObject({
    virtualContents: expect.stringContaining("local-view-proof"),
  });
});

test("shares eager bindings with the virtual module without repeating effects", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-route-helper-"));
  try {
    const file = join(root, "route.tsx");
    const source = `import { createFileRoute } from "@tanstack/react-router";
const shared = { count: 0 };
shared.count++;
function helper() { return shared; }
function View() { return helper(); }
export const Route = createFileRoute("/")({ loader: () => shared, component: View });`;
    const result = importedRouteComponent(import.meta.dir, { local: true })(file, "/", source);
    expect(result?.virtualContents).toBeDefined();
    await Bun.write(file, result!.contents);
    await Bun.write(result!.target, result!.virtualContents!);
    const route = await import(pathToFileURL(file).href);
    const component = await import(pathToFileURL(result!.target).href);
    const value = route.Route.options.loader();
    expect(value.count).toBe(1);
    expect(component.default()).toBe(value);
    await route.Route.options.component.preload();
    expect(value.count).toBe(1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("respects lexical bindings and retains route CSS in local splits", () => {
  const file = join(import.meta.dir, "src/routes/index.tsx");
  const source = `import { createFileRoute } from "@tanstack/react-router";
import "./route.css";
const value = "eager";
function View(value) { return value; }
export const Route = createFileRoute("/")({ loader: () => value, component: View });`;
  const result = importedRouteComponent(import.meta.dir, { local: true })(file, "/", source, [
    "/view.css",
  ]);
  expect(result?.contents).toContain('const value = "eager"');
  expect(result?.contents).toContain('import "./route.css"');
  expect(result?.contents).toContain("forgeLoadStylesheet");
  expect(result?.contents).toContain('"/view.css"');
  expect(result?.virtualContents).not.toContain('const value = "eager"');
  expect(result?.virtualContents).not.toContain(" as value }");
});

test("preserves eager import order when adding router helpers", () => {
  const file = join(import.meta.dir, "src/routes/index.tsx");
  const source = `import "./first-side-effect";
import { createFileRoute } from "@tanstack/react-router";
function View() { return null; }
export const Route = createFileRoute("/")({ component: View });`;
  const result = importedRouteComponent(import.meta.dir, { local: true })(file, "/", source);
  expect(result).toBeDefined();
  expect(result!.contents.indexOf('import "./first-side-effect"')).toBeLessThan(
    result!.contents.indexOf("lazyRouteComponent as"),
  );
});

test("keeps the original source loader for virtual route components", () => {
  const file = join(import.meta.dir, "src/routes/example.ts");
  const source = `import { createFileRoute } from "@tanstack/react-router";
const View = <Value,>(value: Value) => value;
export const Route = createFileRoute("/example")({ component: View });`;
  const result = importedRouteComponent(import.meta.dir, { local: true })(file, "/example", source);
  expect(result?.target).toEndWith(".ts");
  expect(() =>
    new Bun.Transpiler({ loader: "ts" }).transformSync(result!.virtualContents!),
  ).not.toThrow();
});

test("leaves a local component eager when its virtual path already exists", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-collision-"));
  try {
    const file = join(root, "route.tsx");
    await Bun.write(`${file}.forge-auto-route.tsx`, "export default 'existing';");
    const source = `import { createFileRoute } from "@tanstack/react-router";
function View() { return null; }
export const Route = createFileRoute("/")({ component: View });`;
    expect(
      importedRouteComponent(import.meta.dir, { local: true })(file, "/", source),
    ).toBeUndefined();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("distinguishes module globals from shadowed local bindings", () => {
  const file = join(import.meta.dir, "src/routes/index.tsx");
  const transform = importedRouteComponent(import.meta.dir, { local: true });
  const source = `import { createFileRoute } from "@tanstack/react-router";
function View(module) { return module; }
export const Route = createFileRoute("/")({ component: View });`;
  expect(transform(file, "/", source)).toBeDefined();
  for (const name of ["module", "exports", "require", "__filename", "__dirname"]) {
    expect(
      transform(
        file,
        "/",
        source.replace("View(module)", "View()").replace("return module", `return ${name}`),
      ),
    ).toBeUndefined();
  }
});

test("preserves a dependency shared between separate route targets", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-route-targets-"));
  try {
    await Bun.write(join(root, "shared.ts"), "export const shared = { count: 0 };");
    const transform = importedRouteComponent(import.meta.dir, { local: true });
    const targets = [];
    for (const name of ["first", "second"]) {
      const file = join(root, `${name}.tsx`);
      const source = `import { createFileRoute } from "@tanstack/react-router";
import { shared } from "./shared";
function View() { return shared; }
export const Route = createFileRoute("/${name}")({ loader: () => shared, component: View });`;
      const result = transform(file, `/${name}`, source);
      expect(result?.virtualContents).toBeDefined();
      await Bun.write(file, result!.contents);
      await Bun.write(result!.target, result!.virtualContents!);
      targets.push(result!.target);
    }
    const first = await import(pathToFileURL(targets[0]!).href);
    const second = await import(pathToFileURL(targets[1]!).href);
    first.default().count++;
    expect(second.default()).toBe(first.default());
    expect(second.default().count).toBe(1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("leaves ambiguous local components eager", () => {
  const file = join(import.meta.dir, "src/routes/index.tsx");
  const transform = importedRouteComponent(import.meta.dir, { local: true });
  const prefix = 'import { createFileRoute } from "@tanstack/react-router";';
  for (const body of [
    "export function View() { return null; }",
    "function View() { return null; }\nconsole.log(View);",
    "let value = 0; function View() { return ++value; }",
    "const View = createView();",
    'const View = "div";',
    "const View = () => import.meta.url;",
    "const View = () => import /* comment */ . meta.url;",
    "const View = () => null;",
  ]) {
    const route = 'export const Route = createFileRoute("/")({ component: View });';
    const source =
      body === "const View = () => null;"
        ? `${prefix}\n${route}\n${body}`
        : `${prefix}\n${body}\n${route}`;
    expect(transform(file, "/", source)).toBeUndefined();
  }
});
