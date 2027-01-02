import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { cp, mkdtemp, readdir, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import {
  importedRouteComponent,
  orderedAutoRouteStyles,
} from "../../../src/plugins/tanstack-start-auto-route-components.ts";
import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build.ts";
import {
  browserStylesheetLoader,
  createTanStackFlightModules,
} from "../../../src/plugins/tanstack-flight-modules.ts";
import { startRouteCssClient } from "../../../src/plugins/tanstack-start-route-css-client.ts";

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
      `import { useEffect } from "react";
import { sameComponent } from "../identity";\n${(await Bun.file(rootRoute).text())
        .replace("createRootRoute,", "createRootRoute, Link,")
        .replace(
          "<body>",
          '<body><Ready /><span id="identity">{String(sameComponent())}</span><Link to="/reports" preload={false}>Reports</Link>',
        )}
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
  loader: async () => { await Route.options.component.preload(); return { title: globalThis.__forgeReportPreloaded }; },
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
}
Report.preload = async () => { globalThis.__forgeReportPreloaded = "eager-report-loader-proof"; };`,
    );
    await Bun.write(
      join(root, "src/identity.ts"),
      'import { Route } from "./routes/reports"; import { Report } from "./report-view"; export const sameComponent = () => Route.options.component === Report;',
    );
    await Bun.write(join(root, "src/report-view.css"), ".auto-report { color: rgb(17, 83, 149); }");
    const plugin = pathToFileURL(
      resolve(import.meta.dir, "../../../src/plugins/tanstack-start.ts"),
    ).href;
    await Bun.write(
      join(root, "forge.config.ts"),
      `import { tanstackStartPlugin } from ${JSON.stringify(plugin)};
export default { plugins: [tanstackStartPlugin], tanstackStart: { autoSplitRouteComponents: true } };`,
    );
    const build = Bun.spawnSync(
      [process.execPath, "--no-env-file", resolve(import.meta.dir, "../../../bin/forge.ts"), "build"],
      { cwd: root },
    );
    if (build.exitCode !== 0) throw new Error(build.stderr.toString());
    const assetDir = join(root, "dist/public/_forge/start");
    const assets = await Promise.all(
      (await readdir(assetDir)).sort()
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
      expect(home).toContain('<span id="identity">true</span>');
      expect(report).toContain('<span id="identity">true</span>');
      const viewAsset = assets.find(({ text }) => text.includes("auto-report-view-proof"))!;
      const loaderAsset = assets.find(({ text }) => text.includes("eager-report-loader-proof"))!;
      const styleAsset = assets.find(({ text }) => text.includes(".auto-report"))!;
      expect(home).toContain(loaderAsset.url);
      expect(home).toContain(viewAsset.url);
      expect(home).toContain(styleAsset.url);
      expect(report).toContain(viewAsset.url);
      expect(report).toContain(styleAsset.url);
      expect(report).toContain(`rel="modulepreload" href="${viewAsset.url}"`);
      expect(report).toContain(`rel="stylesheet" href="${styleAsset.url}"`);

      requests.length = 0;
      await using chrome = new Bun.WebView({
        backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false },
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
      expect(requests).toContain(styleAsset.url);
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
    delete (globalThis as Record<string, unknown>).__forgeReportPreloaded;
    await rm(root, { recursive: true, force: true });
  }
}, 30000);

test("splits a private literal array and component declaration through SSR and Chrome", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-literal-array-"));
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
    const file = join(root, "src/routes/reports.tsx");
    const source = `import { createFileRoute } from "@tanstack/react-router";
import "../literal-array.css";
const events = ["first"];
events.push("second");
function getLabels() { return labels; }
const labels = ["private-array-lazy-proof", 7, true, null], View = () =>
  <h1 className="literal-array">{labels[0]}:{String(labels === getLabels())}:{Route.useLoaderData()}</h1>;
export const Route = createFileRoute("/reports")({ loader: () => events.join(","), component: View });`;
    await Bun.write(file, source);
    await Bun.write(
      join(root, "src/literal-array.css"),
      ".literal-array { color: rgb(17, 83, 149); }",
    );
    const transformed = importedRouteComponent(root, { local: true })(file, "/reports", source);
    expect(transformed).toBeDefined();
    expect(transformed!.contents).not.toContain('const labels = ["private-array-lazy-proof"');
    expect(transformed!.contents).toContain('events.push("second")');
    expect(transformed!.virtualContents).toContain('const labels = ["private-array-lazy-proof"');

    const { serverEntry } = await buildTanStackStart({
      root,
      outdir: "dist",
      autoSplitRouteComponents: true,
    });
    const assetDir = join(root, "dist/public/_forge/start");
    const assets = await Promise.all(
      (await readdir(assetDir)).sort()
        .filter((name) => /\.(?:js|css)$/.test(name))
        .map(async (name) => ({
          url: `/_forge/start/${name}`,
          text: await Bun.file(join(assetDir, name)).text(),
        })),
    );
    const viewAsset = assets.find(({ text }) => text.includes("private-array-lazy-proof"))!;
    const styleAsset = assets.find(({ text }) => text.includes(".literal-array"))!;
    expect(viewAsset).toBeDefined();
    expect(styleAsset).toBeDefined();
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
      expect(report).toContain('class="literal-array">private-array-lazy-proof');
      expect(report).toContain("first,second");
      expect(home).not.toContain(viewAsset.url);
      expect(home).not.toContain(styleAsset.url);
      expect(report).toContain(`rel="modulepreload" href="${viewAsset.url}"`);
      expect(report).toContain(`rel="stylesheet" href="${styleAsset.url}"`);
      requests.length = 0;
      await using chrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
      await chrome.navigate(origin);
      const waitFor = (condition: string) =>
        chrome.evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 5000;
        function check() { if (${condition}) return resolve(true); if (performance.now() > deadline) return reject(new Error('Browser condition did not settle: ' + document.body.innerHTML)); requestAnimationFrame(check); }
        check();
      })`);
      await waitFor("document.body.dataset.ready === 'true'");
      expect(requests).not.toContain(viewAsset.url);
      expect(requests).not.toContain(styleAsset.url);
      const timeOrigin = await chrome.evaluate("performance.timeOrigin");
      await chrome.click('a[href="/reports"]');
      await waitFor(
        `(() => { const heading = document.querySelector('.literal-array'); return heading?.textContent === 'private-array-lazy-proof:true:first,second' && getComputedStyle(heading).color === 'rgb(17, 83, 149)'; })()`,
      );
      expect(await chrome.evaluate("performance.timeOrigin")).toBe(timeOrigin);
      expect(requests).toContain(viewAsset.url);
      expect(requests).toContain(styleAsset.url);
      await using ssrChrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
      await ssrChrome.navigate(`${origin}/reports`);
      expect(
        await ssrChrome.evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 5000;
        function check() { const heading = document.querySelector('.literal-array'); if (document.body.dataset.ready === 'true' && heading) return resolve([heading.textContent, getComputedStyle(heading).color]); if (performance.now() > deadline) return reject(new Error('SSR hydration did not settle')); requestAnimationFrame(check); }
        check();
      })`),
      ).toEqual(["private-array-lazy-proof:true:first,second", "rgb(17, 83, 149)"]);
    } finally {
      server.stop(true);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 60000);

test("splits a private literal object and preserves its mutable identity through SSR and Chrome", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-literal-object-"));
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
    const file = join(root, "src/routes/reports.tsx");
    const source = `import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import "../literal-object.css";
const events = ["first"];
events.push("second");
function getBox() { return box; }
function getNumbers() { return numbers; }
const negative = -1, positive = +1, zero = -0, big = -7n;
const numbers = [-2, +2, -0, -8n];
const box = { label: "private-object-lazy-proof", "count": 0, flag: true, empty: null, big: -9n, negative: -3, positive: +3, zero: -0 }, View = () => {
  const [, update] = useState(0);
  globalThis.__forgeSignedZero = zero;
  return <button className="literal-object" data-signed={[negative, positive, 1 / zero, String(big), numbers[0], numbers[1], 1 / numbers[2], String(numbers[3]), String(numbers === getNumbers()), box.negative, box.positive, 1 / box.zero, String(box.big)].join(",")} onClick={() => { box.count++; update(box.count); }}>{box.label}:{String(box === getBox())}:{box.count}:{Route.useLoaderData()}</button>;
};
export const Route = createFileRoute("/reports")({ loader: () => events.join(","), component: View });`;
    await Bun.write(file, source);
    await Bun.write(
      join(root, "src/literal-object.css"),
      ".literal-object { color: rgb(17, 83, 149); }",
    );
    const transformed = importedRouteComponent(root, { local: true })(file, "/reports", source);
    expect(transformed).toBeDefined();
    expect(transformed!.contents).not.toContain('const box = { label: "private-object-lazy-proof"');
    expect(transformed!.contents).toContain('events.push("second")');
    expect(transformed!.virtualContents).toContain(
      'const box = { label: "private-object-lazy-proof"',
    );
    expect(transformed!.contents).not.toContain("const negative = -1");
    expect(transformed!.contents).not.toContain("const numbers = [-2");
    expect(transformed!.virtualContents).toContain(
      "const negative = -1, positive = +1, zero = -0, big = -7n;",
    );
    expect(transformed!.virtualContents).toContain("const numbers = [-2, +2, -0, -8n];");

    const { serverEntry } = await buildTanStackStart({
      root,
      outdir: "dist",
      autoSplitRouteComponents: true,
    });
    const assetDir = join(root, "dist/public/_forge/start");
    const assets = await Promise.all(
      (await readdir(assetDir)).sort()
        .filter((name) => /\.(?:js|css)$/.test(name))
        .map(async (name) => ({
          url: `/_forge/start/${name}`,
          text: await Bun.file(join(assetDir, name)).text(),
        })),
    );
    const viewAsset = assets.find(({ text }) => text.includes("private-object-lazy-proof"))!;
    const styleAsset = assets.find(({ text }) => text.includes(".literal-object"))!;
    expect(viewAsset).toBeDefined();
    expect(styleAsset).toBeDefined();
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
      const signed = "-1,1,-Infinity,-7,-2,2,-Infinity,-8,true,-3,3,-Infinity,-9";
      expect(report.replaceAll("<!-- -->", "")).toContain(
        `class="literal-object" data-signed="${signed}">private-object-lazy-proof:true:0:first,second`,
      );
      expect(report).toContain(`data-signed="${signed}"`);
      expect(home).not.toContain(viewAsset.url);
      expect(home).not.toContain(styleAsset.url);
      expect(report).toContain(`rel="modulepreload" href="${viewAsset.url}"`);
      expect(report).toContain(`rel="stylesheet" href="${styleAsset.url}"`);
      requests.length = 0;
      await using chrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
      await chrome.navigate(origin);
      const waitFor = (condition: string) =>
        chrome.evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 5000;
        function check() { if (${condition}) return resolve(true); if (performance.now() > deadline) return reject(new Error('Browser condition did not settle: ' + document.body.innerHTML)); requestAnimationFrame(check); }
        check();
      })`);
      await waitFor("document.body.dataset.ready === 'true'");
      expect(requests).not.toContain(viewAsset.url);
      expect(requests).not.toContain(styleAsset.url);
      const timeOrigin = await chrome.evaluate("performance.timeOrigin");
      await chrome.click('a[href="/reports"]');
      await waitFor(
        `(() => { const button = document.querySelector('.literal-object'); return button?.textContent === 'private-object-lazy-proof:true:0:first,second' && getComputedStyle(button).color === 'rgb(17, 83, 149)'; })()`,
      );
      expect(
        await chrome.evaluate(
          "document.querySelector('.literal-object')?.getAttribute('data-signed')",
        ),
      ).toBe(signed);
      expect(await chrome.evaluate("Object.is(globalThis.__forgeSignedZero, -0)")).toBe(true);
      await chrome.click(".literal-object");
      await waitFor(
        "document.querySelector('.literal-object')?.textContent === 'private-object-lazy-proof:true:1:first,second'",
      );
      expect(await chrome.evaluate("performance.timeOrigin")).toBe(timeOrigin);
      expect(requests).toContain(viewAsset.url);
      expect(requests).toContain(styleAsset.url);
      await using ssrChrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
      await ssrChrome.navigate(`${origin}/reports`);
      expect(
        await ssrChrome.evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 5000;
        function check() { const button = document.querySelector('.literal-object'); if (document.body.dataset.ready === 'true' && button) return resolve([button.textContent, getComputedStyle(button).color]); if (performance.now() > deadline) return reject(new Error('SSR hydration did not settle')); requestAnimationFrame(check); }
        check();
      })`),
      ).toEqual(["private-object-lazy-proof:true:0:first,second", "rgb(17, 83, 149)"]);
      expect(
        await ssrChrome.evaluate(
          "document.querySelector('.literal-object')?.getAttribute('data-signed')",
        ),
      ).toBe(signed);
      expect(await ssrChrome.evaluate("Object.is(globalThis.__forgeSignedZero, -0)")).toBe(true);
      await ssrChrome.click(".literal-object");
      expect(
        await ssrChrome.evaluate("document.querySelector('.literal-object')?.textContent"),
      ).toBe("private-object-lazy-proof:true:1:first,second");
    } finally {
      server.stop(true);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 60000);

test("keeps shared and unsafe literal object declarations eager", () => {
  const file = join(import.meta.dir, "object-guard-route.tsx");
  const transform = importedRouteComponent(import.meta.dir, { local: true });
  for (const initializer of [
    '{ value: Number("1") }',
    "{ ...other }",
    '{ ["value"]: 1 }',
    "{ method() {} }",
    "{ get value() { return 1; } }",
    "{ __proto__: null }",
    '{ "__proto__": null }',
    "{ value: {} }",
    '{ 1: "value" }',
    "{ value }",
  ]) {
    const source = `import { createFileRoute } from "@tanstack/react-router";
const box = ${initializer}, View = () => box;
export const Route = createFileRoute("/")({ component: View });`;
    expect(transform(file, "/", source)).toBeUndefined();
  }
  for (const routeOptions of [
    "loader: () => box, component: View",
    'codeSplitGroupings: [["component"], ["errorComponent"]], component: View, errorComponent: ErrorView',
  ]) {
    const source = `import { createFileRoute } from "@tanstack/react-router";
const box = { value: 1 }, View = () => box;
function ErrorView() { return box; }
export const Route = createFileRoute("/")({ ${routeOptions} });`;
    expect(transform(file, "/", source)).toBeUndefined();
  }
  for (const routeOptions of [
    "loader: () => box, component: View",
    'codeSplitGroupings: [["component"], ["errorComponent"]], component: View, errorComponent: ErrorView',
  ]) {
    const source = `import { createFileRoute } from "@tanstack/react-router";
const box = { value: 1 };
function View() { return box; }
function ErrorView() { return box; }
export const Route = createFileRoute("/")({ ${routeOptions} });`;
    const result = transform(file, "/", source);
    expect(result).toBeDefined();
    expect(result!.contents).toContain("const box = { value: 1 };");
    for (const group of result!.groups)
      expect(group.virtualContents).not.toContain("const box = { value: 1 };");
  }
  const sibling = `import { createFileRoute } from "@tanstack/react-router";
const box = { value: 1 }, shared = "eager";
function View() { return box; }
export const Route = createFileRoute("/")({ loader: () => shared, component: View });`;
  const siblingResult = transform(file, "/", sibling);
  expect(siblingResult).toBeDefined();
  expect(siblingResult!.contents).toContain('const box = { value: 1 }, shared = "eager";');
  expect(siblingResult!.virtualContents).not.toContain("const box = { value: 1 }");
});

test("splits only safe signed literal data and keeps escaping values eager", () => {
  const file = join(import.meta.dir, "signed-literal-guard-route.tsx");
  const transform = importedRouteComponent(import.meta.dir, { local: true });
  for (const initializer of [
    "-1",
    "+1",
    "-0",
    "+0",
    "-1n",
    "-0n",
    "[-1, +1, -0, -1n]",
    "{ negative: -1, positive: +1, zero: -0, big: -1n }",
  ]) {
    const declaration = `const data = ${initializer}, View = () => data;`;
    const result = transform(
      file,
      "/",
      `import { createFileRoute } from "@tanstack/react-router";
${declaration}
export const Route = createFileRoute("/")({ component: View });`,
    );
    expect(result).toBeDefined();
    expect(result!.contents).not.toContain(declaration);
    expect(result!.virtualContents).toContain(declaration);
  }
  for (const initializer of [
    "+1n",
    "-value",
    "+value",
    "-(1 + 2)",
    "-(-1)",
    "!1",
    "~1",
    "[+1n]",
    "[-value]",
    "[-(-1)]",
    "[[-1]]",
    "[-1, , +1]",
    "[...[-1]]",
    "{ value: +1n }",
    "{ value: -value }",
    "{ value: -(-1) }",
    "{ value: [-1] }",
    "{ ...other }",
    "{ [-1]: -1 }",
    "{ get value() { return -1; } }",
    "{ method() { return -1; } }",
    "{ __proto__: null, value: -1 }",
    '{ "__proto__": null, value: -1 }',
  ]) {
    const source = `import { createFileRoute } from "@tanstack/react-router";
const data = ${initializer}, View = () => data;
export const Route = createFileRoute("/")({ component: View });`;
    expect(transform(file, "/", source)).toBeUndefined();
  }
  for (const [declaration, options] of [
    ["const data = [-1, -0, -1n];", "loader: () => data, component: View"],
    ["export const data = [-1, -0, -1n];", "component: View"],
    [
      "const data = [-1, -0, -1n];",
      'codeSplitGroupings: [["component"], ["errorComponent"]], component: View, errorComponent: ErrorView',
    ],
  ] as const) {
    const source = `import { createFileRoute } from "@tanstack/react-router";
${declaration}
function View() { return data; }
function ErrorView() { return data; }
export const Route = createFileRoute("/")({ ${options} });`;
    const result = transform(file, "/", source);
    expect(result).toBeDefined();
    expect(result!.contents).toContain(declaration);
    for (const group of result!.groups) expect(group.virtualContents).not.toContain(declaration);
  }
});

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
          '<body><Ready /><p id="current-style" className="local-report">Current</p><Link to="/reports" preload="intent">Reports</Link><Link to="/effects" preload={false}>Effects</Link><Link to="/unsafe" preload={false}>Unsafe</Link>',
        )}
function Ready() { useEffect(() => { document.body.dataset.ready = 'true'; }, []); return null; }`,
    );
    await Bun.write(
      join(root, "src/routes/reports.tsx"),
      `import { createFileRoute } from "@tanstack/react-router";
    import "../report-view.css";
    const label = "local-closure-proof", getLabel = () => label;
let shared = { count: 0 };
shared = { count: shared.count + 1 };
function identity() { return shared; }
    function View() { return <h1 className="local-report">{getLabel()}:{identity() === shared ? shared.count : "wrong"}:{Route.useLoaderData()}</h1>; }
export const Route = createFileRoute("/reports")({ loader: () => (shared = { count: shared.count }, shared.count), component: View });`,
    );
    await Bun.write(
      join(root, "src/routes/fallback.tsx"),
      `import { createFileRoute } from "@tanstack/react-router";
let count = 0;
function View() { return <h1>unsupported-eager-proof:{++count}</h1>; }
export const Route = createFileRoute("/fallback")({ component: View });`,
    );
    await Bun.write(
      join(root, "src/routes/unsafe.tsx"),
      `import { createFileRoute } from "@tanstack/react-router";
const value = (globalThis.__forgeMultiBindingEffect = (globalThis.__forgeMultiBindingEffect ?? 0) + 1), View = () => <h1>unsafe-multi-binding-proof:{value}</h1>;
export const Route = createFileRoute("/unsafe")({ component: View });`,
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
      (await readdir(assetDir)).sort()
        .filter((name) => /\.(?:js|css)$/.test(name))
        .map(async (name) => ({
          url: `/_forge/start/${name}`,
          text: await Bun.file(join(assetDir, name)).text(),
        })),
    );
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const requests: string[] = [];
    let failedSsrStyle: string | undefined;
    let failedSsrStyleRequests = 0;
    const server = Bun.serve({
      port: 0,
      fetch(request) {
        const path = new URL(request.url).pathname;
        requests.push(path);
        if (path === failedSsrStyle && ++failedSsrStyleRequests === 1) {
          return new Response("missing", {
            status: 404,
            headers: { "cache-control": "no-store", "content-type": "text/css" },
          });
        }
        return handler.fetch(request);
      },
    });
    try {
      const origin = `http://localhost:${server.port}`;
      const home = await (await fetch(origin)).text();
      const report = await (await fetch(`${origin}/reports`)).text();
      const fallback = await (await fetch(`${origin}/fallback`)).text();
      const effects = await (await fetch(`${origin}/effects`)).text();
      const unsafe = await (await fetch(`${origin}/unsafe`)).text();
      expect(report).toContain(
        'class="local-report">local-closure-proof<!-- -->:<!-- -->1<!-- -->:<!-- -->1',
      );
      expect(fallback).toContain("unsupported-eager-proof:");
      expect(unsafe).toContain("unsafe-multi-binding-proof:<!-- -->1</h1>");
      expect(effects).toContain('class="effect-report">lazy-import-closure-proof:');
      expect(effects).toContain("import-effect-view-proof");
      expect(effects).toContain("<!-- -->1<!-- -->:<!-- -->same</h1>");
      const fallbackAsset = assets.find(({ text }) => text.includes("unsupported-eager-proof"))!;
      expect(fallbackAsset).toBeDefined();
      expect(home).toContain(fallbackAsset.url);
      const unsafeAsset = assets.find(({ text }) => text.includes("unsafe-multi-binding-proof"))!;
      expect(unsafeAsset).toBeDefined();
      expect(home).toContain(unsafeAsset.url);
      const viewAsset = assets.find(({ text }) => text.includes("local-closure-proof"))!;
      const styleAsset = assets.find(({ text }) => text.includes(".local-report"))!;
      const effectAsset = assets.find(({ text }) => text.includes("lazy-import-closure-proof"))!;
      const effectStyleAsset = assets.find(({ text }) => text.includes(".effect-report"))!;
      expect(viewAsset).toBeDefined();
      expect(styleAsset).toBeDefined();
      expect(effectAsset).toBeDefined();
      expect(effectStyleAsset).toBeDefined();
      for (const asset of [effectAsset, effectStyleAsset]) {
        expect(home).toContain(asset.url);
        expect(effects).toContain(asset.url);
      }
      for (const asset of [viewAsset, styleAsset]) {
        expect(home).not.toContain(asset.url);
        expect(report).toContain(asset.url);
      }
      requests.length = 0;
      await using chrome = new Bun.WebView({
        backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false },
      });
      await chrome.navigate(origin);
      const waitFor = (condition: string) =>
        chrome.evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 5000;
        function check() { if (${condition}) return resolve(true); if (performance.now() > deadline) return reject(new Error('Browser condition did not settle: ' + ${JSON.stringify(condition)} + ' ' + document.body.innerHTML)); requestAnimationFrame(check); }
        check();
      })`);
      await waitFor("document.body.dataset.ready === 'true'");
      expect(await chrome.evaluate("globalThis.__forgeLocalImportEffect")).toBe(1);
      expect(await chrome.evaluate("globalThis.__forgeMultiBindingEffect")).toBe(1);
      expect(requests).not.toContain(viewAsset.url);
      expect(requests).not.toContain(styleAsset.url);
      expect(requests).toContain(effectAsset.url);
      expect(requests).toContain(effectStyleAsset.url);
      const currentColor = await chrome.evaluate(
        "getComputedStyle(document.querySelector('#current-style')).color",
      );
      await chrome.evaluate(
        "document.querySelector('a[href=\"/reports\"]').dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))",
      );
      await waitFor(
        `performance.getEntriesByType('resource').some(entry => entry.name.endsWith(${JSON.stringify(styleAsset.url)}))`,
      );
      expect(
        await chrome.evaluate("getComputedStyle(document.querySelector('#current-style')).color"),
      ).toBe(currentColor);
      const timeOrigin = await chrome.evaluate("performance.timeOrigin");
      await chrome.click('a[href="/reports"]');
      await waitFor(
        `(() => { const heading = document.querySelector('h1.local-report'); return heading?.textContent === 'local-closure-proof:1:1' && getComputedStyle(heading).color === 'rgb(17, 83, 149)'; })()`,
      );
      expect(await chrome.evaluate("performance.timeOrigin")).toBe(timeOrigin);
      await chrome.click('a[href="/unsafe"]');
      await waitFor("document.querySelector('h1')?.textContent === 'unsafe-multi-binding-proof:1'");
      expect(await chrome.evaluate("performance.timeOrigin")).toBe(timeOrigin);
      expect(await chrome.evaluate("globalThis.__forgeMultiBindingEffect")).toBe(1);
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
      await chrome.click('a[href="/reports"]');
      await waitFor(
        `(() => { const heading = document.querySelector('h1.local-report'); return heading?.textContent === 'local-closure-proof:1:1' && getComputedStyle(heading).color === 'rgb(17, 83, 149)'; })()`,
      );
      expect(await chrome.evaluate("performance.timeOrigin")).toBe(timeOrigin);

      await using ssrChrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
      await ssrChrome.navigate(`${origin}/reports`);
      await ssrChrome.evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 5000;
        function check() { if (document.body.dataset.ready === 'true' && document.querySelector('h1.local-report')) return resolve(true); if (performance.now() > deadline) return reject(new Error('SSR route did not hydrate')); requestAnimationFrame(check); }
        check();
      })`);
      expect(
        await ssrChrome.evaluate(
          "getComputedStyle(document.querySelector('#current-style')).color",
        ),
      ).toBe("rgb(17, 83, 149)");
      await ssrChrome.click('a[href="/effects"]');
      await ssrChrome.evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 5000;
        function check() { if (document.querySelector('h1.effect-report')) return resolve(true); if (performance.now() > deadline) return reject(new Error('SSR navigation did not settle')); requestAnimationFrame(check); }
        check();
      })`);
      expect(
        await ssrChrome.evaluate(
          "getComputedStyle(document.querySelector('#current-style')).color",
        ),
      ).toBe(currentColor);

      failedSsrStyle = styleAsset.url;
      await using retryChrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
      await retryChrome.navigate(`http://127.0.0.1:${server.port}/reports`);
      await retryChrome.evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 5000;
        function check() { const heading = document.querySelector('h1.local-report'); if (document.body.dataset.ready === 'true' && heading && getComputedStyle(heading).color === 'rgb(17, 83, 149)') return resolve(true); if (performance.now() > deadline) return reject(new Error('SSR stylesheet did not recover')); requestAnimationFrame(check); }
        check();
      })`);
      expect(failedSsrStyleRequests).toBeGreaterThanOrEqual(2);
      expect(
        await retryChrome.evaluate(
          "getComputedStyle(document.querySelector('h1.local-report')).color",
        ),
      ).toBe("rgb(17, 83, 149)");
      expect(
        await retryChrome.evaluate(
          `document.querySelectorAll('link[href="${styleAsset.url}"]').length`,
        ),
      ).toBe(1);
    } finally {
      server.stop(true);
    }
  } finally {
    delete (globalThis as Record<string, unknown>).__forgeLocalImportEffect;
    delete (globalThis as Record<string, unknown>).__forgeMultiBindingEffect;
    await rm(root, { recursive: true, force: true });
  }
}, 30000);

test("preserves the active SSR route cascade with distinct split group styles", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-ssr-cascade-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(join(root, "src/error.css"), ".route-cascade { color: rgb(255, 0, 0); }");
    await Bun.write(join(root, "src/main.css"), ".route-cascade { color: rgb(0, 0, 255); }");
    await Bun.write(
      join(root, "src/error-view.tsx"),
      'export function Boundary() { void import("./error.css"); return <h1 className="route-cascade">error</h1>; }',
    );
    await Bun.write(
      join(root, "src/main-view.tsx"),
      'export function View() { void import("./main.css"); return <h1 className="route-cascade">main</h1>; }',
    );
    await Bun.write(
      join(root, "src/routes/reports.tsx"),
      `import { createFileRoute } from "@tanstack/react-router";
import { Boundary } from "../error-view";
import { View } from "../main-view";
export const Route = createFileRoute("/reports")({ codeSplitGroupings: [["component"], ["errorComponent"]], component: View, errorComponent: Boundary });`,
    );
    for (const [outdir, autoSplitRouteComponents] of [
      ["eager", false],
      ["split", true],
    ] as const) {
      const { serverEntry } = await buildTanStackStart({ root, outdir, autoSplitRouteComponents });
      let inactiveStyle: string | undefined;
      if (autoSplitRouteComponents) {
        const files = await readdir(join(root, outdir, "public/_forge/start"));
        const styles = await Promise.all(
          files
            .filter((file) => file.endsWith(".css"))
            .map(async (file) => ({
              file,
              text: await Bun.file(join(root, outdir, "public/_forge/start", file)).text(),
            })),
        );
        expect(
          styles.some(
            ({ text }) => text.includes("src/main.css") && !text.includes("src/error.css"),
          ),
        ).toBe(true);
        inactiveStyle = styles.find(
          ({ text }) => text.includes("src/error.css") && !text.includes("src/main.css"),
        )?.file;
        expect(inactiveStyle).toBeDefined();
      }
      const { default: handler } = await import(pathToFileURL(serverEntry).href);
      const server = Bun.serve({ port: 0, fetch: (request) => handler.fetch(request) });
      try {
        const origin = `http://localhost:${server.port}`;
        const html = await (await fetch(`${origin}/reports`)).text();
        expect(html).toContain('class="route-cascade">main');
        if (inactiveStyle)
          expect(html).not.toContain(`rel="stylesheet" href="/_forge/start/${inactiveStyle}"`);
        await using chrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
        await chrome.navigate(`${origin}/reports`);
        expect(
          await chrome.evaluate("getComputedStyle(document.querySelector('.route-cascade')).color"),
        ).toBe("rgb(0, 0, 255)");
      } finally {
        server.stop(true);
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 60000);

test("preserves nested route stylesheet cascade from SSR through hydration", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-nested-cascade-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    const rootRoute = join(root, "src/routes/__root.tsx");
    await Bun.write(
      rootRoute,
      `import { useEffect } from "react";\n${(await Bun.file(rootRoute).text()).replace("<body>", "<body><Ready />")}
function Ready() { useEffect(() => { document.body.dataset.ready = 'true'; }, []); return null; }`,
    );
    await Bun.write(join(root, "src/parent.css"), ".nested-cascade { color: rgb(255, 0, 0); }");
    await Bun.write(join(root, "src/child.css"), ".nested-cascade { color: rgb(0, 0, 255); }");
    await Bun.write(
      join(root, "src/routes/reports.tsx"),
      `import { createFileRoute, Outlet } from "@tanstack/react-router";
import "../parent.css";
function Parent() { return <section><Outlet /></section>; }
export const Route = createFileRoute("/reports")({ component: Parent });`,
    );
    await Bun.write(
      join(root, "src/routes/reports.child.tsx"),
      `import { useEffect } from "react";
  import { createFileRoute } from "@tanstack/react-router";
import "../child.css";
  function Child() { useEffect(() => { document.body.dataset.childReady = 'true'; }, []); return <h1 className="nested-cascade">Nested</h1>; }
export const Route = createFileRoute("/reports/child")({ component: Child });`,
    );
    const eagerBuild = await buildTanStackStart({
      root,
      outdir: "eager",
      autoSplitRouteComponents: false,
    });
    const { default: eagerHandler } = await import(pathToFileURL(eagerBuild.serverEntry).href);
    const { serverEntry } = await buildTanStackStart({
      root,
      outdir: "dist",
      autoSplitRouteComponents: true,
    });
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const eagerServer = Bun.serve({ port: 0, fetch: (request) => eagerHandler.fetch(request) });
    const server = Bun.serve({
      port: 0,
      async fetch(request) {
        const url = new URL(request.url);
        const response = await handler.fetch(request);
        if (url.searchParams.has("ssr-only")) {
          return new Response(
            (await response.text()).replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, ""),
            { headers: response.headers },
          );
        }
        return response;
      },
    });
    try {
      const origin = `http://localhost:${server.port}`;
      await using eager = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
      await eager.navigate(`http://localhost:${eagerServer.port}/reports/child`);
      const eagerColor = await eager.evaluate(
        "getComputedStyle(document.querySelector('.nested-cascade')).color",
      );
      await using ssr = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
      await ssr.navigate(`${origin}/reports/child?ssr-only`);
      const ssrColor = await ssr.evaluate(
        "getComputedStyle(document.querySelector('.nested-cascade')).color",
      );
      await using hydrated = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
      await hydrated.navigate(`${origin}/reports/child`);
      await hydrated.evaluate(
        `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.body.dataset.childReady === 'true') return resolve(true); if (performance.now() > deadline) return reject(new Error('Nested route did not hydrate')); requestAnimationFrame(check); } check(); })`,
      );
      expect(eagerColor).toBe("rgb(0, 0, 255)");
      expect(
        await hydrated.evaluate(
          "getComputedStyle(document.querySelector('.nested-cascade')).color",
        ),
      ).toBe(ssrColor);
      expect(ssrColor).toBe(eagerColor);
    } finally {
      server.stop(true);
      eagerServer.stop(true);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 60000);

test("keeps inactive error group CSS from changing the eager SSR cascade", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-ssr-static-cascade-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(join(root, "src/error.css"), ".static-cascade { color: rgb(255, 0, 0); }");
    await Bun.write(join(root, "src/main.css"), ".static-cascade { color: rgb(0, 0, 255); }");
    await Bun.write(
      join(root, "src/error-view.tsx"),
      'import "./error.css"; export function Boundary() { return <h1 className="static-cascade">error</h1>; }',
    );
    await Bun.write(
      join(root, "src/main-view.tsx"),
      'import "./main.css"; export function View() { return <h1 className="static-cascade">main</h1>; }',
    );
    await Bun.write(
      join(root, "src/routes/reports.tsx"),
      `import { createFileRoute } from "@tanstack/react-router";
import { Boundary } from "../error-view";
import { View } from "../main-view";
export const Route = createFileRoute("/reports")({ codeSplitGroupings: [["component"], ["errorComponent"]], component: View, errorComponent: Boundary });`,
    );
    const colors: string[] = [];
    for (const [outdir, autoSplitRouteComponents] of [
      ["eager", false],
      ["split", true],
    ] as const) {
      const { serverEntry } = await buildTanStackStart({ root, outdir, autoSplitRouteComponents });
      const { default: handler } = await import(pathToFileURL(serverEntry).href);
      const server = Bun.serve({ port: 0, fetch: (request) => handler.fetch(request) });
      try {
        const origin = `http://localhost:${server.port}`;
        expect(await (await fetch(`${origin}/reports`)).text()).toContain(
          'class="static-cascade">main',
        );
        await using chrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
        await chrome.navigate(`${origin}/reports`);
        colors.push(
          await chrome.evaluate(
            "getComputedStyle(document.querySelector('.static-cascade')).color",
          ),
        );
      } finally {
        server.stop(true);
      }
    }
    expect(colors).toEqual(["rgb(0, 0, 255)", "rgb(0, 0, 255)"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 60000);

test("preserves imported component preload behavior", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-import-preload-"));
  try {
    const file = join(root, "route.tsx");
    await Bun.write(
      join(root, "view.ts"),
      'export function View() { return globalThis.__forgePreloadedData; } View.preload = () => globalThis.__forgePreloadPromise ??= Promise.resolve().then(() => { globalThis.__forgePreloadCount = (globalThis.__forgePreloadCount ?? 0) + 1; globalThis.__forgePreloadedData = "required-data"; });',
    );
    const source = `import { createFileRoute } from "@tanstack/react-router";
import { View } from "./view";
export const Route = createFileRoute("/")({ component: View });`;
    const result = importedRouteComponent(import.meta.dir, { local: true })(file, "/", source);
    expect(result).toBeUndefined();
    await Bun.write(file, result?.contents ?? source);
    if (result) await Bun.write(result.target, result.virtualContents);
    const route = await import(pathToFileURL(file).href);
    const view = await import(pathToFileURL(join(root, "view.ts")).href);
    expect(route.Route.options.component.preload).toBe(view.View.preload);
    const first = route.Route.options.component.preload?.();
    const second = route.Route.options.component.preload?.();
    expect(first).toBe(second);
    await Promise.all([first, second]);
    expect((globalThis as Record<string, unknown>).__forgePreloadedData).toBe("required-data");
    expect((globalThis as Record<string, unknown>).__forgePreloadCount).toBe(1);
  } finally {
    delete (globalThis as Record<string, unknown>).__forgePreloadedData;
    delete (globalThis as Record<string, unknown>).__forgePreloadPromise;
    delete (globalThis as Record<string, unknown>).__forgePreloadCount;
    await rm(root, { recursive: true, force: true });
  }
});

test("preserves imported component identity for an external caller", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-import-identity-"));
  try {
    const file = join(root, "route.tsx");
    await Bun.write(join(root, "view.ts"), 'export function View() { return "view"; }');
    const source = `import { createFileRoute } from "@tanstack/react-router";
import { View } from "./view";
export const Route = createFileRoute("/")({ component: View });`;
    const result = importedRouteComponent(import.meta.dir, { local: true })(file, "/", source);
    expect(result).toBeUndefined();
    await Bun.write(file, result?.contents ?? source);
    if (result) await Bun.write(result.target, result.virtualContents);
    await Bun.write(
      join(root, "consumer.ts"),
      'import { Route } from "./route"; import { View } from "./view"; export const same = Route.options.component === View;',
    );
    const consumer = await import(pathToFileURL(join(root, "consumer.ts")).href);
    expect(consumer.same).toBe(true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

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

test("keeps direct imported boundaries and their module effects eager", async () => {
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
    expect(result).toBeUndefined();
    await Bun.write(file, source);
    const route = await import(pathToFileURL(file).href);
    const [effect, view] = route.Route.options.loader();
    expect(effect).toBe(1);
    expect(route.Route.options.component).toBe(view);
    expect(route.Route.options.errorComponent()).toBe("error");
    expect(route.Route.options.component.preload).toBeUndefined();
    expect((globalThis as Record<string, unknown>).__forgeImportedEffect).toBe(1);
  } finally {
    delete (globalThis as Record<string, unknown>).__forgeImportedEffect;
    await rm(root, { recursive: true, force: true });
  }
});

test("keeps lexically pure imported component modules eager", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-pure-import-"));
  try {
    const file = join(root, "route.tsx");
    await Bun.write(join(root, "view.ts"), 'export default function View() { return "view"; }');
    const source = `import { createFileRoute } from "@tanstack/react-router";
import View from "./view";
export const Route = createFileRoute("/")({ component: View });`;
    const result = importedRouteComponent(import.meta.dir, { local: true })(file, "/", source);
    expect(result).toBeUndefined();
    await Bun.write(file, source);
    const route = await import(pathToFileURL(file).href);
    const view = await import(pathToFileURL(join(root, "view.ts")).href);
    expect(route.Route.options.component).toBe(view.default);
    expect(route.Route.options.component()).toBe("view");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("keeps imported const function route components eager", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-pure-const-"));
  try {
    const file = join(root, "route.tsx");
    await Bun.write(
      join(root, "view.ts"),
      'export const View = () => "const-view"; export const Boundary = function () { return "const-boundary"; };',
    );
    const source = `import { createFileRoute } from "@tanstack/react-router";
import { View, Boundary } from "./view";
export const Route = createFileRoute("/")({ codeSplitGroupings: [["component", "errorComponent"]], component: View, errorComponent: Boundary });`;
    const result = importedRouteComponent(import.meta.dir, { local: true })(file, "/", source);
    expect(result).toBeUndefined();
    await Bun.write(file, source);
    const route = await import(pathToFileURL(file).href);
    const view = await import(pathToFileURL(join(root, "view.ts")).href);
    expect(route.Route.options.component).toBe(view.View);
    expect(route.Route.options.errorComponent).toBe(view.Boundary);
    expect(route.Route.options.component()).toBe("const-view");
    expect(route.Route.options.errorComponent()).toBe("const-boundary");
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
    expect(result).toBeUndefined();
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
      expect(result).toBeUndefined();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("avoids collisions with existing shared export names", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-export-collision-"));
  try {
    const file = join(root, "route.tsx");
    const source = `import { createFileRoute } from "@tanstack/react-router";
let value = 0;
export { value as _forgeShared_value };
export { value as _forgeShared_value2 };
function View() { return value; }
export const Route = createFileRoute("/")({ loader: () => ++value, component: View });`;
    const result = importedRouteComponent(import.meta.dir, { local: true })(file, "/", source);
    expect(result).toBeDefined();
    await Bun.write(file, result!.contents);
    await Bun.write(result!.target, result!.virtualContents);
    const route = await import(pathToFileURL(file).href);
    const entry = await import(pathToFileURL(result!.target).href);
    expect(route.Route.options.loader()).toBe(1);
    expect(route._forgeShared_value).toBe(1);
    expect(route._forgeShared_value2).toBe(1);
    expect(entry.component()).toBe(1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("splits a private pure multi-binding closure and rejects unsafe siblings", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-multi-binding-"));
  try {
    const file = join(root, "route.tsx");
    const transform = importedRouteComponent(import.meta.dir, { local: true });
    const source = `import { createFileRoute } from "@tanstack/react-router";
const label = "multi-binding-proof", helper = () => label, View = () => helper();
export const Route = createFileRoute("/")({ component: View });`;
    const result = transform(file, "/", source);
    expect(result).toBeDefined();
    expect(result!.contents).not.toContain('const label = "multi-binding-proof"');
    expect(result!.virtualContents.match(/const label =/g)).toHaveLength(1);
    for (const [declaration, options] of [
      ['const View = () => "view", effect = globalThis.effect();', "component: View"],
      ['const shared = "shared", View = () => shared;', "loader: () => shared, component: View"],
      ['const unused = "unused", View = () => "view";', "component: View"],
      [
        'const View = () => "view", ErrorView = () => "error";',
        'codeSplitGroupings: [["component"], ["errorComponent"]], component: View, errorComponent: ErrorView',
      ],
    ]) {
      const unsafe = `import { createFileRoute } from "@tanstack/react-router";
${declaration}
export const Route = createFileRoute("/")({ ${options} });`;
      expect(transform(file, "/", unsafe)).toBeUndefined();
    }
    const sharedSource = `import { createFileRoute } from "@tanstack/react-router";
const shared = "eager", helper = () => shared;
function View() { return helper(); }
export const Route = createFileRoute("/")({ loader: () => shared, component: View });`;
    const sharedFile = join(root, "shared-route.tsx");
    const sharedResult = transform(sharedFile, "/", sharedSource);
    expect(sharedResult).toBeDefined();
    expect(sharedResult!.contents).toContain('const shared = "eager", helper = () => shared;');
    expect(sharedResult!.virtualContents).toContain("function View()");
    await Bun.write(sharedFile, sharedResult!.contents);
    await Bun.write(sharedResult!.target, sharedResult!.virtualContents);
    const sharedRoute = await import(pathToFileURL(sharedFile).href);
    const sharedEntry = await import(pathToFileURL(sharedResult!.target).href);
    expect(sharedRoute.Route.options.loader()).toBe("eager");
    expect(sharedEntry.component()).toBe("eager");
    await Bun.write(file, result!.contents);
    await Bun.write(result!.target, result!.virtualContents);
    const route = await import(pathToFileURL(file).href);
    const entry = await import(pathToFileURL(result!.target).href);
    await route.Route.options.component.preload();
    expect(entry.component()).toBe("multi-binding-proof");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("keeps shared and nonliteral array initializers eager", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-array-guards-"));
  try {
    const file = join(root, "route.tsx");
    const transform = importedRouteComponent(import.meta.dir, { local: true });
    for (const initializer of ['[Number("1")]', "[...[1]]", "[1, , 2]", "[[1]]"]) {
      const source = `import { createFileRoute } from "@tanstack/react-router";
const values = ${initializer};
function View() { return values; }
export const Route = createFileRoute("/")({ component: View });`;
      const result = transform(file, "/", source);
      expect(result).toBeDefined();
      expect(result!.contents).toContain(`const values = ${initializer};`);
      expect(result!.virtualContents).not.toContain(`const values = ${initializer};`);
      const combined = `import { createFileRoute } from "@tanstack/react-router";
    const values = ${initializer}, View = () => values;
    export const Route = createFileRoute("/")({ component: View });`;
      expect(transform(file, "/", combined)).toBeUndefined();
    }
    expect(
      transform(
        file,
        "/",
        `import { createFileRoute } from "@tanstack/react-router";
    const values = ["first"], View = () => values;
    export const Route = createFileRoute("/")({ loader: () => values, component: View });`,
      ),
    ).toBeUndefined();
    const source = `import { createFileRoute } from "@tanstack/react-router";
const values = ["first"];
values.push("second");
function View() { return values; }
export const Route = createFileRoute("/")({ loader: () => values, component: View });`;
    const result = transform(file, "/", source);
    expect(result).toBeDefined();
    expect(result!.contents).toContain('const values = ["first"];');
    expect(result!.virtualContents).not.toContain('const values = ["first"];');
    await Bun.write(file, result!.contents);
    await Bun.write(result!.target, result!.virtualContents);
    const route = await import(pathToFileURL(file).href);
    const entry = await import(pathToFileURL(result!.target).href);
    expect(entry.component()).toBe(route.Route.options.loader());
    expect(entry.component()).toEqual(["first", "second"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("compiles distinct explicit route groups with ordered asset metadata", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-multiple-groups-"));
  try {
    const file = join(root, "route.tsx");
    await Bun.write(
      join(root, "view.ts"),
      'export default function Imported() { return "imported"; }',
    );
    const source = `import { createFileRoute } from "@tanstack/react-router";
import Imported from "./view";
const shared = { count: 0 };
shared.count++;
function View() { return [shared, Imported, "component-group-proof"]; }
function ErrorView() { return [shared, Imported, "error-group-proof"]; }
export const Route = createFileRoute("/")({
  codeSplitGroupings: [["component"], ["errorComponent"]],
  loader: () => shared, component: View, errorComponent: ErrorView,
});`;
    const transform = importedRouteComponent(import.meta.dir, { local: true });
    const result = transform(file, "/", source, ["/first.css", "/second.css"]);
    expect(result).toBeDefined();
    expect(result!.groups).toHaveLength(2);
    const [component, error] = result!.groups;
    expect(component!.names).toEqual(["component"]);
    expect(error!.names).toEqual(["errorComponent"]);
    expect(component!.target).not.toBe(error!.target);
    expect(transform(file, "/", source, ["/first.css", "/second.css"])!.groups).toEqual(
      result!.groups,
    );
    expect(result!.target).toBe(component!.target);
    expect(result!.virtualContents).toBe(component!.virtualContents);
    for (const group of result!.groups) {
      expect(group.css).toEqual(["/first.css", "/second.css"]);
      expect(group.dependencies).toEqual(["./route.tsx"]);
    }
    await Bun.write(
      file,
      result!.contents.replaceAll('"forge-start:auto-route-styles"', '"./styles.ts"'),
    );
    await Bun.write(
      join(root, "styles.ts"),
      "export function forgeLoadStylesheet() { return Promise.resolve(); }",
    );
    for (const group of result!.groups) await Bun.write(group.target, group.virtualContents);
    const route = await import(pathToFileURL(file).href);
    const componentEntry = await import(pathToFileURL(component!.target).href);
    const errorEntry = await import(pathToFileURL(error!.target).href);
    const shared = route.Route.options.loader();
    expect(shared.count).toBe(1);
    expect(componentEntry.component()[0]).toBe(shared);
    expect(errorEntry.errorComponent()[0]).toBe(shared);
    expect(componentEntry.component()[1]).toBe(errorEntry.errorComponent()[1]);
    await route.Route.options.component.preload();
    await route.Route.options.errorComponent.preload();
    const built = await Bun.build({
      entrypoints: [file],
      outdir: join(root, "output"),
      target: "browser",
      splitting: true,
      external: ["@tanstack/react-router"],
      metafile: true,
    });
    expect(built.success).toBe(true);
    expect(built.metafile).toBeDefined();
    const normalizePath = (path: string) =>
      resolve(path).replace(/^[A-Z]:/, (drive) => drive.toLowerCase());
    const graphEntries = Object.values(built.metafile!.outputs).flatMap(({ entryPoint }) =>
      entryPoint ? [normalizePath(entryPoint)] : [],
    );
    expect(graphEntries).toContain(normalizePath(component!.target));
    expect(graphEntries).toContain(normalizePath(error!.target));
    const assets = await Promise.all(
      built.outputs.map(async (output) => ({
        path: output.path,
        text: await output.text(),
      })),
    );
    const componentAsset = assets.find(({ text }) => text.includes("component-group-proof"));
    const errorAsset = assets.find(({ text }) => text.includes("error-group-proof"));
    expect(componentAsset).toBeDefined();
    expect(errorAsset).toBeDefined();
    expect(componentAsset!.path).not.toBe(errorAsset!.path);
    expect(
      assets.reduce(
        (count, { text }) => count + [...text.matchAll(/shared\.count\+\+/g)].length,
        0,
      ),
    ).toBe(1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("records loader and deferred import group dependencies", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-group-dependencies-"));
  try {
    const file = join(root, "route.tsx");
    await Bun.write(join(root, "loader.ts"), 'export default function load() { return "loader"; }');
    const source = `import { createFileRoute } from "@tanstack/react-router";
    import load from "./loader";
    function View() { return "view"; }
    function ErrorView() { return "error"; }
export const Route = createFileRoute("/")({
  codeSplitGroupings: [["loader"], ["component", "errorComponent"]],
  loader: load, component: View, errorComponent: ErrorView,
});`;
    const result = importedRouteComponent(import.meta.dir, { local: true })(file, "/", source, [
      "/route.css",
    ]);
    expect(
      result!.groups.map(({ names, css, dependencies }) => ({
        names,
        css,
        dependencies,
      })),
    ).toEqual([
      { names: ["loader"], css: [], dependencies: ["./loader"] },
      {
        names: ["component", "errorComponent"],
        css: ["/route.css"],
        dependencies: [],
      },
    ]);
    expect(result!.contents).not.toContain('import load from "./loader"');
    await Bun.write(
      file,
      result!.contents.replaceAll('"forge-start:auto-route-styles"', '"./styles.ts"'),
    );
    await Bun.write(
      join(root, "styles.ts"),
      "export function forgeLoadStylesheet() { return Promise.resolve(); }",
    );
    for (const group of result!.groups) await Bun.write(group.target, group.virtualContents);
    const route = await import(pathToFileURL(file).href);
    const componentEntry = await import(pathToFileURL(result!.groups[1]!.target).href);
    expect(await route.Route.options.loader()).toBe("loader");
    expect(componentEntry.component()).toBe("view");
    expect(componentEntry.errorComponent()).toBe("error");
    await route.Route.options.component.preload();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("preserves every group stylesheet order or rejects conflicting orders", () => {
  expect(
    orderedAutoRouteStyles([
      ["/first.css", "/shared.css"],
      ["/second.css", "/shared.css"],
    ]),
  ).toEqual(["/first.css", "/second.css", "/shared.css"]);
  expect(
    orderedAutoRouteStyles([
      ["/second.css", "/shared.css"],
      ["/first.css", "/shared.css"],
    ]),
  ).toEqual(["/first.css", "/second.css", "/shared.css"]);
  expect(
    orderedAutoRouteStyles([
      ["/first.css", "/second.css"],
      ["/second.css", "/first.css"],
    ]),
  ).toBeUndefined();
});

test("passes the route ID for a single verified stylesheet group", () => {
  const file = join(import.meta.dir, "src/routes/index.tsx");
  const source = `import { createFileRoute } from "@tanstack/react-router";
function View() { return null; }
export const Route = createFileRoute("/single")({ component: View });`;
  const result = importedRouteComponent(import.meta.dir, { local: true })(file, "/single", source, [
    ["/first.css", "/second.css"],
  ]);
  expect(result!.contents).toContain('("/first.css", "/single")');
  expect(result!.contents).toContain('("/second.css", "/single")');
});

test("route prefetch leaves the current page stylesheet unchanged", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-prefetch-"));
  try {
    const file = join(root, "route.ts");
    const source = `import { createElement } from "react";
import { createFileRoute } from "@tanstack/react-router";
function View() { return createElement("h1", { className: "cascade-proof" }, "Report"); }
export const Route = createFileRoute("/reports")({ component: View });`;
    const result = importedRouteComponent(import.meta.dir, { local: true })(
      file,
      "/reports",
      source,
      [["/first.css", "/route.css"]],
    );
    expect(result).toBeDefined();
    await Bun.write(
      file,
      result!.contents.replace('"forge-start:auto-route-styles"', '"./styles.ts"'),
    );
    await Bun.write(result!.target, result!.virtualContents);
    const buildSource = await Bun.file(
      resolve(import.meta.dir, "../../../src/plugins/tanstack-start-build.ts"),
    ).text();
    const start = buildSource.indexOf("function autoRouteStyles(");
    const end = buildSource.indexOf("\ntype MiddlewareSyntax", start);
    const generator = new Bun.Transpiler({ loader: "ts" }).transformSync(
      buildSource.slice(start, end),
    );
    const autoRouteStyles = new Function(
      "browserStylesheetLoader",
      "orderedAutoRouteStyles",
      `${generator}\nreturn autoRouteStyles;`,
    )(browserStylesheetLoader, orderedAutoRouteStyles);
    const routeStyles = autoRouteStyles(
      new Map([["/reports", { targets: [], css: [["/first.css", "/route.css"]] }]]),
    );
    expect(routeStyles).toBeDefined();
    await Bun.write(join(root, "styles.ts"), routeStyles);
    await Bun.write(
      join(root, "entry.ts"),
      `import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { createRootRoute, createRouter, Link, Outlet, RouterProvider } from "@tanstack/react-router";
import { Route } from "./route";
import { forgePrefetchStylesheet } from "./styles";
const rootRoute = createRootRoute({ component: () => createElement("main", null, createElement("p", { className: "cascade-proof", id: "current" }, "Current"), createElement(Link, { to: "/", preload: false }, "Home"), createElement(Link, { to: "/reports", preload: false }, "Reports"), createElement(Outlet)) });
Route.update({ id: "/reports", path: "/reports", getParentRoute: () => rootRoute });
const router = createRouter({ routeTree: rootRoute.addChildren([Route]), defaultPreload: false });
globalThis.testRouter = router;
globalThis.prefetchStyle = forgePrefetchStylesheet;
createRoot(document.getElementById("root")).render(createElement(RouterProvider, { router }));`,
    );
    const built = await Bun.build({
      entrypoints: [join(root, "entry.ts")],
      target: "browser",
      splitting: true,
      outdir: join(root, "output"),
    });
    expect(built.success).toBe(true);
    const requests: string[] = [];
    const server = Bun.serve({
      port: 0,
      fetch(request) {
        const path = new URL(request.url).pathname;
        requests.push(path);
        if (path === "/first.css")
          return new Response(".cascade-proof { color: rgb(0, 128, 0) }", {
            headers: { "content-type": "text/css" },
          });
        if (path === "/route.css")
          return new Response(".cascade-proof { color: rgb(255, 0, 0) }", {
            headers: { "content-type": "text/css" },
          });
        const asset = built.outputs.find((output) => `/${basename(output.path)}` === path);
        return asset
          ? new Response(asset)
          : new Response(
              '<style nonce="route-nonce">.cascade-proof { color: rgb(0, 0, 255) }</style><div id="root"></div><script type="module" src="/entry.js"></script>',
              {
                headers: {
                  "content-type": "text/html",
                  "content-security-policy": "default-src 'self'; style-src 'nonce-route-nonce'",
                },
              },
            );
      },
    });
    try {
      await using chrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
      await chrome.navigate(`http://localhost:${server.port}`);
      await chrome.evaluate(
        `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.querySelector('#current')) return resolve(true); if (performance.now() > deadline) return reject(new Error('Router did not render')); requestAnimationFrame(check); } check(); })`,
      );
      expect(
        await chrome.evaluate("getComputedStyle(document.querySelector('#current')).color"),
      ).toBe("rgb(0, 0, 255)");
      await chrome.evaluate("globalThis.prefetchStyle('/route.css')");
      await chrome.evaluate("globalThis.testRouter.preloadRoute({ to: '/reports' })");
      expect(requests).toContain("/first.css");
      expect(requests).toContain("/route.css");
      expect(
        await chrome.evaluate("getComputedStyle(document.querySelector('#current')).color"),
      ).toBe("rgb(0, 0, 255)");
      await chrome.click('a[href="/reports"]');
      const color = await chrome.evaluate(
        `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { const heading = document.querySelector('h1'); if (heading) return resolve(getComputedStyle(heading).color); if (performance.now() > deadline) return reject(new Error('Route did not render')); requestAnimationFrame(check); } check(); })`,
      );
      expect(color).toBe("rgb(255, 0, 0)");
      await chrome.evaluate("globalThis.prefetchStyle('/route.css')");
      expect(
        await chrome.evaluate("getComputedStyle(document.querySelector('#current')).color"),
      ).toBe("rgb(255, 0, 0)");
      await chrome.click('a[href="/"]');
      await chrome.evaluate(
        `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (location.pathname === '/' && !document.querySelector('h1')) return resolve(true); if (performance.now() > deadline) return reject(new Error('Home did not render')); requestAnimationFrame(check); } check(); })`,
      );
      expect(
        await chrome.evaluate("getComputedStyle(document.querySelector('#current')).color"),
      ).toBe("rgb(0, 0, 255)");
      await chrome.click('a[href="/reports"]');
      const revisit = await chrome.evaluate(
        `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { const heading = document.querySelector('h1'); if (heading) return resolve(getComputedStyle(heading).color); if (performance.now() > deadline) return reject(new Error('Route did not render again')); requestAnimationFrame(check); } check(); })`,
      );
      expect(revisit).toBe("rgb(255, 0, 0)");
    } finally {
      server.stop(true);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 30000);

test("rejects auto-route styles with conflicting cross-route cascade orders", async () => {
  const source = await Bun.file(
    resolve(import.meta.dir, "../../../src/plugins/tanstack-start-build.ts"),
  ).text();
  const start = source.indexOf("function autoRouteStyles(");
  const end = source.indexOf("\ntype MiddlewareSyntax", start);
  const generator = new Bun.Transpiler({ loader: "ts" }).transformSync(source.slice(start, end));
  const autoRouteStyles = new Function(
    "browserStylesheetLoader",
    "orderedAutoRouteStyles",
    `${generator}\nreturn autoRouteStyles;`,
  )(browserStylesheetLoader, orderedAutoRouteStyles);
  expect(
    autoRouteStyles(
      new Map([
        ["/first", { targets: [], css: [["/a.css", "/b.css"]] }],
        ["/second", { targets: [], css: [["/b.css", "/a.css"]] }],
      ]),
    ),
  ).toBeUndefined();
  expect(
    autoRouteStyles(new Map([["/single", { targets: [], css: [["/a.css", "/b.css"]] }]])),
  ).toBeDefined();
});

test.each([
  "style",
  "script",
  "conflict",
  "different script",
  "uncredentialed SSR",
  "credentialed SSR",
])(
  "Chrome applies shared browser loader nonce policy with %s",
  async (mode) => {
    const markup =
      mode === "script"
        ? '<script nonce="allowed"></script>'
        : mode === "conflict"
          ? '<style nonce="allowed"></style><style nonce="other"></style>'
          : mode === "different script"
            ? '<style nonce="allowed"></style><script nonce="other"></script>'
            : mode === "uncredentialed SSR"
              ? '<style nonce="allowed"></style><link rel="stylesheet" href="/route.css">'
              : mode === "credentialed SSR"
                ? '<link rel="stylesheet" href="/route.css" nonce="allowed">'
                : '<style nonce="allowed"></style>';
    const server = Bun.serve({
      port: 0,
      fetch(request) {
        switch (new URL(request.url).pathname) {
          case "/styles.js":
            return new Response(`${browserStylesheetLoader}\nexport { forgeLoadStylesheet };`, {
              headers: { "content-type": "text/javascript" },
            });
          case "/route.css":
            return new Response(".cascade-proof { color: red }", {
              headers: { "content-type": "text/css" },
            });
          default:
            return new Response(`${markup}<p class="cascade-proof">Current</p>`, {
              headers: {
                "content-type": "text/html",
                "content-security-policy":
                  "default-src 'self'; style-src 'nonce-allowed' 'nonce-other'",
              },
            });
        }
      },
    });
    try {
      await using chrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
      await chrome.navigate(`http://localhost:${server.port}`);
      const result = await chrome.evaluate(
        `(async () => { const { forgeLoadStylesheet } = await import('/styles.js'); try { await forgeLoadStylesheet('/route.css'); return [document.querySelector('link').nonce, getComputedStyle(document.querySelector('.cascade-proof')).color]; } catch (error) { return error.message; } })()`,
      );
      if (mode === "style" || mode === "different script" || mode === "credentialed SSR")
        expect(result).toEqual(["allowed", "rgb(255, 0, 0)"]);
      else expect(result).toContain("Start stylesheet failed: /route.css");
    } finally {
      server.stop(true);
    }
  },
  10000,
);

test.each(["ssr", "dynamic"])(
  "shared browser stylesheet loader recovers after %s failure",
  async (mode) => {
    let requests = 0;
    let releaseSsrFailure = () => {};
    const ssrFailureReleased = new Promise<void>((resolve) => {
      releaseSsrFailure = resolve;
    });
    const server = Bun.serve({
      port: 0,
      async fetch(request) {
        switch (new URL(request.url).pathname) {
          case "/release-ssr-failure":
            releaseSsrFailure();
            return new Response(null, { status: 204 });
          case "/styles.js":
            return new Response(`${browserStylesheetLoader}\nexport { forgeLoadStylesheet };`, {
              headers: { "content-type": "text/javascript" },
            });
          case "/route.css":
            if (++requests === 1) {
              if (mode === "ssr") await ssrFailureReleased;
              return new Response("missing", {
                status: 404,
                headers: {
                  "cache-control": "no-store",
                  "content-type": "text/plain",
                  "x-content-type-options": "nosniff",
                },
              });
            }
            return new Response(".cascade-proof { color: red }", {
              headers: { "cache-control": "no-store", "content-type": "text/css" },
            });
          default:
            return new Response(
              `${mode === "ssr" ? '<script>window.__forgeSsrStylesheetFailure = new Promise(resolve => document.addEventListener("error", event => { if (event.target.id === "ssr-style") resolve(); }, true)); addEventListener("DOMContentLoaded", () => fetch("/release-ssr-failure"), { once: true });</script><link id="ssr-style" rel="stylesheet" href="/route.css">' : ""}<p class="cascade-proof">Current</p>`,
              { headers: { "content-type": "text/html" } },
            );
        }
      },
    });
    try {
      await using chrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
      await chrome.navigate(`http://localhost:${server.port}`);
      if (mode === "ssr") {
        await chrome.evaluate("window.__forgeSsrStylesheetFailure");
        expect(requests).toBe(1);
        expect(await chrome.evaluate("document.querySelector('link').sheet !== null")).toBe(true);
      } else {
        const failure = await chrome.evaluate(
          `(async () => { const { forgeLoadStylesheet } = await import('/styles.js'); try { await forgeLoadStylesheet('/route.css'); return 'unexpected success'; } catch (error) { return error.message; } })()`,
        );
        expect(failure).toContain("Start stylesheet failed: /route.css");
      }
      await chrome.evaluate(
        `(async () => { const { forgeLoadStylesheet } = await import('/styles.js'); await forgeLoadStylesheet('/route.css'); })()`,
      );
      expect(requests).toBe(2);
      expect(
        await chrome.evaluate("getComputedStyle(document.querySelector('.cascade-proof')).color"),
      ).toBe("rgb(255, 0, 0)");
    } finally {
      server.stop(true);
    }
  },
  30000,
);

test("Flight browser reference retries a failed stylesheet dependency", async () => {
  const modules = createTanStackFlightModules({
    root: import.meta.dir,
    boundaries: [
      {
        id: "route",
        source: "route.tsx",
        artifact: "route.js",
        exports: ["default"],
        deps: { js: [], css: ["/assets/route.css"] },
      },
    ],
  });
  const decoder = modules.source("browser", "virtual:tanstack-rsc-browser-decode");
  const start = decoder.indexOf("const entries =");
  const end =
    decoder.indexOf("globalThis.parcelRequire = hook;") + "globalThis.parcelRequire = hook;".length;
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  let requests = 0;
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      switch (new URL(request.url).pathname) {
        case "/decoder.js":
          return new Response(decoder.slice(start, end), {
            headers: { "content-type": "text/javascript" },
          });
        case "/assets/route.js":
          return new Response("export default 42", {
            headers: { "content-type": "text/javascript" },
          });
        case "/assets/route.css":
          return ++requests === 1
            ? new Response("missing", {
                status: 404,
                headers: {
                  "cache-control": "no-store",
                  "content-type": "text/plain",
                  "x-content-type-options": "nosniff",
                },
              })
            : new Response(".cascade-proof { color: red }", {
                headers: { "cache-control": "no-store", "content-type": "text/css" },
              });
        default:
          return new Response('<p class="cascade-proof">Current</p>', {
            headers: { "content-type": "text/html" },
          });
      }
    },
  });
  try {
    await using chrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
    await chrome.navigate(`http://localhost:${server.port}`);
    const failure = await chrome.evaluate(
      `(async () => { await import('/decoder.js'); try { await parcelRequire.load('forge:route'); return 'unexpected success'; } catch (error) { return error.message; } })()`,
    );
    expect(failure).toContain("Start stylesheet failed: /assets/route.css");
    await chrome.evaluate("parcelRequire.load('forge:route')");
    expect(requests).toBe(2);
    expect(await chrome.evaluate("parcelRequire('forge:route').default")).toBe(42);
    expect(
      await chrome.evaluate("getComputedStyle(document.querySelector('.cascade-proof')).color"),
    ).toBe("rgb(255, 0, 0)");
  } finally {
    server.stop(true);
  }
}, 30000);

test("Chrome loads Flight stylesheet dependencies under nonce-only CSP", async () => {
  const modules = createTanStackFlightModules({
    root: import.meta.dir,
    boundaries: [
      {
        id: "route",
        source: "route.tsx",
        artifact: "route.js",
        exports: ["default"],
        deps: { js: [], css: ["/assets/route.css"] },
      },
    ],
  });
  const decoder = modules.source("browser", "virtual:tanstack-rsc-browser-decode");
  const start = decoder.indexOf("const entries =");
  const end =
    decoder.indexOf("globalThis.parcelRequire = hook;") + "globalThis.parcelRequire = hook;".length;
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      switch (new URL(request.url).pathname) {
        case "/decoder.js":
          return new Response(decoder.slice(start, end), {
            headers: { "content-type": "text/javascript" },
          });
        case "/assets/route.js":
          return new Response("export default 42", {
            headers: { "content-type": "text/javascript" },
          });
        case "/assets/route.css":
          return new Response(".cascade-proof { color: red }", {
            headers: { "content-type": "text/css" },
          });
        default:
          return new Response(
            '<style nonce="allowed"></style><p class="cascade-proof">Current</p>',
            {
              headers: {
                "content-type": "text/html",
                "content-security-policy": "default-src 'self'; style-src 'nonce-allowed'",
              },
            },
          );
      }
    },
  });
  try {
    await using chrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
    await chrome.navigate(`http://localhost:${server.port}`);
    expect(
      await chrome.evaluate(
        `(async () => { await import('/decoder.js'); await parcelRequire.load('forge:route'); return [parcelRequire('forge:route').default, document.querySelector('link').nonce, getComputedStyle(document.querySelector('.cascade-proof')).color]; })()`,
      ),
    ).toEqual([42, "allowed", "rgb(255, 0, 0)"]);
  } finally {
    server.stop(true);
  }
}, 10000);

test("prefetching a shared stylesheet does not change the active cascade", async () => {
  const source = await Bun.file(
    resolve(import.meta.dir, "../../../src/plugins/tanstack-start-build.ts"),
  ).text();
  const start = source.indexOf("function autoRouteStyles(");
  const end = source.indexOf("\ntype MiddlewareSyntax", start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  const generator = new Bun.Transpiler({ loader: "ts" }).transformSync(source.slice(start, end));
  const autoRouteStyles = new Function(
    "browserStylesheetLoader",
    "orderedAutoRouteStyles",
    `${generator}\nreturn autoRouteStyles;`,
  )(browserStylesheetLoader, orderedAutoRouteStyles);
  const styles = autoRouteStyles(
    new Map([
      ["/first", { targets: [], css: [["/a.css"]] }],
      ["/second", { targets: [], css: [["/a.css"]] }],
    ]),
  );
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      switch (new URL(request.url).pathname) {
        case "/styles.js":
          return new Response(styles, { headers: { "content-type": "text/javascript" } });
        case "/a.css":
          return new Response(".cascade-proof { color: rgb(255, 0, 0); }", {
            headers: { "content-type": "text/css" },
          });
        case "/b.css":
          return new Response(".cascade-proof { color: rgb(0, 0, 255); }", {
            headers: { "content-type": "text/css" },
          });
        default:
          return new Response('<!doctype html><div class="cascade-proof">Cascade</div>', {
            headers: { "content-type": "text/html" },
          });
      }
    },
  });
  try {
    await using chrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
    await chrome.navigate(`http://localhost:${server.port}`);
    await chrome.evaluate(`(async () => {
      const { forgeLoadStylesheet } = await import('/styles.js');
      await forgeLoadStylesheet('/a.css', '/first');
    })()`);
    expect(
      await chrome.evaluate("getComputedStyle(document.querySelector('.cascade-proof')).color"),
    ).toBe("rgb(255, 0, 0)");
    await chrome.evaluate(`(async () => {
      const { forgeLoadStylesheet } = await import('/styles.js');
      await forgeLoadStylesheet('/a.css', '/second');
    })()`);
    expect(
      await chrome.evaluate("getComputedStyle(document.querySelector('.cascade-proof')).color"),
    ).toBe("rgb(255, 0, 0)");
    await chrome.evaluate(`(async () => {
      const { forgeLoadStylesheet } = await import('/styles.js');
      await forgeLoadStylesheet('/a.css', '/first');
    })()`);
    expect(
      await chrome.evaluate(`({
      order: [...document.querySelectorAll('link[rel=stylesheet]')].map(link => new URL(link.href).pathname),
      color: getComputedStyle(document.querySelector('.cascade-proof')).color,
    })`),
    ).toEqual({ order: ["/a.css"], color: "rgb(255, 0, 0)" });
  } finally {
    server.stop(true);
  }
}, 30000);

test("loads a replacement stylesheet alongside a stale failed link", async () => {
  const source = await Bun.file(
    resolve(import.meta.dir, "../../../src/plugins/tanstack-start-build.ts"),
  ).text();
  const start = source.indexOf("function autoRouteStyles(");
  const end = source.indexOf("\ntype MiddlewareSyntax", start);
  const generator = new Bun.Transpiler({ loader: "ts" }).transformSync(source.slice(start, end));
  const autoRouteStyles = new Function(
    "browserStylesheetLoader",
    "orderedAutoRouteStyles",
    `${generator}\nreturn autoRouteStyles;`,
  )(browserStylesheetLoader, orderedAutoRouteStyles);
  const styles = autoRouteStyles(new Map([["/route", { targets: [], css: [["/a.css"]] }]]));
  let aRequests = 0;
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      switch (new URL(request.url).pathname) {
        case "/styles.js":
          return new Response(styles, { headers: { "content-type": "text/javascript" } });
        case "/a.css":
          return ++aRequests === 1
            ? new Response("missing", {
                status: 404,
                headers: {
                  "cache-control": "no-store",
                  "content-type": "text/css",
                },
              })
            : new Response(".cascade-proof { color: red }", {
                headers: { "content-type": "text/css" },
              });
        case "/b.css":
          return new Response(".cascade-proof { color: blue }", {
            headers: { "content-type": "text/css" },
          });
        default:
          return new Response(
            '<link rel="stylesheet" href="/a.css"><div class="cascade-proof">Cascade</div>',
            {
              headers: { "content-type": "text/html" },
            },
          );
      }
    },
  });
  try {
    await using chrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
    await chrome.navigate(`http://localhost:${server.port}`);
    await chrome.evaluate(`new Promise(resolve => {
      if (document.readyState === 'complete') resolve();
      else addEventListener('load', resolve, { once: true });
    })`);
    expect(aRequests).toBe(1);
    expect(await chrome.evaluate("document.querySelector('link').sheet !== null")).toBe(true);
    await chrome.evaluate(`(async () => {
      const { forgeLoadStylesheet } = await import('/styles.js');
      await forgeLoadStylesheet('/b.css', '/route');
      await forgeLoadStylesheet('/a.css', '/route');
    })()`);
    expect(aRequests).toBe(2);
    expect(await chrome.evaluate("document.querySelectorAll('link[href=\"/a.css\"]').length")).toBe(
      1,
    );
    expect(
      await chrome.evaluate(`({
      order: [...document.querySelectorAll('link[rel=stylesheet]')].filter(link => link.sheet).map(link => new URL(link.href).pathname),
      color: getComputedStyle(document.querySelector('.cascade-proof')).color,
    })`),
    ).toEqual({ order: ["/a.css", "/b.css"], color: "rgb(0, 0, 255)" });
  } finally {
    server.stop(true);
  }
}, 30000);

test.each([
  "print",
  "script",
  "ambiguous styles",
  "uncredentialed SSR",
  "style",
  "different script",
])(
  "matched route CSS handles %s safely",
  async (mode) => {
    const generated = startRouteCssClient(new Map([["/route", ["/route.css"]]]));
    const start = generated.indexOf("    const routes =");
    const end = generated.indexOf("    hydrateStart().then", start);
    const script = `const useRouterState = () => globalThis.matches; const useLayoutEffect = callback => callback();\n${generated.slice(start, end)}\nexport { load, MatchedStyles };`;
    const server = Bun.serve({
      port: 0,
      fetch(request) {
        switch (new URL(request.url).pathname) {
          case "/styles.js":
            return new Response(script, { headers: { "content-type": "text/javascript" } });
          case "/route.css":
            return new Response(".cascade-proof { color: red }", {
              headers: { "content-type": "text/css" },
            });
          default:
            return new Response(
              `${mode === "print" ? '<link rel="stylesheet" href="/route.css" media="print" nonce="allowed">' : mode === "script" ? '<script nonce="allowed"></script>' : mode === "uncredentialed SSR" ? '<style nonce="allowed"></style><link rel="stylesheet" href="/route.css">' : mode === "style" ? '<style nonce="allowed"></style>' : mode === "different script" ? '<style nonce="allowed"></style><script nonce="other"></script>' : '<style nonce="allowed"></style><style nonce="other"></style>'}<p class="cascade-proof">Current</p>`,
              {
                headers: {
                  "content-type": "text/html",
                  "content-security-policy":
                    "default-src 'self'; style-src 'nonce-allowed' 'nonce-other'",
                },
              },
            );
        }
      },
    });
    try {
      await using chrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
      await chrome.navigate(`http://localhost:${server.port}`);
      const result = await chrome.evaluate(
        `(async () => { const styles = await import('/styles.js'); try { await styles.load('/route.css'); globalThis.matches = [{ routeId: '/route' }]; styles.MatchedStyles({}); return 'loaded'; } catch (error) { return error.message; } })()`,
      );
      if (mode === "print") {
        expect(result).toBe("loaded");
        expect(await chrome.evaluate("document.querySelector('link').media")).toBe("print");
        expect(await chrome.evaluate("document.querySelector('link').nonce")).toBe("allowed");
        expect(
          await chrome.evaluate("getComputedStyle(document.querySelector('.cascade-proof')).color"),
        ).toBe("rgb(0, 0, 0)");
        await chrome.evaluate(
          `(async () => { const styles = await import('/styles.js'); globalThis.matches = []; styles.MatchedStyles({}); globalThis.matches = [{ routeId: '/route' }]; styles.MatchedStyles({}); })()`,
        );
        expect(await chrome.evaluate("document.querySelector('link').media")).toBe("print");
      } else if (mode === "style" || mode === "different script") {
        expect(result).toBe("loaded");
        expect(
          await chrome.evaluate(
            "[document.querySelector('link').nonce, getComputedStyle(document.querySelector('.cascade-proof')).color]",
          ),
        ).toEqual(["allowed", "rgb(255, 0, 0)"]);
      } else {
        expect(result).toContain("Start stylesheet failed: /route.css");
        expect(
          await chrome.evaluate("getComputedStyle(document.querySelector('.cascade-proof')).color"),
        ).toBe("rgb(0, 0, 0)");
      }
    } finally {
      server.stop(true);
    }
  },
  30000,
);

test("preserves print media while prefetching and activating an SSR route stylesheet", async () => {
  const source = await Bun.file(
    resolve(import.meta.dir, "../../../src/plugins/tanstack-start-build.ts"),
  ).text();
  const start = source.indexOf("function autoRouteStyles(");
  const end = source.indexOf("\ntype MiddlewareSyntax", start);
  const generator = new Bun.Transpiler({ loader: "ts" }).transformSync(source.slice(start, end));
  const autoRouteStyles = new Function(
    "browserStylesheetLoader",
    "orderedAutoRouteStyles",
    `${generator}\nreturn autoRouteStyles;`,
  )(browserStylesheetLoader, orderedAutoRouteStyles);
  const styles = autoRouteStyles(new Map([["/route", { targets: [], css: [["/route.css"]] }]]));
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      switch (new URL(request.url).pathname) {
        case "/styles.js":
          return new Response(styles, { headers: { "content-type": "text/javascript" } });
        case "/route.css":
          return new Response(".cascade-proof { color: red }", {
            headers: { "content-type": "text/css" },
          });
        default:
          return new Response(
            '<link rel="stylesheet" href="/route.css" media="print"><p class="cascade-proof">Current</p>',
            { headers: { "content-type": "text/html" } },
          );
      }
    },
  });
  try {
    await using chrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
    await chrome.navigate(`http://localhost:${server.port}`);
    await chrome.evaluate(
      `(async () => { const styles = await import('/styles.js'); await styles.forgePrefetchStylesheet('/route.css'); })()`,
    );
    expect(
      await chrome.evaluate("getComputedStyle(document.querySelector('.cascade-proof')).color"),
    ).toBe("rgb(0, 0, 0)");
    await chrome.evaluate(
      `(async () => { const styles = await import('/styles.js'); await styles.forgeLoadStylesheet('/route.css'); })()`,
    );
    expect(await chrome.evaluate("document.querySelector('link').media")).toBe("print");
    expect(
      await chrome.evaluate("getComputedStyle(document.querySelector('.cascade-proof')).color"),
    ).toBe("rgb(0, 0, 0)");
  } finally {
    server.stop(true);
  }
}, 30000);

test.each(["script", "ambiguous styles", "uncredentialed SSR"])(
  "does not infer a new route stylesheet nonce from %s",
  async (mode) => {
    const source = await Bun.file(
      resolve(import.meta.dir, "../../../src/plugins/tanstack-start-build.ts"),
    ).text();
    const start = source.indexOf("function autoRouteStyles(");
    const end = source.indexOf("\ntype MiddlewareSyntax", start);
    const generator = new Bun.Transpiler({ loader: "ts" }).transformSync(source.slice(start, end));
    const autoRouteStyles = new Function(
      "browserStylesheetLoader",
      "orderedAutoRouteStyles",
      `${generator}\nreturn autoRouteStyles;`,
    )(browserStylesheetLoader, orderedAutoRouteStyles);
    const styles = autoRouteStyles(new Map([["/route", { targets: [], css: [["/route.css"]] }]]));
    const server = Bun.serve({
      port: 0,
      fetch(request) {
        switch (new URL(request.url).pathname) {
          case "/styles.js":
            return new Response(styles, { headers: { "content-type": "text/javascript" } });
          case "/route.css":
            return new Response(".cascade-proof { color: red }", {
              headers: { "content-type": "text/css" },
            });
          default:
            return new Response(
              `${mode === "script" ? '<script nonce="allowed"></script>' : mode === "uncredentialed SSR" ? '<style nonce="allowed"></style><link rel="stylesheet" href="/route.css">' : '<style nonce="allowed"></style><style nonce="other"></style>'}<p class="cascade-proof">Current</p>`,
              {
                headers: {
                  "content-type": "text/html",
                  "content-security-policy":
                    "default-src 'self'; style-src 'nonce-allowed' 'nonce-other'",
                },
              },
            );
        }
      },
    });
    try {
      await using chrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
      await chrome.navigate(`http://localhost:${server.port}`);
      const result = await chrome.evaluate(
        `(async () => { const styles = await import('/styles.js'); try { await styles.forgeLoadStylesheet('/route.css'); return 'unexpected success'; } catch (error) { return error.message; } })()`,
      );
      expect(result).toContain("Start stylesheet failed: /route.css");
      expect(
        await chrome.evaluate("getComputedStyle(document.querySelector('.cascade-proof')).color"),
      ).toBe("rgb(0, 0, 0)");
    } finally {
      server.stop(true);
    }
  },
  30000,
);

test("preserves nonce-only CSP on a newly loaded route stylesheet", async () => {
  const source = await Bun.file(
    resolve(import.meta.dir, "../../../src/plugins/tanstack-start-build.ts"),
  ).text();
  const start = source.indexOf("function autoRouteStyles(");
  const end = source.indexOf("\ntype MiddlewareSyntax", start);
  const generator = new Bun.Transpiler({ loader: "ts" }).transformSync(source.slice(start, end));
  const autoRouteStyles = new Function(
    "browserStylesheetLoader",
    "orderedAutoRouteStyles",
    `${generator}\nreturn autoRouteStyles;`,
  )(browserStylesheetLoader, orderedAutoRouteStyles);
  const styles = autoRouteStyles(new Map([["/route", { targets: [], css: [["/route.css"]] }]]));
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      switch (new URL(request.url).pathname) {
        case "/styles.js":
          return new Response(styles, { headers: { "content-type": "text/javascript" } });
        case "/route.css":
          return new Response(".cascade-proof { color: red }", {
            headers: { "content-type": "text/css" },
          });
        default:
          return new Response(
            '<script nonce="script-nonce"></script><style nonce="route-nonce">.cascade-proof { color: blue }</style><p class="cascade-proof">Current</p>',
            {
              headers: {
                "content-type": "text/html",
                "content-security-policy": "default-src 'self'; style-src 'nonce-route-nonce'",
              },
            },
          );
      }
    },
  });
  try {
    await using chrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
    await chrome.navigate(`http://localhost:${server.port}`);
    await chrome.evaluate(
      `(async () => { const styles = await import('/styles.js'); await styles.forgeLoadStylesheet('/route.css'); })()`,
    );
    expect(await chrome.evaluate("document.querySelector('link').nonce")).toBe("route-nonce");
    expect(
      await chrome.evaluate("getComputedStyle(document.querySelector('.cascade-proof')).color"),
    ).toBe("rgb(255, 0, 0)");
  } finally {
    server.stop(true);
  }
}, 30000);

test("preserves SSR stylesheet security attributes and cascade position", async () => {
  const source = await Bun.file(
    resolve(import.meta.dir, "../../../src/plugins/tanstack-start-build.ts"),
  ).text();
  const start = source.indexOf("function autoRouteStyles(");
  const end = source.indexOf("\ntype MiddlewareSyntax", start);
  const generator = new Bun.Transpiler({ loader: "ts" }).transformSync(source.slice(start, end));
  const autoRouteStyles = new Function(
    "browserStylesheetLoader",
    "orderedAutoRouteStyles",
    `${generator}\nreturn autoRouteStyles;`,
  )(browserStylesheetLoader, orderedAutoRouteStyles);
  const styles = autoRouteStyles(new Map([["/route", { targets: [], css: [["/route.css"]] }]]));
  const css = ".cascade-proof { color: red }";
  const integrity = `sha256-${createHash("sha256").update(css).digest("base64")}`;
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      switch (new URL(request.url).pathname) {
        case "/styles.js":
          return new Response(styles, { headers: { "content-type": "text/javascript" } });
        case "/route.css":
          return new Response(css, {
            headers: { "content-type": "text/css", "cache-control": "no-store" },
          });
        default:
          return new Response(
            `<link rel="stylesheet" href="/route.css" nonce="route-nonce" integrity="${integrity}" crossorigin="anonymous" referrerpolicy="no-referrer"><style nonce="route-nonce">.cascade-proof { color: blue }</style><p class="cascade-proof">SSR</p>`,
            {
              headers: {
                "content-type": "text/html",
                "content-security-policy": "default-src 'self'; style-src 'nonce-route-nonce'",
              },
            },
          );
      }
    },
  });
  try {
    await using chrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
    await chrome.navigate(`http://localhost:${server.port}`);
    expect(
      await chrome.evaluate("getComputedStyle(document.querySelector('.cascade-proof')).color"),
    ).toBe("rgb(0, 0, 255)");
    await chrome.evaluate(
      `(async () => { const styles = await import('/styles.js'); await styles.forgeLoadStylesheet('/route.css'); })()`,
    );
    expect(
      await chrome.evaluate(
        `(() => { const link = document.querySelector('link'); return [link.nonce, link.integrity, link.getAttribute('crossorigin'), link.referrerPolicy, link.nextElementSibling.tagName]; })()`,
      ),
    ).toEqual(["route-nonce", integrity, "anonymous", "no-referrer", "STYLE"]);
    expect(
      await chrome.evaluate("getComputedStyle(document.querySelector('.cascade-proof')).color"),
    ).toBe("rgb(0, 0, 255)");
  } finally {
    server.stop(true);
  }
}, 30000);

test("rejects an SSR replacement that fails integrity without changing the original", async () => {
  const source = await Bun.file(
    resolve(import.meta.dir, "../../../src/plugins/tanstack-start-build.ts"),
  ).text();
  const start = source.indexOf("function autoRouteStyles(");
  const end = source.indexOf("\ntype MiddlewareSyntax", start);
  const generator = new Bun.Transpiler({ loader: "ts" }).transformSync(source.slice(start, end));
  const autoRouteStyles = new Function(
    "browserStylesheetLoader",
    "orderedAutoRouteStyles",
    `${generator}\nreturn autoRouteStyles;`,
  )(browserStylesheetLoader, orderedAutoRouteStyles);
  const styles = autoRouteStyles(new Map([["/route", { targets: [], css: [["/route.css"]] }]]));
  const css = ".cascade-proof { color: red }";
  const integrity = `sha256-${createHash("sha256").update(css).digest("base64")}`;
  let requests = 0;
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      switch (new URL(request.url).pathname) {
        case "/styles.js":
          return new Response(styles, { headers: { "content-type": "text/javascript" } });
        case "/route.css":
          return new Response(++requests === 1 ? css : ".cascade-proof { color: green }", {
            headers: { "content-type": "text/css", "cache-control": "no-store" },
          });
        default:
          return new Response(
            `<link rel="stylesheet" href="/route.css" integrity="${integrity}" crossorigin="anonymous"><p class="cascade-proof">SSR</p>`,
            { headers: { "content-type": "text/html" } },
          );
      }
    },
  });
  try {
    await using chrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
    await chrome.navigate(`http://localhost:${server.port}`);
    await chrome.evaluate("globalThis.originalStylesheet = document.querySelector('link')");
    const result = await chrome.evaluate(
      `(async () => { const styles = await import('/styles.js'); try { await styles.forgePrefetchStylesheet('/route.css'); return 'unexpected success'; } catch (error) { return error.message; } })()`,
    );
    expect(result).toContain("Start stylesheet failed: /route.css");
    expect(requests).toBe(2);
    expect(
      await chrome.evaluate("document.querySelector('link') === globalThis.originalStylesheet"),
    ).toBe(true);
    expect(
      await chrome.evaluate("getComputedStyle(document.querySelector('.cascade-proof')).color"),
    ).toBe("rgb(255, 0, 0)");
  } finally {
    server.stop(true);
  }
}, 30000);

test("preserves the SSR stylesheet nonce when replacing it under CSP", async () => {
  const source = await Bun.file(
    resolve(import.meta.dir, "../../../src/plugins/tanstack-start-build.ts"),
  ).text();
  const start = source.indexOf("function autoRouteStyles(");
  const end = source.indexOf("\ntype MiddlewareSyntax", start);
  const generator = new Bun.Transpiler({ loader: "ts" }).transformSync(source.slice(start, end));
  const autoRouteStyles = new Function(
    "browserStylesheetLoader",
    "orderedAutoRouteStyles",
    `${generator}\nreturn autoRouteStyles;`,
  )(browserStylesheetLoader, orderedAutoRouteStyles);
  const styles = autoRouteStyles(new Map([["/route", { targets: [], css: [["/route.css"]] }]]));
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      switch (new URL(request.url).pathname) {
        case "/styles.js":
          return new Response(styles, { headers: { "content-type": "text/javascript" } });
        case "/route.css":
          return new Response(".cascade-proof { color: red }", {
            headers: { "content-type": "text/css" },
          });
        default:
          return new Response(
            '<link rel="stylesheet" href="/route.css" nonce="route-nonce"><p class="cascade-proof">SSR</p>',
            {
              headers: {
                "content-type": "text/html",
                "content-security-policy": "default-src 'self'; style-src 'nonce-route-nonce'",
              },
            },
          );
      }
    },
  });
  try {
    await using chrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
    await chrome.navigate(`http://localhost:${server.port}`);
    expect(
      await chrome.evaluate("getComputedStyle(document.querySelector('.cascade-proof')).color"),
    ).toBe("rgb(255, 0, 0)");
    await chrome.evaluate(
      `(async () => { const styles = await import('/styles.js'); await styles.forgeLoadStylesheet('/route.css'); })()`,
    );
    expect(await chrome.evaluate("document.querySelector('link').nonce")).toBe("route-nonce");
    expect(
      await chrome.evaluate("getComputedStyle(document.querySelector('.cascade-proof')).color"),
    ).toBe("rgb(255, 0, 0)");
    expect(
      await chrome.evaluate("document.querySelectorAll('link[href=\"/route.css\"]').length"),
    ).toBe(1);
  } finally {
    server.stop(true);
  }
}, 30000);

test("failed SSR replacement does not leak inactive CSS and can recover", async () => {
  const source = await Bun.file(
    resolve(import.meta.dir, "../../../src/plugins/tanstack-start-build.ts"),
  ).text();
  const start = source.indexOf("function autoRouteStyles(");
  const end = source.indexOf("\ntype MiddlewareSyntax", start);
  const generator = new Bun.Transpiler({ loader: "ts" }).transformSync(source.slice(start, end));
  const autoRouteStyles = new Function(
    "browserStylesheetLoader",
    "orderedAutoRouteStyles",
    `${generator}\nreturn autoRouteStyles;`,
  )(browserStylesheetLoader, orderedAutoRouteStyles);
  const styles = autoRouteStyles(new Map([["/route", { targets: [], css: [["/route.css"]] }]]));
  let requests = 0;
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      switch (new URL(request.url).pathname) {
        case "/styles.js":
          return new Response(styles, { headers: { "content-type": "text/javascript" } });
        case "/route.css":
          return ++requests === 2
            ? new Response("missing", {
                status: 404,
                headers: {
                  "cache-control": "no-store",
                  "content-type": "text/plain",
                  "x-content-type-options": "nosniff",
                },
              })
            : new Response(".cascade-proof { color: red }", {
                headers: { "cache-control": "no-store", "content-type": "text/css" },
              });
        default:
          return new Response(
            '<style nonce="route-nonce">.cascade-proof { color: blue }</style><link rel="stylesheet" href="/route.css" nonce="route-nonce"><p class="cascade-proof">SSR</p>',
            {
              headers: {
                "content-type": "text/html",
                "content-security-policy": "default-src 'self'; style-src 'nonce-route-nonce'",
              },
            },
          );
      }
    },
  });
  try {
    await using chrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
    await chrome.navigate(`http://localhost:${server.port}`);
    expect(
      await chrome.evaluate("getComputedStyle(document.querySelector('.cascade-proof')).color"),
    ).toBe("rgb(255, 0, 0)");
    await chrome.evaluate("globalThis.originalStylesheet = document.querySelector('link')");
    const failure = await chrome.evaluate(
      `(async () => { const styles = await import('/styles.js'); try { await styles.forgePrefetchStylesheet('/route.css'); return 'unexpected success'; } catch (error) { return error.message; } })()`,
    );
    expect(failure).toContain("Start stylesheet failed: /route.css");
    expect(
      await chrome.evaluate("document.querySelector('link') === globalThis.originalStylesheet"),
    ).toBe(true);
    expect(
      await chrome.evaluate("getComputedStyle(document.querySelector('.cascade-proof')).color"),
    ).toBe("rgb(255, 0, 0)");
    await chrome.evaluate(
      `(async () => { const styles = await import('/styles.js'); await styles.forgePrefetchStylesheet('/route.css'); })()`,
    );
    expect(
      await chrome.evaluate("getComputedStyle(document.querySelector('.cascade-proof')).color"),
    ).toBe("rgb(255, 0, 0)");
    await chrome.evaluate(
      `(async () => { const styles = await import('/styles.js'); await styles.forgeLoadStylesheet('/route.css'); })()`,
    );
    expect(
      await chrome.evaluate("getComputedStyle(document.querySelector('.cascade-proof')).color"),
    ).toBe("rgb(255, 0, 0)");
    expect(requests).toBe(3);
  } finally {
    server.stop(true);
  }
}, 30000);

test("failed route stylesheet prefetch can be retried without changing the current page", async () => {
  const source = await Bun.file(
    resolve(import.meta.dir, "../../../src/plugins/tanstack-start-build.ts"),
  ).text();
  const start = source.indexOf("function autoRouteStyles(");
  const end = source.indexOf("\ntype MiddlewareSyntax", start);
  const generator = new Bun.Transpiler({ loader: "ts" }).transformSync(source.slice(start, end));
  const autoRouteStyles = new Function(
    "browserStylesheetLoader",
    "orderedAutoRouteStyles",
    `${generator}\nreturn autoRouteStyles;`,
  )(browserStylesheetLoader, orderedAutoRouteStyles);
  const styles = autoRouteStyles(new Map([["/route", { targets: [], css: [["/route.css"]] }]]));
  let requests = 0;
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      switch (new URL(request.url).pathname) {
        case "/styles.js":
          return new Response(styles, { headers: { "content-type": "text/javascript" } });
        case "/route.css":
          return ++requests === 1
            ? new Response("missing", {
                status: 404,
                headers: {
                  "cache-control": "no-store",
                  "content-type": "text/plain",
                  "x-content-type-options": "nosniff",
                },
              })
            : new Response(".cascade-proof { color: red }", {
                headers: { "content-type": "text/css" },
              });
        default:
          return new Response(
            '<style>.cascade-proof { color: blue }</style><p class="cascade-proof">Current</p>',
            { headers: { "content-type": "text/html" } },
          );
      }
    },
  });
  try {
    await using chrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
    await chrome.navigate(`http://localhost:${server.port}`);
    const failure = await chrome.evaluate(
      `(async () => { const styles = await import('/styles.js'); try { await styles.forgePrefetchStylesheet('/route.css'); return 'unexpected success'; } catch (error) { return error.message; } })()`,
    );
    expect(failure).toContain("Start stylesheet failed: /route.css");
    expect(
      await chrome.evaluate("getComputedStyle(document.querySelector('.cascade-proof')).color"),
    ).toBe("rgb(0, 0, 255)");
    await chrome.evaluate(
      `(async () => { const styles = await import('/styles.js'); await styles.forgePrefetchStylesheet('/route.css'); })()`,
    );
    expect(requests).toBe(2);
    expect(
      await chrome.evaluate("document.querySelectorAll('link[href=\"/route.css\"]').length"),
    ).toBe(1);
    expect(
      await chrome.evaluate("getComputedStyle(document.querySelector('.cascade-proof')).color"),
    ).toBe("rgb(0, 0, 255)");
  } finally {
    server.stop(true);
  }
}, 30000);

test("accepts ordered per-group CSS without mixing route assets", () => {
  const file = join(import.meta.dir, "src/routes/index.tsx");
  const source = `import { createFileRoute } from "@tanstack/react-router";
function View() { return null; }
function ErrorView() { return null; }
export const Route = createFileRoute("/")({
  codeSplitGroupings: [["component"], ["errorComponent"]],
  component: View, errorComponent: ErrorView,
});`;
  const result = importedRouteComponent(import.meta.dir, { local: true })(file, "/", source, [
    ["/first.css", "/common.css"],
    ["/second.css", "/common.css"],
  ]);
  expect(result!.groups.map(({ css }) => css)).toEqual([
    ["/first.css", "/common.css"],
    ["/second.css", "/common.css"],
  ]);
  expect(result!.contents.indexOf('"/first.css"')).toBeLessThan(
    result!.contents.indexOf('"/common.css"'),
  );
  expect(result!.contents.indexOf('"/second.css"')).toBeGreaterThan(
    result!.contents.indexOf('"/common.css"'),
  );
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
    expect(result?.groups[1]?.virtualContents).toContain("function ErrorView()");
    await Bun.write(file, result!.contents);
    for (const group of result!.groups) await Bun.write(group.target, group.virtualContents);
    const route = await import(pathToFileURL(file).href);
    expect(await route.Route.options.loader()).toBe("loader-group-proof");
    await route.Route.options.component.preload();
    await route.Route.options.errorComponent.preload();
    const boundary = await import(pathToFileURL(result!.groups[1]!.target).href);
    expect(boundary.errorComponent()).toBe("eager-boundary-proof");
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

test("keeps all groups eager when a later group is unsupported or collides", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-group-fallback-"));
  try {
    const file = join(root, "route.tsx");
    const source = `import { createFileRoute } from "@tanstack/react-router";
function View() { return null; }
function ErrorView() { return null; }
export const Route = createFileRoute("/")({
  codeSplitGroupings: [["component"], ["errorComponent"]],
  component: View, errorComponent: ErrorView,
});`;
    const transform = importedRouteComponent(import.meta.dir, { local: true });
    expect(
      transform(
        file,
        "/",
        source.replace("errorComponent: ErrorView", "errorComponent: () => null"),
      ),
    ).toBeUndefined();
    const result = transform(file, "/", source);
    expect(result!.groups).toHaveLength(2);
    await Bun.write(result!.groups[1]!.target, "existing");
    expect(transform(file, "/", source)).toBeUndefined();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("honors explicit pending groups and rejects unsafe default groups", () => {
  const file = join(import.meta.dir, "src/routes/index.tsx");
  const transform = importedRouteComponent(import.meta.dir, { local: true });
  const source = `import { createFileRoute } from "@tanstack/react-router";
function View() { return null; }
function PendingView() { return null; }
function ErrorView() { return null; }
export const Route = createFileRoute("/")({ component: View, pendingComponent: PendingView, errorComponent: ErrorView });`;
  expect(
    transform(file, "/", source.replace("errorComponent: ErrorView", "errorComponent: () => null")),
  ).toBeUndefined();
  const explicit = source.replace(
    "component: View, pendingComponent: PendingView, errorComponent: ErrorView",
    'codeSplitGroupings: [["pendingComponent", "component"]], component: View, pendingComponent: PendingView, errorComponent: ErrorView',
  );
  const result = transform(file, "/", explicit);
  expect(result?.groups.map(({ names }) => names)).toEqual([["component", "pendingComponent"]]);
  expect(result!.contents).toContain("function ErrorView()");
  expect(
    transform(
      file,
      "/",
      source.replace("component: View,", "codeSplitGroupings: [], component: View,"),
    ),
  ).toBeUndefined();
});

test.each([false, true])(
  "builds explicit split groups with route CSS (multiple: %s)",
  async (multiple) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-auto-group-build-"));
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
            '<body><Ready /><Link to="/" preload={false}>Home</Link><Link to="/reports" preload={false}>Reports</Link><Link to="/reports" search={{ fail: true }} preload={false}>Fail</Link>',
          )}
function Ready() { useEffect(() => { document.body.dataset.ready = 'true'; }, []); return null; }`,
      );
      await Bun.write(join(root, "src/group.css"), ".group-report { color: rgb(91, 23, 45); }");
      await Bun.write(
        join(root, "src/group-override.css"),
        ".group-report { color: rgb(17, 83, 149); }",
      );
      await Bun.write(
        join(root, "src/routes/reports.tsx"),
        `import { createFileRoute } from "@tanstack/react-router";
import "../group.css";
import "../group-override.css";
async function load({ deps }) {
  globalThis.__forgeGroupLoaderCalled = (globalThis.__forgeGroupLoaderCalled ?? 0) + 1;
  if (deps.fail) {
    if (typeof document !== "undefined") await new Promise(resolve => { globalThis.__releaseGroupLoader = resolve; });
    throw new Error("loader failed");
  }
  return "group-loader-proof";
}
function View() { return <h1 className="group-report">group-view-proof:{Route.useLoaderData()}</h1>; }
function Pending() { return <p className="group-report">group-pending-proof</p>; }
function Boundary() { return <p className="group-report">group-error-proof</p>; }
export const Route = createFileRoute("/reports")({
  codeSplitGroupings: ${multiple ? '[["loader", "component"], ["errorComponent", "pendingComponent"]]' : '[["loader", "component"]]'},
  validateSearch: search => ({ fail: search.fail === true }), loaderDeps: ({ search }) => search,
  pendingMs: 20, pendingMinMs: 20, loader: load, component: View,
  ${multiple ? "errorComponent: Boundary, pendingComponent: Pending," : ""}
});`,
      );
      const { serverEntry } = await buildTanStackStart({
        root,
        outdir: "dist",
        autoSplitRouteComponents: true,
      });
      const assetDir = join(root, "dist/public/_forge/start");
      const assets = await Promise.all(
        (await readdir(assetDir)).sort()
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
      const boundary = assets.find(({ text }) => text.includes("group-error-proof"));
      if (multiple) {
        expect(boundary).toBeDefined();
        expect(boundary!.url).not.toBe(entry.url);
        expect(boundary!.text).toContain("group-pending-proof");
      }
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
        if (boundary) {
          expect(home).not.toContain(boundary.url);
          const preloads = [...report.matchAll(/rel="modulepreload" href="([^"]+)"/g)].map(
            ([, href]) => href,
          );
          expect(preloads.indexOf(boundary.url)).toBeGreaterThan(preloads.indexOf(entry.url));
          expect(new Set(preloads).size).toBe(preloads.length);
          expect(report.split(`rel="stylesheet" href="${style.url}"`)).toHaveLength(2);
          const failure = await (await fetch(`${origin}/reports?fail=true`)).text();
          expect(failure).toContain('class="group-report">group-error-proof');
        }
        requests.length = 0;
        await using chrome = new Bun.WebView({
          backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false },
        });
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
        if (boundary) expect(requests).not.toContain(boundary.url);
        expect(await chrome.evaluate("globalThis.__forgeGroupLoaderCalled ?? 0")).toBe(0);
        const timeOrigin = await chrome.evaluate("performance.timeOrigin");
        await chrome.click('a:not([href*="?"])[href^="/reports"]');
        await waitFor(
          `(() => { const element = document.querySelector('.group-report'); return element?.textContent === 'group-view-proof:group-loader-proof' && getComputedStyle(element).color === 'rgb(17, 83, 149)'; })()`,
        );
        expect(await chrome.evaluate("performance.timeOrigin")).toBe(timeOrigin);
        expect(await chrome.evaluate("globalThis.__forgeGroupLoaderCalled")).toBe(1);
        expect(requests).toContain(entry.url);
        expect(requests).toContain(style.url);
        if (boundary) {
          await chrome.click('a[href="/"]');
          await waitFor("location.pathname === '/' && !document.querySelector('.group-report')");
          await chrome.click('a[href^="/reports?"]');
          await waitFor(`(() => {
          const element = document.querySelector('.group-report');
          return element?.textContent === 'group-pending-proof' &&
            getComputedStyle(element).color === 'rgb(17, 83, 149)' &&
            typeof globalThis.__releaseGroupLoader === 'function';
        })()`);
          await chrome.evaluate("globalThis.__releaseGroupLoader()");
          await waitFor(
            "document.querySelector('.group-report')?.textContent === 'group-error-proof'",
          );
          expect(await chrome.evaluate("performance.timeOrigin")).toBe(timeOrigin);
          expect(await chrome.evaluate("globalThis.__forgeGroupLoaderCalled")).toBe(2);
          expect(requests).toContain(boundary.url);
          expect(
            await chrome.evaluate(
              `getComputedStyle(document.querySelector('.group-report')).color`,
            ),
          ).toBe("rgb(17, 83, 149)");
          expect(
            await chrome.evaluate(`document.querySelectorAll('link[href="${style.url}"]').length`),
          ).toBe(1);

          await using reverseChrome = new Bun.WebView({
            backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false },
          });
          await reverseChrome.navigate(origin);
          const waitForReverse = (condition: string) =>
            reverseChrome.evaluate(`new Promise((resolve, reject) => {
              const deadline = performance.now() + 5000;
              function check() { if (${condition}) return resolve(true); if (performance.now() > deadline) return reject(new Error('Browser condition did not settle')); requestAnimationFrame(check); }
              check();
            })`);
          await waitForReverse("document.body.dataset.ready === 'true'");
          const reverseTimeOrigin = await reverseChrome.evaluate("performance.timeOrigin");
          await reverseChrome.click('a[href^="/reports?"]');
          await waitForReverse(`(() => {
            const element = document.querySelector('.group-report');
            return element?.textContent === 'group-pending-proof' &&
              getComputedStyle(element).color === 'rgb(17, 83, 149)' &&
              typeof globalThis.__releaseGroupLoader === 'function';
          })()`);
          await reverseChrome.evaluate("globalThis.__releaseGroupLoader()");
          await waitForReverse(
            "document.querySelector('.group-report')?.textContent === 'group-error-proof'",
          );
          await reverseChrome.click('a:not([href*="?"])[href^="/reports"]');
          await waitForReverse(`(() => {
            const element = document.querySelector('.group-report');
            return element?.textContent === 'group-view-proof:group-loader-proof' &&
              getComputedStyle(element).color === 'rgb(17, 83, 149)';
          })()`);
          expect(await reverseChrome.evaluate("performance.timeOrigin")).toBe(reverseTimeOrigin);
          expect(
            await reverseChrome.evaluate(
              `document.querySelectorAll('link[href="${style.url}"]').length`,
            ),
          ).toBe(1);
        }
      } finally {
        server.stop(true);
      }
      if (boundary) {
        const rebuild = async (outdir: string) => {
          const { serverEntry } = await buildTanStackStart({
            root,
            outdir,
            autoSplitRouteComponents: true,
          });
          const { default: handler } = await import(pathToFileURL(serverEntry).href);
          const server = Bun.serve({ port: 0, fetch: (request) => handler.fetch(request) });
          try {
            const response = await fetch(`http://localhost:${server.port}/reports`);
            expect(response.status).toBe(200);
            return await response.text();
          } finally {
            server.stop(true);
          }
        };
        const rebuilt = await rebuild("rebuilt");
        for (const asset of [entry, boundary, style]) expect(rebuilt).toContain(asset.url);

        const routeFile = join(root, "src/routes/reports.tsx");
        const split = importedRouteComponent(root, { local: true })(
          routeFile,
          "/reports",
          await Bun.file(routeFile).text(),
        );
        await Bun.write(
          split!.groups[1]!.target,
          "throw new Error('colliding target was loaded');",
        );
        const eager = await rebuild("collision");
        expect(eager).toContain("group-view-proof:");
        expect(eager).toContain("group-loader-proof");
        expect(eager).not.toContain(entry.url);
        expect(eager).not.toContain(boundary.url);
      }
    } finally {
      delete (globalThis as Record<string, unknown>).__forgeGroupLoaderCalled;
      await rm(root, { recursive: true, force: true });
    }
  },
  60000,
);

test("renders a deferred local component in SSR and Chrome without a Start build", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-pure-runtime-"));
  try {
    const file = join(root, "route.ts");
    const source = `import { createFileRoute } from "@tanstack/react-router";
function View() { return "lazy-import-runtime-proof"; }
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
    }: {
      renderToString(element: unknown): string;
    } = require("react-dom/server");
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
      await using chrome = new Bun.WebView({
        backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false },
      });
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
    const transformed = importedRouteComponent(import.meta.dir, {
      local: true,
    })(file, "/", source);
    expect(transformed).toBeUndefined();
    await Bun.write(file, source);
    const route = await import(pathToFileURL(file).href);
    const require = createRequire(join(import.meta.dir, "package.json"));
    const { createElement }: { createElement(component: unknown): unknown } = require("react");
    const {
      renderToString,
    }: {
      renderToString(element: unknown): string;
    } = require("react-dom/server");
    expect((globalThis as Record<string, unknown>).__forgeAutoRuntimeEffect).toBe(1);
    expect(route.Route.options.component.preload).toBeUndefined();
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
        backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false },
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

const runtimeBindingCases = [
  ["enum", 'enum Status { Ready = "ready" }', "Status.Ready", "ready"],
  ["namespace", 'namespace Status { export const Ready = "ready"; }', "Status.Ready", "ready"],
  ["identity", "", "String(Route.options.component === View)", "true"],
] as const;

test.each(runtimeBindingCases)(
  "keeps %s route component behavior safe in the compiler",
  (_, declaration, expression) => {
    const file = join(import.meta.dir, "src/routes/index.tsx");
    const transform = importedRouteComponent(import.meta.dir, { local: true });
    const source = `import { createFileRoute } from "@tanstack/react-router";
${declaration}
const View = () => ${expression};
export const Route = createFileRoute("/")({ component: View });`;
    expect(transform(file, "/", source)).toBeUndefined();
  },
);

test("keeps exported runtime declarations and indirect route identity access eager", () => {
  const file = join(import.meta.dir, "src/routes/index.tsx");
  const transform = importedRouteComponent(import.meta.dir, { local: true });
  for (const [declaration, expression] of [
    ['export enum Status { Ready = "ready" }', "Status.Ready"],
    ['export namespace Status { export const Ready = "ready"; }', "Status.Ready"],
    ["", 'Route["options"].component === View'],
    ["const getOptions = () => Route.options;", "getOptions().component === View"],
    ["const getRoute = () => Route;", "getRoute().options.component === View"],
  ]) {
    const source = `import { createFileRoute } from "@tanstack/react-router";
${declaration}
const View = () => ${expression};
export const Route = createFileRoute("/")({ component: View });`;
    expect(transform(file, "/", source)).toBeUndefined();
  }
});

test.each([
  ["generic parameters", "const View = <Value,>(value: Value) => value;"],
  [
    "local interface",
    "function View() { interface Shape { value: string }; return null as Shape | null; }",
  ],
  [
    "type query",
    "function View() { type Environment = typeof globalThis; return null as Environment | null; }",
  ],
  [
    "type assertions",
    'function View() { type Shape = { value: string }; return ({ value: "ok" } as Shape) satisfies Shape; }',
  ],
] as const)("splits type-only %s without treating types as globals", (_, declaration) => {
  const file = join(import.meta.dir, "src/routes/index.tsx");
  const source = `import { createFileRoute } from "@tanstack/react-router";
${declaration}
export const Route = createFileRoute("/")({ component: View });`;
  const result = importedRouteComponent(import.meta.dir, { local: true })(file, "/", source);
  expect(result).toBeDefined();
  expect(() =>
    new Bun.Transpiler({ loader: "tsx" }).transformSync(result!.virtualContents),
  ).not.toThrow();
});

test.each([
  ["route-local global", "", 'globalThis.router.routesById["/"].options.component.name'],
  [
    "route-local global alias",
    "const env = globalThis;",
    'env.router.routesById["/"].options.component.name',
  ],
  [
    "route-level import equals",
    'import route = require("./index");',
    "route.Route.options.component.name",
  ],
  ["global in as expression", "", "(globalThis as any).router"],
  ["global in satisfies expression", "", "(globalThis satisfies unknown).router"],
  ["global alias in as expression", "const env = globalThis as any;", "env.router"],
  ["import equals in as expression", 'import route = require("./index");', "(route as any).Route"],
  [
    "route-local function constructor",
    "",
    '(() => {}).constructor("return globalThis")().router.routesById["/"].options.component.name',
  ],
  ["computed constructor", "", '(() => {})["con" + "structor"]("return globalThis")().router'],
  [
    "destructured constructor",
    "const { constructor: getFunction } = () => {};",
    'getFunction("return globalThis")().router',
  ],
  [
    "reflected constructor",
    "",
    'Reflect.get(() => {}, "constructor")("return globalThis")().router',
  ],
  [
    "dynamic self import",
    "",
    'import("./index").then(route => route.Route.options.component.name)',
  ],
] as const)("keeps %s identity observation eager", (_, declaration, expression) => {
  const file = join(import.meta.dir, "src/routes/index.tsx");
  const source = `import { createFileRoute } from "@tanstack/react-router";
${declaration}
function View() { return ${expression}; }
export const Route = createFileRoute("/")({ component: View });`;
  expect(
    importedRouteComponent(import.meta.dir, { local: true })(file, "/", source),
  ).toBeUndefined();
});

test.each(["||=", "&&=", "??=", "+=", "-="] as const)(
  "keeps global property %s assignment reads eager",
  (operator) => {
    const file = join(import.meta.dir, "src/routes/index.tsx");
    const source = `import { createFileRoute } from "@tanstack/react-router";
function View() { return (globalThis.router ${operator} {}).routesById["/"].options.component.name; }
export const Route = createFileRoute("/")({ component: View });`;
    expect(
      importedRouteComponent(import.meta.dir, { local: true })(file, "/", source),
    ).toBeUndefined();
  },
);

test("still splits a plain global property assignment with TypeScript types", () => {
  const file = join(import.meta.dir, "src/routes/index.tsx");
  const source = `import { createFileRoute } from "@tanstack/react-router";
function View(): typeof globalThis { globalThis.result = 1; return null; }
export const Route = createFileRoute("/")({ component: View });`;
  expect(importedRouteComponent(import.meta.dir, { local: true })(file, "/", source)).toBeDefined();
});

test("keeps global reads in a plain assignment and TypeScript assertions eager", () => {
  const file = join(import.meta.dir, "src/routes/index.tsx");
  const source = `import { createFileRoute } from "@tanstack/react-router";
function View(): typeof globalThis { return globalThis.result = (globalThis.router as any).routesById["/"].options.component.name; }
export const Route = createFileRoute("/")({ component: View });`;
  expect(
    importedRouteComponent(import.meta.dir, { local: true })(file, "/", source),
  ).toBeUndefined();
});

test("splits a route closure with shadowed global names", () => {
  const file = join(import.meta.dir, "src/routes/index.tsx");
  const source = `import { createFileRoute } from "@tanstack/react-router";
function View() { const globalThis = { router: "local" }; const Reflect = { get: () => globalThis.router }; return Reflect.get(); }
export const Route = createFileRoute("/")({ component: View });`;
  expect(importedRouteComponent(import.meta.dir, { local: true })(file, "/", source)).toBeDefined();
});

test("splits a grouped loader with existing global counter and typeof checks", () => {
  const file = join(import.meta.dir, "src/routes/index.tsx");
  const source = `import { createFileRoute } from "@tanstack/react-router";
async function load() {
  globalThis.calls = (globalThis.calls ?? 0) + 1;
  if (typeof document !== "undefined") await new Promise(resolve => { globalThis.release = resolve; });
}
function View() { return null; }
export const Route = createFileRoute("/")({ codeSplitGroupings: [["loader", "component"]], loader: load, component: View });`;
  expect(importedRouteComponent(import.meta.dir, { local: true })(file, "/", source)).toBeDefined();
});

test("keeps a helper using a function constructor to observe identity eager", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-constructor-identity-"));
  try {
    const file = join(root, "route.tsx");
    await Bun.write(
      join(root, "helper.ts"),
      'export function getLabel() { return (() => {}).constructor("return globalThis")().router.routesById["/"].options.component.name; }',
    );
    const source = `import { createFileRoute } from "@tanstack/react-router";
import { getLabel } from "./helper";
function View() { return getLabel(); }
export const Route = createFileRoute("/")({ component: View });`;
    expect(
      importedRouteComponent(import.meta.dir, { local: true })(file, "/", source),
    ).toBeUndefined();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("keeps route-observing dependencies eager while splitting independent imports", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-dependency-identity-"));
  try {
    const file = join(root, "route.tsx");
    const transform = importedRouteComponent(import.meta.dir, { local: true });
    const source = `import { createFileRoute } from "@tanstack/react-router";
import { getLabel } from "./helper";
function View() { return getLabel(); }
export const Route = createFileRoute("/")({ component: View });`;
    await Bun.write(join(root, "helper.ts"), 'export { getLabel } from "./inner";');
    await Bun.write(join(root, "inner.ts"), 'export function getLabel() { return "safe"; }');
    expect(transform(file, "/", source)).toBeDefined();
    await Bun.write(
      join(root, "inner.ts"),
      'const globalThis = { value: "safe" }; export function getLabel() { return globalThis.value; }',
    );
    expect(transform(file, "/", source)).toBeDefined();
    await Bun.write(
      join(root, "inner.ts"),
      'const value = { globalThis: "safe" }; export function getLabel() { return value.globalThis; }',
    );
    expect(transform(file, "/", source)).toBeDefined();
    await Bun.write(
      join(root, "inner.ts"),
      "export function getLabel() { return [undefined, NaN, Infinity]; }",
    );
    expect(transform(file, "/", source)).toBeDefined();
    for (const name of [
      "globalThis",
      "window",
      "document",
      "self",
      "global",
      "top",
      "parent",
      "frames",
      "router",
      "applicationGlobal",
    ]) {
      await Bun.write(
        join(root, "inner.ts"),
        `export default ${name}; export function getLabel() { return "safe"; }`,
      );
      expect(transform(file, "/", source)).toBeUndefined();
      await Bun.write(
        join(root, "inner.ts"),
        `${name}; export function getLabel() { return "safe"; }`,
      );
      expect(transform(file, "/", source)).toBeUndefined();
    }
    await Bun.write(
      join(root, "inner.ts"),
      'namespace Values { export const value = "safe"; } import value = Values.value; export function getLabel() { return value; }',
    );
    expect(transform(file, "/", source)).toBeUndefined();
    await Bun.write(
      join(root, "inner.ts"),
      'import { Route } from "./route"; export function getLabel() { return Route.options.component.name; }',
    );
    expect(transform(file, "/", source)).toBeUndefined();
    await Bun.write(join(root, "helper.ts"), 'export { getLabel } from "./missing";');
    expect(transform(file, "/", source)).toBeUndefined();
    await Bun.write(
      join(root, "helper.ts"),
      'export function getLabel() { return globalThis.router.routesById["/"].options.component.name; }',
    );
    expect(transform(file, "/", source)).toBeUndefined();
    const routerSource = `import { createFileRoute, useRouter } from "@tanstack/react-router";
function View() { return useRouter().routesById["/"].options.component.name; }
export const Route = createFileRoute("/")({ component: View });`;
    expect(transform(file, "/", routerSource)).toBeUndefined();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

const indirectIdentityCases = [
  ["route-local global", "", "", 'globalThis.router.routesById["/reports"].options.component.name'],
  [
    "route-local logical assignment",
    "",
    "",
    '(globalThis.router ||= {}).routesById["/reports"].options.component.name',
  ],
  [
    "route-level TypeScript import equals",
    "",
    'import route = require("./reports");',
    "route.Route.options.component.name",
  ],
  [
    "helper function constructor",
    'export function componentName() { return (() => {}).constructor("return globalThis")().router.routesById["/reports"].options.component.name; }',
    'import { componentName } from "../identity";',
    "componentName()",
  ],
  [
    "TypeScript import equals",
    'import route = require("./routes/reports"); export function componentName() { return route.Route.options.component.name; }',
    'import { componentName } from "../identity";',
    "componentName()",
  ],
  [
    "exported global alias",
    "export default globalThis;",
    'import env from "../identity";',
    'env.router.routesById["/reports"].options.component.name',
  ],
] as const;

test.each(indirectIdentityCases)(
  "keeps %s dependency eager in the transform",
  async (_, helper, imported, expression) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-auto-indirect-transform-"));
    try {
      const file = join(root, "routes/reports.tsx");
      await Bun.write(join(root, "identity.ts"), helper);
      const source = `import { createFileRoute } from "@tanstack/react-router";
${imported}
function View() { return ${expression}; }
export const Route = createFileRoute("/reports")({ component: View });`;
      expect(
        importedRouteComponent(import.meta.dir, { local: true })(file, "/reports", source),
      ).toBeUndefined();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

test.each(indirectIdentityCases)(
  "preserves %s dependency identity in SSR and Chrome hydration",
  async (_, helper, imported, expression) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-auto-indirect-runtime-"));
    const previousRouter = Object.getOwnPropertyDescriptor(globalThis, "router");
    try {
      await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
      await Bun.write(join(root, "package.json"), '{"type":"module"}');
      await Bun.write(join(root, "src/identity.ts"), helper);
      await Bun.write(
        join(root, "src/router.tsx"),
        `import { createRouter } from "@tanstack/react-router";
import { routeTree } from "virtual:tanstack-route-tree";
export function getRouter() { return globalThis.router = createRouter({ routeTree }); }`,
      );
      await Bun.write(
        join(root, "src/routes/reports.tsx"),
        `import { useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
${imported}
function View() { useEffect(() => { globalThis.indirectHydrated = true; }, []); return <h1 id="indirect-identity">{String(${expression})}</h1>; }
export const Route = createFileRoute("/reports")({ component: View });`,
      );
      const { serverEntry } = await buildTanStackStart({
        root,
        outdir: "dist",
        autoSplitRouteComponents: true,
      });
      const { default: handler } = await import(pathToFileURL(serverEntry).href);
      const server = Bun.serve({ port: 0, fetch: (request) => handler.fetch(request) });
      try {
        const url = `http://localhost:${server.port}/reports`;
        const html = await (await fetch(url)).text();
        await using chrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
        await chrome.navigate(url);
        const identity = await chrome.evaluate(`new Promise((resolve, reject) => {
          const deadline = performance.now() + 5000;
          function check() {
            if (globalThis.indirectHydrated === true) return resolve(document.querySelector('#indirect-identity')?.textContent);
            if (performance.now() > deadline) return reject(new Error('Hydration did not settle: ' + document.body.innerHTML));
            requestAnimationFrame(check);
          }
          check();
        })`);
        expect(html).toContain('<h1 id="indirect-identity">View</h1>');
        expect(identity).toBe("View");
      } finally {
        server.stop(true);
      }
    } finally {
      if (previousRouter) Object.defineProperty(globalThis, "router", previousRouter);
      else delete (globalThis as Record<string, unknown>).router;
      await rm(root, { recursive: true, force: true });
    }
  },
  60000,
);

test("preserves imported helper component identity through SSR and Chrome hydration", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-helper-identity-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(
      join(root, "src/identity.ts"),
      'import { Route } from "./routes/reports"; export function sameComponent(view) { return Route.options.component === view; }',
    );
    await Bun.write(
      join(root, "src/routes/reports.tsx"),
      `import { useEffect } from "react";
    import { createFileRoute } from "@tanstack/react-router";
import { sameComponent } from "../identity";
    function View() { useEffect(() => { document.body.dataset.identityHydrated = 'true'; }, []); return <h1 id="helper-identity">{String(sameComponent(View))}</h1>; }
export const Route = createFileRoute("/reports")({ component: View });`,
    );
    const { serverEntry } = await buildTanStackStart({
      root,
      outdir: "dist",
      autoSplitRouteComponents: true,
    });
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const server = Bun.serve({ port: 0, fetch: (request) => handler.fetch(request) });
    try {
      const url = `http://localhost:${server.port}/reports`;
      const html = await (await fetch(url)).text();
      expect(html).toContain('<h1 id="helper-identity">true</h1>');
      await using chrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
      await chrome.navigate(url);
      const identity = await chrome.evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 5000;
        function check() {
          if (document.body.dataset.identityHydrated === 'true') return resolve(document.querySelector('#helper-identity')?.textContent);
          if (performance.now() > deadline) return reject(new Error('Hydration did not settle: ' + document.body.innerHTML));
          requestAnimationFrame(check);
        }
        check();
      })`);
      expect(identity).toBe("true");
    } finally {
      server.stop(true);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 60000);

test("still splits route components using loader hooks", () => {
  const file = join(import.meta.dir, "src/routes/index.tsx");
  const transform = importedRouteComponent(import.meta.dir, { local: true });
  const ordinary = `import { createFileRoute } from "@tanstack/react-router";
const View = () => Route.useLoaderData();
export const Route = createFileRoute("/")({ loader: () => "ready", component: View });`;
  expect(transform(file, "/", ordinary)).toBeDefined();
});

test("still splits multiple groups when a component uses a route hook", () => {
  const file = join(import.meta.dir, "src/routes/index.tsx");
  const source = `import { createFileRoute } from "@tanstack/react-router";
const View = () => Route.useLoaderData();
const Boundary = () => null;
export const Route = createFileRoute("/")({
  codeSplitGroupings: [["component"], ["errorComponent"]],
  component: View, errorComponent: Boundary,
});`;
  expect(
    importedRouteComponent(import.meta.dir, { local: true })(file, "/", source)?.groups,
  ).toHaveLength(2);
});

test.each(runtimeBindingCases)(
  "preserves %s route component behavior in SSR and Chrome navigation",
  async (_, declaration, expression, expected) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-auto-runtime-"));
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
        `import { createFileRoute } from "@tanstack/react-router";
${declaration}
const View = () => <h1 id="runtime-proof">{${expression}}</h1>;
export const Route = createFileRoute("/reports")({ component: View });`,
      );
      const { serverEntry } = await buildTanStackStart({
        root,
        outdir: "dist",
        autoSplitRouteComponents: true,
      });
      const { default: handler } = await import(pathToFileURL(serverEntry).href);
      const server = Bun.serve({ port: 0, fetch: (request) => handler.fetch(request) });
      try {
        const origin = `http://localhost:${server.port}`;
        const html = await (await fetch(`${origin}/reports`)).text();
        expect(html).toContain(`<h1 id="runtime-proof">${expected}</h1>`);
        await using chrome = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
        await chrome.navigate(origin);
        const waitFor = (condition: string) =>
          chrome.evaluate(`new Promise((resolve, reject) => {
            const deadline = performance.now() + 5000;
            function check() { if (${condition}) return resolve(true); if (performance.now() > deadline) return reject(new Error('Browser condition did not settle: ' + document.body.innerHTML)); requestAnimationFrame(check); }
            check();
          })`);
        await waitFor("document.body.dataset.ready === 'true'");
        const timeOrigin = await chrome.evaluate("performance.timeOrigin");
        await chrome.click('a[href="/reports"]');
        await waitFor(
          `document.querySelector('#runtime-proof')?.textContent === ${JSON.stringify(expected)}`,
        );
        expect(await chrome.evaluate("performance.timeOrigin")).toBe(timeOrigin);
      } finally {
        server.stop(true);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  60000,
);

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

test("uses upstream default groups while keeping pending eager and shared identity intact", async () => {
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
    expect(result?.groups.map(({ names }) => names)).toEqual([
      ["component"],
      ["errorComponent"],
      ["notFoundComponent"],
    ]);
    expect(result!.contents).toContain("function PendingView()");
    await Bun.write(file, result!.contents);
    for (const group of result!.groups) await Bun.write(group.target, group.virtualContents);
    const route = await import(pathToFileURL(file).href);
    const shared = route.Route.options.loader();
    expect(route.Route.options.pendingComponent()).toBe(shared);
    expect(route.Route.options.pendingComponent.preload).toBeUndefined();
    for (const group of result!.groups) {
      const property = group.names[0]!;
      const entry = await import(pathToFileURL(group.target).href);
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

test("styles default-group pending at first visibility while route CSS is delayed", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-boundaries-build-"));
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
          '<body><Ready /><span id="boundary-probe" className="boundary">Probe</span><Link to="/" preload={false}>Home</Link><Link to="/cases/$case" params={{case: "error"}} preload={false}>Error</Link><Link to="/cases/$case" params={{case: "missing"}} preload={false}>Missing</Link><Link to="/cases/$case" params={{case: "pending"}} preload={false}>Pending</Link>',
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
      (await readdir(assetDir)).sort()
        .filter((name) => /\.(?:js|css)$/.test(name))
        .map(async (name) => ({
          url: `/_forge/start/${name}`,
          text: await Bun.file(join(assetDir, name)).text(),
        })),
    );
    const entry = assets.find(({ text }) => text.includes("boundary-main"))!;
    const errorEntry = assets.find(({ text }) => text.includes("boundary-error"))!;
    const missingEntry = assets.find(({ text }) => text.includes("boundary-missing"))!;
    const pendingEntry = assets.find(({ text }) => text.includes("boundary-pending"))!;
    const style = assets.find(({ text }) => text.includes(".boundary"))!;
    expect(entry).toBeDefined();
    expect(errorEntry).toBeDefined();
    expect(missingEntry).toBeDefined();
    expect(pendingEntry).toBeDefined();
    expect(new Set([entry.url, errorEntry.url, missingEntry.url, pendingEntry.url]).size).toBe(4);
    expect(style).toBeDefined();
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const requests: string[] = [];
    const releaseStyle = Promise.withResolvers<void>();
    let delayStyle = false;
    const server = Bun.serve({
      port: 0,
      async fetch(request) {
        const path = new URL(request.url).pathname;
        requests.push(path);
        if (delayStyle && path === style.url) await releaseStyle.promise;
        return handler.fetch(request);
      },
    });
    try {
      const origin = `http://localhost:${server.port}`;
      const home = await (await fetch(origin)).text();
      const main = await (await fetch(`${origin}/cases/ok`)).text();
      const error = await (await fetch(`${origin}/cases/error`)).text();
      const missing = await (await fetch(`${origin}/cases/missing`)).text();
      expect(home).not.toContain(entry.url);
      expect(home).not.toContain(errorEntry.url);
      expect(home).not.toContain(missingEntry.url);
      expect(home).toContain(pendingEntry.url);
      expect(home).not.toContain(`rel="stylesheet" href="${style.url}"`);
      const eagerStyle = assets.find(
        (asset) =>
          asset.url.endsWith(".css") &&
          asset.text.includes(".boundary") &&
          home.includes(`rel="stylesheet" href="${asset.url}"`),
      );
      expect(eagerStyle).toBeDefined();
      expect(eagerStyle!.url).not.toBe(style.url);
      for (const html of [main, error, missing]) {
        for (const asset of [entry, errorEntry, missingEntry]) {
          expect(html).toContain(`rel="modulepreload" href="${asset.url}"`);
        }
        expect(html).toContain(`rel="stylesheet" href="${style.url}"`);
      }
      expect(main).toContain("boundary-main:<!-- -->1");
      expect(error).toContain("boundary-error:");
      expect(missing).toContain("boundary-missing:");
      requests.length = 0;
      await using chrome = new Bun.WebView({
        backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false },
      });
      await chrome.navigate(origin);
      const waitFor = (condition: string) =>
        chrome.evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 5000;
        function check() { if (${condition}) return resolve(true); if (performance.now() > deadline) return reject(new Error('Browser condition did not settle')); requestAnimationFrame(check); }
        check();
      })`);
      await waitFor("document.body.dataset.ready === 'true'");
      expect(requests).not.toContain(entry.url);
      expect(requests).toContain(pendingEntry.url);
      expect(requests).not.toContain(style.url);
      const initialColor = await chrome.evaluate(
        "getComputedStyle(document.querySelector('#boundary-probe')).color",
      );
      expect(requests).toContain(eagerStyle!.url);
      expect(initialColor).toBe("rgb(17, 83, 149)");
      await chrome.evaluate(`(() => {
        const observer = new MutationObserver(() => {
          const element = [...document.querySelectorAll('.boundary')].find(item => item.textContent === 'boundary-pending:1');
          if (element) {
            globalThis.__firstPendingColor = getComputedStyle(element).color;
            observer.disconnect();
          }
        });
        observer.observe(document.body, { childList: true, subtree: true, characterData: true });
      })()`);
      delayStyle = true;
      const timeOrigin = await chrome.evaluate("performance.timeOrigin");
      await chrome.click('a[href="/cases/pending"]');
      await waitFor(
        "typeof globalThis.__firstPendingColor === 'string' && typeof globalThis.__releaseBoundaryPending === 'function'",
      );
      expect(requests).toContain(entry.url);
      expect(requests).toContain(style.url);
      expect(await chrome.evaluate("globalThis.__firstPendingColor")).toBe("rgb(17, 83, 149)");
      releaseStyle.resolve();
      await chrome.evaluate("globalThis.__releaseBoundaryPending()");
      await waitFor(
        `(() => { const element = [...document.querySelectorAll('.boundary')].find(item => item.textContent === 'boundary-main:1'); return element && getComputedStyle(element).color === 'rgb(17, 83, 149)'; })()`,
      );
      expect(
        await chrome.evaluate(
          `[...document.querySelectorAll('link[rel=stylesheet]')].some(link => new URL(link.href).pathname === ${JSON.stringify(style.url)} && link.media !== 'not all')`,
        ),
      ).toBe(true);
      for (const [path, text] of [
        ["error", "boundary-error:1:boundary-loader-error"],
        ["missing", "boundary-missing:1"],
      ]) {
        await chrome.click(`a[href="/cases/${path}"]`);
        await waitFor(
          `(() => { const element = [...document.querySelectorAll('.boundary')].find(item => item.textContent === ${JSON.stringify(text)}); return element && getComputedStyle(element).color === 'rgb(17, 83, 149)'; })()`,
        );
      }
      await chrome.click('a[href="/"]');
      await waitFor(
        `(() => { const links = [...document.querySelectorAll('link[rel=stylesheet]')].filter(link => new URL(link.href).pathname === ${JSON.stringify(style.url)}); return !document.querySelector('h1.boundary') && getComputedStyle(document.querySelector('#boundary-probe')).color === ${JSON.stringify(initialColor)} && links.length > 0 && links.every(link => link.media === 'not all'); })()`,
      );
      expect(await chrome.evaluate("performance.timeOrigin")).toBe(timeOrigin);
      expect(requests).toContain(entry.url);
      expect(requests).toContain(style.url);
    } finally {
      releaseStyle.resolve();
      server.stop(true);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 60000);

test("shares imported dependencies with local route closures through the eager module", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-shared-import-"));
  try {
    await Bun.write(join(root, "effect.ts"), 'export const value = "safe"; export default value;');
    const file = join(root, "routes/index.tsx");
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
  } finally {
    await rm(root, { recursive: true, force: true });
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

test("shares a mutable eager binding with a lazy local component", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-auto-live-binding-"));
  try {
    const file = join(root, "route.tsx");
    const source = `import { createFileRoute } from "@tanstack/react-router";
let shared = { count: 0 };
function View() { return shared; }
export const Route = createFileRoute("/")({ loader: () => shared = { count: shared.count + 1 }, component: View });`;
    const transform = importedRouteComponent(import.meta.dir, { local: true });
    const result = transform(file, "/", source);
    expect(result).toBeDefined();
    await Bun.write(file, result!.contents);
    await Bun.write(result!.target, result!.virtualContents);
    const route = await import(pathToFileURL(file).href);
    const view = await import(pathToFileURL(result!.target).href);
    const first = route.Route.options.loader();
    await route.Route.options.component.preload();
    expect(view.component()).toBe(first);
    const second = route.Route.options.loader();
    expect(view.component()).toBe(second);
    expect(second.count).toBe(2);
    expect(
      transform(
        join(root, "unsafe.tsx"),
        "/",
        source.replace("return shared;", "return shared = { count: 4 };"),
      ),
    ).toBeUndefined();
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
    const source = `import { createFileRoute } from "@tanstack/react-router";
function View() { return null; }
export const Route = createFileRoute("/")({ component: View });`;
    const transform = importedRouteComponent(import.meta.dir, { local: true });
    await Bun.write(transform(file, "/", source)!.target, "export default 'existing';");
    expect(transform(file, "/", source)).toBeUndefined();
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
