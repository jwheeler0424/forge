import { expect, test } from "bun:test";
import { cp, mkdtemp, readdir, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { importedRouteComponent } from "../../src/plugins/tanstack-start-auto-route-components.ts";
import { buildTanStackStart } from "../../src/plugins/tanstack-start-build.ts";

test("keeps an imported file route view and its loader eager", async () => {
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
      expect(home).toContain(viewAsset.url);
      expect(home).not.toContain(styleAsset.url);
      expect(report).toContain(viewAsset.url);
      expect(report).toContain(styleAsset.url);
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
      expect(requests).toContain(viewAsset.url);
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
    await cp(join(import.meta.dir, "src"), join(root, "src"), {
      recursive: true,
    });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    const rootRoute = join(root, "src/routes/__root.tsx");
    await Bun.write(
      rootRoute,
      `import { useEffect } from "react";\n${(await Bun.file(rootRoute).text())
        .replace("createRootRoute,", "createRootRoute, Link,")
        .replace(
          "<body>",
          '<body><Ready /><Link to="/reports" preload={false}>Reports</Link><Link to="/effects" preload={false}>Effects</Link>',
        )}
function Ready() { useEffect(() => { document.body.dataset.ready = 'true'; }, []); return null; }`,
    );
    await Bun.write(
      join(root, "src/routes/reports.tsx"),
      `import { createFileRoute } from "@tanstack/react-router";
    import "../report-view.css";
    const label = "local-closure-proof";
const shared = { count: 0 };
shared.count++;
function identity() { return shared; }
    function View() { return <h1 className="local-report">{label}:{identity() === shared ? shared.count : "wrong"}:{Route.useLoaderData()}</h1>; }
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
      'globalThis.__forgeLocalImportEffect = (globalThis.__forgeLocalImportEffect ?? 0) + 1; export const shared = { label: "import-effect-view-proof" };',
    );
    await Bun.write(
      join(root, "src/routes/effects.tsx"),
      `import { createFileRoute } from "@tanstack/react-router";
    import { shared } from "../report-view";
    import "../effect-view.css";
      function View() { const data = Route.useLoaderData(); return <h1 className="effect-report">lazy-import-closure-proof:{shared.label}:{data.effect}:{data.shared === shared ? "same" : "different"}</h1>; }
    export const Route = createFileRoute("/effects")({ loader: () => ({ effect: globalThis.__forgeLocalImportEffect, shared }), component: View });`,
    );
    await Bun.write(
      join(root, "src/report-view.css"),
      ".local-report { color: rgb(17, 83, 149); }",
    );
    await Bun.write(
      join(root, "src/effect-view.css"),
      ".effect-report { color: rgb(17, 83, 149); }",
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
      const effects = await (await fetch(`${origin}/effects`)).text();
      expect(report).toContain(
        'class="local-report">local-closure-proof<!-- -->:<!-- -->1<!-- -->:<!-- -->1',
      );
      expect(fallback).toContain("unsupported-eager-proof:");
      expect(effects).toContain('class="effect-report">lazy-import-closure-proof:');
      expect(effects).toContain("import-effect-view-proof");
      expect(effects).toContain("<!-- -->1<!-- -->:<!-- -->same</h1>");
      const fallbackAsset = assets.find(({ text }) => text.includes("unsupported-eager-proof"))!;
      expect(fallbackAsset).toBeDefined();
      expect(home).toContain(fallbackAsset.url);
      const viewAsset = assets.find(({ text }) => text.includes("local-closure-proof"))!;
      const styleAsset = assets.find(({ text }) => text.includes(".local-report"))!;
      const effectAsset = assets.find(({ text }) => text.includes("lazy-import-closure-proof"))!;
      const effectStyleAsset = assets.find(({ text }) => text.includes(".effect-report"))!;
      expect(viewAsset).toBeDefined();
      expect(styleAsset).toBeDefined();
      expect(effectAsset).toBeDefined();
      expect(effectStyleAsset).toBeDefined();
      for (const asset of [effectAsset, effectStyleAsset]) {
        expect(home).not.toContain(asset.url);
        expect(effects).toContain(asset.url);
      }
      for (const asset of [viewAsset, styleAsset]) {
        expect(home).not.toContain(asset.url);
        expect(report).toContain(asset.url);
      }
      requests.length = 0;
      await using chrome = new Bun.WebView({
        backend: { type: "chrome", url: false },
      });
      await chrome.navigate(origin);
      const waitFor = (condition: string) =>
        chrome.evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 5000;
        function check() { if (${condition}) return resolve(true); if (performance.now() > deadline) return reject(new Error('Browser condition did not settle')); requestAnimationFrame(check); }
        check();
      })`);
      await waitFor("document.body.dataset.ready === 'true'");
      expect(await chrome.evaluate("globalThis.__forgeLocalImportEffect")).toBe(1);
      expect(requests).not.toContain(viewAsset.url);
      expect(requests).not.toContain(styleAsset.url);
      expect(requests).not.toContain(effectAsset.url);
      expect(requests).not.toContain(effectStyleAsset.url);
      const timeOrigin = await chrome.evaluate("performance.timeOrigin");
      await chrome.click('a[href="/reports"]');
      await waitFor(
        `(() => { const heading = document.querySelector('.local-report'); return heading?.textContent === 'local-closure-proof:1:1' && getComputedStyle(heading).color === 'rgb(17, 83, 149)'; })()`,
      );
      expect(await chrome.evaluate("performance.timeOrigin")).toBe(timeOrigin);
      expect(requests).toContain(viewAsset.url);
      expect(requests).toContain(styleAsset.url);
      await chrome.click('a[href="/effects"]');
      await waitFor(
        `(() => { const heading = document.querySelector('.effect-report'); return heading?.textContent === 'lazy-import-closure-proof:import-effect-view-proof:1:same' && getComputedStyle(heading).color === 'rgb(17, 83, 149)'; })()`,
      );
      expect(await chrome.evaluate("performance.timeOrigin")).toBe(timeOrigin);
      expect(await chrome.evaluate("globalThis.__forgeLocalImportEffect")).toBe(1);
      expect(requests).toContain(effectAsset.url);
      expect(requests).toContain(effectStyleAsset.url);
    } finally {
      server.stop(true);
    }
  } finally {
    delete (globalThis as Record<string, unknown>).__forgeLocalImportEffect;
    await rm(root, { recursive: true, force: true });
  }
}, 30000);

test("keeps imported component module effects eager before preload", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-effects-"));
  try {
    const file = join(root, "route.tsx");
    await Bun.write(
      join(root, "view.ts"),
      "globalThis.__forgeAutoRouteEffect = (globalThis.__forgeAutoRouteEffect ?? 0) + 1; export default function View() { return null; }",
    );
    const source = `import { createFileRoute } from "@tanstack/react-router";
import View from "./view";
export const Route = createFileRoute("/")({ loader: () => globalThis.__forgeAutoRouteEffect, component: View });`;
    const result = importedRouteComponent(import.meta.dir)(file, "/", source);
    await Bun.write(file, result?.contents ?? source);
    const route = await import(pathToFileURL(file).href);
    expect(route.Route.options.loader()).toBe(1);
  } finally {
    delete (globalThis as Record<string, unknown>).__forgeAutoRouteEffect;
    await rm(root, { recursive: true, force: true });
  }
});

test("splits direct imported boundaries without delaying their module effects", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-imported-boundaries-"));
  try {
    const file = join(root, "route.tsx");
    await Bun.write(
      join(root, "view.ts"),
      'globalThis.__forgeImportedEffect = (globalThis.__forgeImportedEffect ?? 0) + 1; export default function View() { return "view"; } export function ErrorView() { return "error"; }',
    );
    const source = `import { createFileRoute } from "@tanstack/react-router";
import View, { ErrorView as Boundary } from "./view";
export const Route = createFileRoute("/")({ loader: () => [globalThis.__forgeImportedEffect, View], component: View, errorComponent: Boundary });`;
    const result = importedRouteComponent(import.meta.dir, { local: true })(file, "/", source);
    expect(result?.virtualContents).toBeDefined();
    await Bun.write(file, result!.contents);
    await Bun.write(result!.target, result!.virtualContents!);
    const route = await import(pathToFileURL(file).href);
    const entry = await import(pathToFileURL(result!.target).href);
    const [effect, view] = route.Route.options.loader();
    expect(effect).toBe(1);
    expect(entry.component).toBe(view);
    expect(entry.errorComponent()).toBe("error");
    await route.Route.options.component.preload();
    await route.Route.options.errorComponent.preload();
    expect((globalThis as Record<string, unknown>).__forgeImportedEffect).toBe(1);
  } finally {
    delete (globalThis as Record<string, unknown>).__forgeImportedEffect;
    await rm(root, { recursive: true, force: true });
  }
});

test("defers lexically pure imported component modules", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-pure-import-"));
  try {
    const file = join(root, "route.tsx");
    await Bun.write(join(root, "view.ts"), 'export default function View() { return "view"; }');
    const source = `import { createFileRoute } from "@tanstack/react-router";
import View from "./view";
export const Route = createFileRoute("/")({ component: View });`;
    const result = importedRouteComponent(import.meta.dir, { local: true })(file, "/", source);
    expect(result?.contents).not.toContain('import View from "./view"');
    expect(result?.virtualContents).toContain('import View from "./view"');
    await Bun.write(file, result!.contents);
    await Bun.write(result!.target, result!.virtualContents!);
    const route = await import(pathToFileURL(file).href);
    const entry = await import(pathToFileURL(result!.target).href);
    await route.Route.options.component.preload();
    expect(entry.component()).toBe("view");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("keeps unresolved imported exports eager", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-missing-export-"));
  try {
    const file = join(root, "route.tsx");
    await Bun.write(join(root, "view.ts"), 'export function Other() { return "other"; }');
    const source = `import { createFileRoute } from "@tanstack/react-router";
import { Missing as View } from "./view";
export const Route = createFileRoute("/")({ component: View });`;
    const result = importedRouteComponent(import.meta.dir, { local: true })(file, "/", source);
    expect(result?.contents).toContain('import { Missing as View } from "./view"');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("keeps imported modules with initialization or dependencies eager", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-impure-import-"));
  try {
    const file = join(root, "route.tsx");
    const source = `import { createFileRoute } from "@tanstack/react-router";
import View from "./view";
export const Route = createFileRoute("/")({ component: View });`;
    for (const contents of [
      "globalThis.effect = true; export default function View() {}",
      'import "./effect"; export default function View() {}',
      '"use client"; export default function View() {}',
      "export const value = 1; export default function View() {}",
    ]) {
      await Bun.write(join(root, "view.ts"), contents);
      const result = importedRouteComponent(import.meta.dir, { local: true })(file, "/", source);
      expect(result?.contents).toContain('import View from "./view"');
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("supports an explicit loader and component split group", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-loader-group-"));
  try {
    const file = join(root, "route.tsx");
    const source = `import { createFileRoute } from "@tanstack/react-router";
function load() { return "loader-group-proof"; }
function View() { return "view-group-proof"; }
function ErrorView() { return "eager-boundary-proof"; }
export const Route = createFileRoute("/")({
  codeSplitGroupings: [["loader", "component"], ["errorComponent"]],
  loader: load, component: View, errorComponent: ErrorView,
});`;
    const result = importedRouteComponent(import.meta.dir, { local: true })(file, "/", source);
    expect(result?.virtualContents).toContain("function load()");
    expect(result?.virtualContents).toContain("function View()");
    expect(result?.contents).toContain("function ErrorView()");
    await Bun.write(file, result!.contents);
    await Bun.write(result!.target, result!.virtualContents!);
    const route = await import(pathToFileURL(file).href);
    expect(await route.Route.options.loader()).toBe("loader-group-proof");
    await route.Route.options.component.preload();
    expect(route.Route.options.errorComponent()).toBe("eager-boundary-proof");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("keeps an explicit group eager when a present member cannot be split", () => {
  const file = join(import.meta.dir, "src/routes/index.tsx");
  const transform = importedRouteComponent(import.meta.dir, { local: true });
  for (const loader of ["() => 'inline'", "missingLoader"]) {
    const source = `import { createFileRoute } from "@tanstack/react-router";
function View() { return null; }
export const Route = createFileRoute("/")({ codeSplitGroupings: [["loader", "component"]], loader: ${loader}, component: View });`;
    expect(transform(file, "/", source)).toBeUndefined();
  }
});

test("builds an explicit loader and component group with route CSS", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-group-build-"));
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
    await Bun.write(join(root, "src/group.css"), ".group-report { color: rgb(17, 83, 149); }");
    await Bun.write(
      join(root, "src/routes/reports.tsx"),
      `import { createFileRoute } from "@tanstack/react-router";
import "../group.css";
function load() { globalThis.__forgeGroupLoaderCalled = (globalThis.__forgeGroupLoaderCalled ?? 0) + 1; return "group-loader-proof"; }
function View() { return <h1 className="group-report">group-view-proof:{Route.useLoaderData()}</h1>; }
export const Route = createFileRoute("/reports")({ codeSplitGroupings: [["loader", "component"]], loader: load, component: View });`,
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
    const entry = assets.find(({ text }) => text.includes("group-loader-proof"))!;
    const style = assets.find(({ text }) => text.includes(".group-report"))!;
    expect(entry).toBeDefined();
    expect(entry.text).toContain("group-view-proof");
    expect(style).toBeDefined();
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
      expect(report).toContain("group-view-proof:");
      expect(report).toContain("group-loader-proof");
      expect(home).not.toContain(entry.url);
      expect(home).not.toContain(style.url);
      expect(report).toContain(`rel="modulepreload" href="${entry.url}"`);
      expect(report).toContain(`rel="stylesheet" href="${style.url}"`);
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
      expect(requests).not.toContain(entry.url);
      expect(requests).not.toContain(style.url);
      expect(await chrome.evaluate("globalThis.__forgeGroupLoaderCalled ?? 0")).toBe(0);
      const timeOrigin = await chrome.evaluate("performance.timeOrigin");
      await chrome.click('a[href="/reports"]');
      await waitFor(
        `(() => { const element = document.querySelector('.group-report'); return element?.textContent === 'group-view-proof:group-loader-proof' && getComputedStyle(element).color === 'rgb(17, 83, 149)'; })()`,
      );
      expect(await chrome.evaluate("performance.timeOrigin")).toBe(timeOrigin);
      expect(await chrome.evaluate("globalThis.__forgeGroupLoaderCalled")).toBe(1);
      expect(requests).toContain(entry.url);
      expect(requests).toContain(style.url);
    } finally {
      server.stop(true);
    }
  } finally {
    delete (globalThis as Record<string, unknown>).__forgeGroupLoaderCalled;
    await rm(root, { recursive: true, force: true });
  }
}, 60000);

test("renders a deferred imported component in SSR and Chrome without a Start build", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-pure-runtime-"));
  try {
    const file = join(root, "route.ts");
    await Bun.write(
      join(root, "view.ts"),
      'export default function View() { return "lazy-import-runtime-proof"; }',
    );
    const source = `import { createFileRoute } from "@tanstack/react-router";
import View from "./view";
  function load() { globalThis.__forgeLazyLoaderCalled = (globalThis.__forgeLazyLoaderCalled ?? 0) + 1; return "loader-runtime-proof"; }
  export const Route = createFileRoute("/reports")({ codeSplitGroupings: [["loader", "component"]], loader: load, component: View });`;
    const result = importedRouteComponent(import.meta.dir, { local: true })(
      file,
      "/reports",
      source,
    );
    expect(result?.virtualContents).toBeDefined();
    await Bun.write(file, result!.contents);
    await Bun.write(result!.target, result!.virtualContents!);
    const route = await import(pathToFileURL(file).href);
    expect(await route.Route.options.loader()).toBe("loader-runtime-proof");
    await route.Route.options.component.preload();
    const require = createRequire(join(import.meta.dir, "package.json"));
    const { createElement }: { createElement(component: unknown): unknown } = require("react");
    const {
      renderToString,
    }: { renderToString(element: unknown): string } = require("react-dom/server");
    expect(renderToString(createElement(route.Route.options.component))).toContain(
      "lazy-import-runtime-proof",
    );
    await Bun.write(join(root, "view.css"), ".report { color: rgb(17, 83, 149); }");
    await Bun.write(
      join(root, "entry.ts"),
      `import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { createRootRoute, createRouter, Link, Outlet, RouterProvider } from "@tanstack/react-router";
import { Route } from "./route";
import "./view.css";
const rootRoute = createRootRoute({ component: () => createElement("main", { className: "report" }, createElement(Link, { to: "/reports", preload: false }, "Reports"), createElement(Outlet)) });
Route.update({ id: "/reports", path: "/reports", getParentRoute: () => rootRoute });
const router = createRouter({ routeTree: rootRoute.addChildren([Route]), defaultPreload: false });
createRoot(document.getElementById("root")).render(createElement(RouterProvider, { router }));`,
    );
    const outdir = join(root, "output");
    const built = await Bun.build({
      entrypoints: [join(root, "entry.ts")],
      outdir,
      target: "browser",
      splitting: true,
    });
    expect(built.success).toBe(true);
    const outputs = built.outputs;
    const script = outputs.find((output) => basename(output.path) === "entry.js")!;
    const style = outputs.find((output) => output.path.endsWith(".css"))!;
    const viewOutput = (
      await Promise.all(outputs.map(async (output) => ({ output, text: await output.text() })))
    ).find(({ text }) => text.includes("lazy-import-runtime-proof"))?.output;
    expect(script).toBeDefined();
    expect(style).toBeDefined();
    expect(viewOutput).toBeDefined();
    expect(viewOutput!.path).not.toBe(script.path);
    const requests: string[] = [];
    const server = Bun.serve({
      port: 0,
      fetch(request) {
        const path = new URL(request.url).pathname;
        requests.push(path);
        const asset = outputs.find((output) => `/${basename(output.path)}` === path);
        return asset
          ? new Response(asset)
          : new Response(
              `<link rel="stylesheet" href="/${basename(style.path)}"><div id="root"></div><script type="module" src="/${basename(script.path)}"></script>`,
              { headers: { "content-type": "text/html" } },
            );
      },
    });
    try {
      await using chrome = new Bun.WebView({ backend: { type: "chrome", url: false } });
      await chrome.navigate(`http://localhost:${server.port}`);
      await chrome.evaluate(
        `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.querySelector('a[href="/reports"]')) return resolve(true); if (performance.now() > deadline) return reject(new Error('Link did not render')); requestAnimationFrame(check); } check(); })`,
      );
      expect(requests).not.toContain(`/${basename(viewOutput!.path)}`);
      expect(await chrome.evaluate("globalThis.__forgeLazyLoaderCalled ?? 0")).toBe(0);
      const timeOrigin = await chrome.evaluate("performance.timeOrigin");
      await chrome.click('a[href="/reports"]');
      const state = await chrome.evaluate(
        `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { const main = document.querySelector('.report'); if (main?.textContent.includes('lazy-import-runtime-proof')) return resolve({ text: main.textContent, color: getComputedStyle(main).color }); if (performance.now() > deadline) return reject(new Error('Route did not render')); requestAnimationFrame(check); } check(); })`,
      );
      expect(state).toEqual({
        text: "Reportslazy-import-runtime-proof",
        color: "rgb(17, 83, 149)",
      });
      expect(await chrome.evaluate("performance.timeOrigin")).toBe(timeOrigin);
      expect(await chrome.evaluate("globalThis.__forgeLazyLoaderCalled")).toBe(1);
      expect(requests).toContain(`/${basename(viewOutput!.path)}`);
    } finally {
      server.stop(true);
    }
  } finally {
    delete (globalThis as Record<string, unknown>).__forgeLazyLoaderCalled;
    await rm(root, { recursive: true, force: true });
  }
}, 30000);

test("renders eager imported effects and CSS in SSR and Chrome without a Start build", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-runtime-"));
  try {
    await Bun.write(
      join(root, "effect.ts"),
      "globalThis.__forgeAutoRuntimeEffect = (globalThis.__forgeAutoRuntimeEffect ?? 0) + 1;",
    );
    await Bun.write(join(root, "view.css"), ".eager-view { color: rgb(17, 83, 149); }");
    await Bun.write(
      join(root, "view.ts"),
      `import { createElement } from "react";
import "./effect";
import "./view.css";
export default function View() { return createElement("h1", { className: "eager-view" }, "eager-view-proof"); }`,
    );
    const file = join(root, "route.ts");
    const source = `import { createFileRoute } from "@tanstack/react-router";
import View from "./view";
export const Route = createFileRoute("/")({ component: View });`;
    const transformed = importedRouteComponent(import.meta.dir, { local: true })(file, "/", source);
    expect(transformed?.virtualContents).toBeDefined();
    await Bun.write(file, transformed!.contents);
    await Bun.write(transformed!.target, transformed!.virtualContents!);
    const route = await import(pathToFileURL(file).href);
    const require = createRequire(join(import.meta.dir, "package.json"));
    const { createElement }: { createElement(component: unknown): unknown } = require("react");
    const {
      renderToString,
    }: { renderToString(element: unknown): string } = require("react-dom/server");
    expect((globalThis as Record<string, unknown>).__forgeAutoRuntimeEffect).toBe(1);
    await route.Route.options.component.preload();
    expect(renderToString(createElement(route.Route.options.component))).toContain(
      '<h1 class="eager-view">eager-view-proof</h1>',
    );

    const entry = join(root, "entry.ts");
    await Bun.write(
      entry,
      `import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { Route } from "./route";
document.body.dataset.effectBeforeRender = String(globalThis.__forgeAutoRuntimeEffect);
createRoot(document.getElementById("root")).render(createElement(Route.options.component));`,
    );
    const built = await Bun.build({
      entrypoints: [entry],
      target: "browser",
    });
    expect(built.success).toBe(true);
    const script = built.outputs.find((output) => output.path.endsWith(".js"))!;
    const style = built.outputs.find((output) => output.path.endsWith(".css"))!;
    expect(script).toBeDefined();
    expect(style).toBeDefined();
    const server = Bun.serve({
      port: 0,
      fetch(request) {
        const path = new URL(request.url).pathname;
        if (path === `/${basename(script.path)}`) return new Response(script);
        if (path === `/${basename(style.path)}`) return new Response(style);
        return new Response(
          `<link rel="stylesheet" href="/${basename(style.path)}"><div id="root"></div><script type="module" src="/${basename(script.path)}"></script>`,
          { headers: { "content-type": "text/html" } },
        );
      },
    });
    try {
      await using chrome = new Bun.WebView({
        backend: { type: "chrome", url: false },
      });
      await chrome.navigate(`http://localhost:${server.port}`);
      const state = await chrome.evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 5000;
        function check() {
          const heading = document.querySelector('.eager-view');
          if (heading && getComputedStyle(heading).color === 'rgb(17, 83, 149)') {
            return resolve({ text: heading.textContent, effect: document.body.dataset.effectBeforeRender });
          }
          if (performance.now() > deadline) return reject(new Error('Browser condition did not settle'));
          requestAnimationFrame(check);
        }
        check();
      })`);
      expect(state).toEqual({ text: "eager-view-proof", effect: "1" });
    } finally {
      server.stop(true);
    }
  } finally {
    delete (globalThis as Record<string, unknown>).__forgeAutoRuntimeEffect;
    await rm(root, { recursive: true, force: true });
  }
}, 30000);

test("keeps imported components eager regardless of import shape", () => {
  const file = join(import.meta.dir, "src/routes/index.tsx");
  const transform = importedRouteComponent(import.meta.dir);
  const route = 'import { createFileRoute as fileRoute } from "@tanstack/react-router";';
  const imported = 'import View from "../router";';
  const source = `${route}\n${imported}\nexport const Route = fileRoute("/")({ component: View });`;
  expect(transform(file, "/", source)).toBeUndefined();
  expect(
    transform(file, "/", source.replace("component: View", '"component": View')),
  ).toBeUndefined();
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

test("groups local route boundary components into one virtual entry", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-boundaries-"));
  try {
    const file = join(root, "route.tsx");
    const source = `import { createFileRoute } from "@tanstack/react-router";
const shared = { count: 0 };
shared.count++;
function View() { return shared; }
function ErrorView() { return shared; }
function PendingView() { return shared; }
function NotFoundView() { return shared; }
export const Route = createFileRoute("/")({
  loader: () => shared,
  component: View,
  errorComponent: ErrorView,
  pendingComponent: PendingView,
  notFoundComponent: NotFoundView,
});`;
    const result = importedRouteComponent(import.meta.dir, { local: true })(file, "/", source);
    expect(result?.virtualContents).toBeDefined();
    for (const name of ["View", "ErrorView", "PendingView", "NotFoundView"]) {
      expect(result!.contents).not.toContain(`function ${name}()`);
      expect(result!.virtualContents).toContain(`function ${name}()`);
    }
    await Bun.write(file, result!.contents);
    await Bun.write(result!.target, result!.virtualContents!);
    const route = await import(pathToFileURL(file).href);
    const entry = await import(pathToFileURL(result!.target).href);
    const shared = route.Route.options.loader();
    for (const property of [
      "component",
      "errorComponent",
      "pendingComponent",
      "notFoundComponent",
    ]) {
      await route.Route.options[property].preload();
      expect(entry[property]()).toBe(shared);
    }
    expect(shared.count).toBe(1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("keeps ambiguous grouped boundary components eager", () => {
  const file = join(import.meta.dir, "src/routes/index.tsx");
  const transform = importedRouteComponent(import.meta.dir, { local: true });
  const source = `import { createFileRoute } from "@tanstack/react-router";
function View() { return null; }
function ErrorView() { return null; }
export const Route = createFileRoute("/")({ component: View, errorComponent: ErrorView });`;
  expect(
    transform(file, "/", source.replace("component: View,", "component: View, component: View,")),
  ).toBeUndefined();
  expect(transform(file, "/", `${source}\nconsole.log(ErrorView);`)).toBeUndefined();
});

test("propagates a missing grouped boundary entry", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-boundaries-failure-"));
  try {
    const file = join(root, "route.tsx");
    const source = `import { createFileRoute } from "@tanstack/react-router";
function ErrorView() { return null; }
export const Route = createFileRoute("/")({ errorComponent: ErrorView });`;
    const result = importedRouteComponent(import.meta.dir, { local: true })(file, "/", source);
    expect(result?.virtualContents).toBeDefined();
    await Bun.write(file, result!.contents);
    const route = await import(pathToFileURL(file).href);
    await route.Route.options.errorComponent.preload();
    expect(() => route.Route.options.errorComponent({})).toThrow();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("propagates a grouped boundary stylesheet failure", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-boundaries-style-failure-"));
  try {
    const file = join(root, "route.tsx");
    const source = `import { createFileRoute } from "@tanstack/react-router";
function ErrorView() { return null; }
export const Route = createFileRoute("/")({ errorComponent: ErrorView });`;
    const result = importedRouteComponent(import.meta.dir, { local: true })(file, "/", source, [
      "/missing.css",
    ]);
    expect(result?.virtualContents).toBeDefined();
    await Bun.write(
      file,
      result!.contents.replace('"forge-start:auto-route-styles"', '"./styles.ts"'),
    );
    await Bun.write(result!.target, result!.virtualContents!);
    await Bun.write(
      join(root, "styles.ts"),
      "export function forgeLoadStylesheet(href) { return Promise.reject(new Error(`stylesheet failed: ${href}`)); }",
    );
    const route = await import(pathToFileURL(file).href);
    await route.Route.options.errorComponent.preload();
    expect(() => route.Route.options.errorComponent({})).toThrow("stylesheet failed: /missing.css");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("builds and renders grouped route boundaries with route CSS", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-boundaries-build-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    const rootRoute = join(root, "src/routes/__root.tsx");
    await Bun.write(
      rootRoute,
      `import { useEffect } from "react";\n${(await Bun.file(rootRoute).text())
        .replace("createRootRoute,", "createRootRoute, Link,")
        .replace(
          "<body>",
          '<body><Ready /><Link to="/cases/$case" params={{case: "error"}} preload={false}>Error</Link><Link to="/cases/$case" params={{case: "missing"}} preload={false}>Missing</Link><Link to="/cases/$case" params={{case: "pending"}} preload={false}>Pending</Link>',
        )}
function Ready() { useEffect(() => { document.body.dataset.ready = 'true'; }, []); return null; }`,
    );
    await Bun.write(join(root, "src/boundaries.css"), ".boundary { color: rgb(17, 83, 149); }");
    await Bun.write(
      join(root, "src/routes/cases.$case.tsx"),
      `import { createFileRoute, notFound } from "@tanstack/react-router";
import "../boundaries.css";
const shared = { count: 0 };
shared.count++;
function View() { return <h1 className="boundary">boundary-main:{shared.count}</h1>; }
function ErrorView({ error }) { return <h1 className="boundary">boundary-error:{shared.count}:{error.message}</h1>; }
function PendingView() { return <h1 className="boundary">boundary-pending:{shared.count}</h1>; }
function NotFoundView() { return <h1 className="boundary">boundary-missing:{shared.count}</h1>; }
export const Route = createFileRoute("/cases/$case")({
  loader: async ({ params }) => {
    if (params.case === "error") throw new Error("boundary-loader-error");
    if (params.case === "missing") throw notFound();
    if (params.case === "pending") await new Promise((resolve) => { globalThis.__releaseBoundaryPending = resolve; });
    return shared.count;
  },
  pendingMs: 20,
  pendingMinMs: 20,
  component: View,
  errorComponent: ErrorView,
  pendingComponent: PendingView,
  notFoundComponent: NotFoundView,
});`,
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
    const entry = assets.find(
      ({ text }) => text.includes("boundary-main") && text.includes("boundary-error"),
    )!;
    const style = assets.find(({ text }) => text.includes(".boundary"))!;
    expect(entry).toBeDefined();
    expect(entry.text).toContain("boundary-pending");
    expect(entry.text).toContain("boundary-missing");
    expect(style).toBeDefined();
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
      const error = await (await fetch(`${origin}/cases/error`)).text();
      const missing = await (await fetch(`${origin}/cases/missing`)).text();
      expect(home).not.toContain(entry.url);
      expect(home).not.toContain(style.url);
      for (const html of [error, missing]) {
        expect(html).toContain(`rel="modulepreload" href="${entry.url}"`);
        expect(html).toContain(`rel="stylesheet" href="${style.url}"`);
      }
      expect(error).toContain("boundary-error:");
      expect(missing).toContain("boundary-missing:");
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
      expect(requests).not.toContain(entry.url);
      expect(requests).not.toContain(style.url);
      const timeOrigin = await chrome.evaluate("performance.timeOrigin");
      await chrome.click('a[href="/cases/pending"]');
      await waitFor(
        `(() => { const element = document.querySelector('.boundary'); return element?.textContent === 'boundary-pending:1' && getComputedStyle(element).color === 'rgb(17, 83, 149)' && typeof globalThis.__releaseBoundaryPending === 'function'; })()`,
      );
      expect(requests).toContain(entry.url);
      expect(requests).toContain(style.url);
      await chrome.evaluate("globalThis.__releaseBoundaryPending()");
      await waitFor(
        `(() => { const element = document.querySelector('.boundary'); return element?.textContent === 'boundary-main:1' && getComputedStyle(element).color === 'rgb(17, 83, 149)'; })()`,
      );
      for (const [path, text] of [
        ["error", "boundary-error:1:boundary-loader-error"],
        ["missing", "boundary-missing:1"],
      ]) {
        await chrome.click(`a[href="/cases/${path}"]`);
        await waitFor(
          `(() => { const element = document.querySelector('.boundary'); return element?.textContent === ${JSON.stringify(text)} && getComputedStyle(element).color === 'rgb(17, 83, 149)'; })()`,
        );
      }
      expect(await chrome.evaluate("performance.timeOrigin")).toBe(timeOrigin);
      expect(requests).toContain(entry.url);
      expect(requests).toContain(style.url);
    } finally {
      server.stop(true);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 60000);

test("shares imported dependencies with local route closures through the eager module", () => {
  const file = join(import.meta.dir, "src/routes/index.tsx");
  const transform = importedRouteComponent(import.meta.dir, { local: true });
  for (const [declaration, expression] of [
    ['import value from "../effect";', "value"],
    ['import { value } from "../effect";', "value"],
    ['import * as effect from "../effect";', "effect.value"],
  ] as const) {
    const source = `import { createFileRoute } from "@tanstack/react-router";
${declaration}
function helper() { return ${expression}; }
function View() { return helper(); }
export const Route = createFileRoute("/")({ loader: () => "eager", component: View });`;
    const result = transform(file, "/", source, ["/view.css"]);
    expect(result).toBeDefined();
    expect(result!.contents).toContain(declaration);
    expect(result!.contents).toMatch(/export \{ .* as _forgeShared_/);
    expect(result!.virtualContents).toContain('from "./index.tsx"');
    expect(result!.virtualContents).not.toContain(declaration);
  }
  for (const declaration of [
    'import type { Value } from "../effect";',
    'import { type Value } from "../effect";',
  ]) {
    const source = `import { createFileRoute } from "@tanstack/react-router";
${declaration}
function View(value: Value) { return value; }
export const Route = createFileRoute("/")({ component: View });`;
    expect(transform(file, "/", source)).toBeUndefined();
  }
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

test("preserves an eager dependency shared between separate routes", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-route-targets-"));
  try {
    await Bun.write(
      join(root, "shared.ts"),
      "export let shared = { count: 0 }; export function replace() { shared = { count: 7 }; }",
    );
    const transform = importedRouteComponent(import.meta.dir, { local: true });
    const routes = [];
    for (const name of ["first", "second"]) {
      const file = join(root, `${name}.tsx`);
      const source = `import { createFileRoute } from "@tanstack/react-router";
import { shared } from "./shared";
function View() { return shared; }
export const Route = createFileRoute("/${name}")({ loader: () => shared, component: View });`;
      const result = transform(file, `/${name}`, source);
      expect(result).toBeDefined();
      await Bun.write(file, result!.contents);
      await Bun.write(result!.target, result!.virtualContents!);
      routes.push({ file, target: result!.target });
    }
    const first = await import(pathToFileURL(routes[0]!.file).href);
    const second = await import(pathToFileURL(routes[1]!.file).href);
    const firstView = await import(pathToFileURL(routes[0]!.target).href);
    const secondView = await import(pathToFileURL(routes[1]!.target).href);
    firstView.default().count++;
    expect(secondView.default()).toBe(first.Route.options.loader());
    expect(secondView.default()).toBe(second.Route.options.loader());
    expect(secondView.default().count).toBe(1);
    const sharedModule = await import(pathToFileURL(join(root, "shared.ts")).href);
    sharedModule.replace();
    expect(firstView.default()).toBe(sharedModule.shared);
    expect(secondView.default()).toBe(sharedModule.shared);
    expect(second.Route.options.loader().count).toBe(7);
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
