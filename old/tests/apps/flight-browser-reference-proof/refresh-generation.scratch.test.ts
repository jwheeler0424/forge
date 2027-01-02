import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { chromium } from "playwright-core";
import { rebaseFlightRefreshLeaf } from "../../../src/dev/flight-refresh-rebase.ts";

const token = "forge:refresh-counter";
const original = "/_forge/start/dev-original/";
const candidate = "/_forge/start/dev-candidate/";
const browserReferences = join(import.meta.dir, "../../../src/plugins/flight-browser-references.ts");
const refreshRuntime = Bun.resolveSync(
  "react-refresh/runtime",
  join(import.meta.dir, "../tanstack-start-react-refresh"),
);
const routerModule = Bun.resolveSync(
  "@tanstack/react-router",
  join(import.meta.dir, "../tanstack-flight-proof"),
);
const startFixture = join(import.meta.dir, "../tanstack-flight-proof");
const adapterModule = Bun.resolveSync(
  "@tanstack/react-start-rsc/serialization.client",
  startFixture,
);
const compositeModule = join(dirname(adapterModule), "CompositeComponent.js");
const awaitLazyModule = join(dirname(adapterModule), "awaitLazyElements.js");
const modulePath = (path: string) => JSON.stringify(path.replaceAll("\\", "/"));

test("Chrome distinguishes Flight leaf Refresh, same-route payload replacement, and navigation", async () => {
  const directory = await mkdtemp(join(import.meta.dir, ".refresh-generation-"));
  const assets = new Map<string, Blob | string>();
  const requests: string[] = [];
  try {
    const leaf = join(directory, "counter.tsx");
    const shell = join(directory, "browser.tsx");
    const shared = join(directory, "shared.ts");
    const encoder = join(directory, "encoder.tsx");
    const bootstrap = join(directory, "bootstrap.ts");
    await Promise.all([
      Bun.write(
        shell,
        `
        import { createRoot } from "react-dom/client";
        import { Suspense } from "react";
        import { createRootRoute, createRoute, createRouter, Link, Outlet, RouterProvider } from ${modulePath(routerModule)};
        import { createFromFetch } from "react-server-dom-parcel/client.browser";
        import { createFlightBrowserReferences } from ${modulePath(browserReferences)};
        import { rscSerializationAdapter } from ${modulePath(adapterModule)};
        import { CompositeComponent } from ${modulePath(compositeModule)};
        import { awaitLazyElements } from ${modulePath(awaitLazyModule)};
        import { CounterContext, initialCount } from "./shared";
        const generation = new URL("./", import.meta.url);
        const token = ${JSON.stringify(token)};
        const leafUrl = new URL(globalThis.leafName, generation).href;
        const parcelRequire = globalThis.parcelRequire = createFlightBrowserReferences({
          [token]: leafUrl,
          alias: leafUrl,
        });
        const root = createRoot(document.querySelector("#root"));
        const contextValue = { label: "original provider" };
        const renderer = new URL(location.href).searchParams.get("renderer");
        const [adapter] = rscSerializationAdapter();
        const proxyTypes = [];
        const flight = async (label) => {
          const response = fetch(new URL("flight?" + label, generation));
          if (!renderer) return createFromFetch(response);
          const stream = (await response).body;
          const proxy = adapter.fromSerializable({ kind: renderer, stream });
          const tree = await globalThis.flightDecodes.get(stream);
          await awaitLazyElements(tree);
          proxyTypes.push(renderer === "renderable" ? proxy.type : CompositeComponent);
          return proxy;
        };
        const decode = async (label) => root.render(
          <CounterContext.Provider value={contextValue}>{await flight(label)}</CounterContext.Provider>
        );
        globalThis.probe = { decode, parcelRequire, token, initialCount, proxyTypes, contextValue };
        if (location.pathname === "/") {
          await decode("initial");
        } else {
          let label = "initial";
          const parent = createRootRoute({ component: Outlet });
          const route = createRoute({
            getParentRoute: () => parent, path: "/counter", loader: async () => await flight(label),
            component: function CounterRoute() {
              const data = route.useLoaderData();
              return <><Suspense fallback={null}>{renderer === "composite" ? <CompositeComponent src={data} /> : data}</Suspense><Link to="/away">Away</Link></>;
            },
          });
          const away = createRoute({
            getParentRoute: () => parent, path: "/away", component: () => <Link to="/counter">Back</Link>,
          });
          const router = createRouter({ routeTree: parent.addChildren([route, away]) });
          globalThis.probe.invalidate = (nextLabel) => { label = nextLabel; return router.invalidate(); };
          root.render(<CounterContext.Provider value={contextValue}>
            <RouterProvider router={router} />
          </CounterContext.Provider>);
        }
      `,
      ),
      Bun.write(
        encoder,
        `
        import { Writable } from "node:stream";
        import { createClientReference, renderToReadableStream } from "react-server-dom-parcel/server.node";
        const token = ${JSON.stringify(token)};
        const Counter = createClientReference(token, "Counter", [token]);
        const model = <Counter request={process.argv[2]} />;
        await renderToReadableStream(model).pipeTo(Writable.toWeb(process.stdout));
      `,
      ),
      Bun.write(
        bootstrap,
        `
        import Refresh from ${modulePath(refreshRuntime)};
        Refresh.injectIntoGlobalHook(globalThis);
        const registrations = [];
        globalThis.$RefreshReg$ = (type, id) => {
          registrations.push({ type, id });
          if (registrations.length === 1) Refresh.register(type, id);
        };
        globalThis.$RefreshSig$ = Refresh.createSignatureFunctionForTransform;
        globalThis.refresh = async (url) => {
          if (registrations.length !== 1) return false;
          const [original] = registrations;
          const family = Refresh.getFamilyByID(original.id);
          const namespace = await import(url);
          const { Counter } = namespace;
          globalThis.refreshTypes = { original: original.type, current: Counter };
          const updated = registrations[1];
          if (registrations.length !== 2 || updated.id !== original.id || updated.type !== Counter ||
              family.current === Counter || !Refresh.isLikelyComponentType(Counter)) return false;
          Refresh.register(Counter, original.id);
          const result = Refresh.performReactRefresh();
          const approved = family.current === Counter &&
            result?.updatedFamilies.has(family) && result.staleFamilies.size === 0;
          if (approved && location.pathname === "/counter") {
            parcelRequire.scratchReplace(probe.token, namespace);
          }
          return approved;
        };
      `,
      ),
    ]);

    async function build(label: string, initialCount = 0) {
      await Bun.write(
        shared,
        `
        import { createContext } from "react";
        export const initialCount = ${initialCount};
        export const CounterContext = createContext(null);
      `,
      );
      await Bun.write(
        leaf,
        `"use client";
        import { useContext, useState } from "react";
        import { CounterContext, initialCount } from "./shared";
        export function Counter({ request }) {
          const [count, setCount] = useState(initialCount);
          const value = useContext(CounterContext);
          globalThis.observedContext = value;
          return <button data-context={value?.label} onClick={() => setCount(count + 1)}>${label}: {count} ({request})</button>;
        }
      `,
      );
      return Bun.build({
        entrypoints: [shell, leaf],
        root: directory,
        target: "browser",
        format: "esm",
        development: true,
        reactFastRefresh: true,
        splitting: true,
        plugins: [
          {
            name: "scratch-single-react",
            setup(builder) {
              builder.onLoad(
                { filter: /[\\/]flight-browser-references\.ts$/ },
                async ({ path }) => {
                  const source = await Bun.file(path).text();
                  const contents = source.replace(
                    "    load,",
                    `    load,
                  scratchReplace(token, namespace) { loaded.set(resolve(token), namespace); },`,
                  );
                  if (contents === source) throw new Error("Missing scratch namespace swap anchor");
                  return { contents, loader: "ts" };
                },
              );
              builder.onResolve(
                { filter: /^virtual:tanstack-rsc-(browser-decode|hmr)$/ },
                ({ path }) => ({
                  path,
                  namespace: "scratch-flight",
                }),
              );
              builder.onLoad({ filter: /.*/, namespace: "scratch-flight" }, ({ path }) => ({
                contents: path.endsWith("hmr")
                  ? "export function setupRscHmr() {}"
                  : `import { createFromReadableStream as decode } from ${modulePath(Bun.resolveSync("react-server-dom-parcel/client.browser", import.meta.dir))};
                    globalThis.decodedTrees = [];
                    globalThis.flightDecodes = new WeakMap();
                    export function createFromReadableStream(stream) {
                      const result = Promise.resolve(decode(stream)).then(tree => {
                        globalThis.decodedTrees.push(tree);
                        return tree;
                      });
                      globalThis.flightDecodes.set(stream, result);
                      return result;
                    }`,
                loader: "js",
              }));
              builder.onResolve({ filter: /^(react|react-dom)(\/|$)/ }, ({ path }) => ({
                path: Bun.resolveSync(path, import.meta.dir),
              }));
            },
          },
        ],
        naming: { entry: "[name]-[hash].js", chunk: "[name].js" },
        metafile: true,
        define: { "process.env.NODE_ENV": '"development"' },
      });
    }

    const [refresh, rsc] = await Promise.all([
      Bun.build({
        entrypoints: [bootstrap],
        target: "browser",
        format: "iife",
        define: { "process.env.NODE_ENV": '"development"' },
      }),
      Bun.build({
        entrypoints: [encoder],
        outdir: join(directory, "rsc"),
        target: "node",
        format: "esm",
        conditions: ["react-server"],
        naming: "encoder.mjs",
        define: { "process.env.NODE_ENV": '"production"' },
      }),
    ]);
    const before = await build("Before");
    const after = await build("After");
    const originalLeaf = before.outputs.find(({ path }) => basename(path).startsWith("counter-"))!;
    const candidateLeaf = after.outputs.find(({ path }) => basename(path).startsWith("counter-"))!;
    const browserEntry = before.outputs.find(({ path }) => basename(path).startsWith("browser-"))!;
    expect(candidateLeaf.path).not.toBe(originalLeaf.path);
    for (const [prefix, build] of [
      [original, before],
      [candidate, after],
    ] as const) {
      for (const output of build.outputs) assets.set(prefix + basename(output.path), output);
    }
    const patch = await rebaseFlightRefreshLeaf(
      before,
      after,
      originalLeaf,
      candidateLeaf,
      original,
      candidate,
    );
    if (!patch) throw new Error("Expected a verified candidate leaf");
    const candidateUrl = patch.url;
    expect(candidateUrl.split("?")[0]).toBe(candidate + basename(candidateLeaf.path));
    const incompatible = await build("After", 1);
    const incompatibleLeaf = incompatible.outputs.find(({ path }) =>
      basename(path).startsWith("counter-"),
    )!;
    await expect(
      rebaseFlightRefreshLeaf(
        before,
        incompatible,
        originalLeaf,
        incompatibleLeaf,
        original,
        candidate,
      ),
    ).resolves.toBeUndefined();
    assets.set(patch.url, patch.code);
    assets.set("/bootstrap.js", refresh.outputs[0]!);
    const node = Bun.which("node");
    if (!node) throw new Error("Node is required for the Parcel Flight encoder");

    await using server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        const { pathname, search } = new URL(request.url);
        requests.push(pathname + search);
        if (pathname === "/" || pathname === "/counter")
          return new Response(
            `<!doctype html><div id="root"></div>
        <script src="/bootstrap.js"></script>
        <script>globalThis.leafName = ${JSON.stringify(basename(originalLeaf.path))}</script>
        <script type="module" src="${original + basename(browserEntry.path)}"></script>`,
            { headers: { "content-type": "text/html" } },
          );
        if (pathname === original + "flight") {
          const child = Bun.spawn([node, rsc.outputs[0]!.path, search.slice(1)], {
            stdout: "pipe",
            stderr: "inherit",
          });
          const wire = await new Response(child.stdout).text();
          if ((await child.exited) !== 0) return new Response(null, { status: 500 });
          return new Response(wire, { headers: { "content-type": "text/x-component" } });
        }
        const asset = assets.get(pathname + search);
        return asset
          ? new Response(asset, {
              headers: { "content-type": "text/javascript", "cache-control": "no-store" },
            })
          : new Response(null, { status: pathname === "/favicon.ico" ? 204 : 404 });
      },
    });

    const browser = await chromium.launch({ ...(process.platform === "linux" ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] } : { channel: "chrome"}), timeout: 10_000 });
    try {
      const control = await browser.newPage();
      try {
        control.setDefaultTimeout(5_000);
        await control.goto(server.url.href);
        await control.getByRole("button", { name: "Before: 0 (initial)" }).click();
        await control.getByRole("button", { name: "Before: 1 (initial)" }).waitFor();
        const button = await control.getByRole("button").elementHandle();
        await control.evaluate("probe.decode('subsequent')");
        await control.getByRole("button", { name: "Before: 1 (subsequent)" }).waitFor();
        expect(await button.evaluate((node) => node === document.querySelector("button"))).toBe(
          true,
        );
        expect(
          requests.filter((path) => path.includes("/flight?") || path.startsWith(candidate)),
        ).toEqual([original + "flight?initial", original + "flight?subsequent"]);
      } finally {
        await control.close();
      }
      requests.length = 0;
      const page = await browser.newPage();
      page.setDefaultTimeout(5_000);
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      await page.goto(server.url.href);
      await page.getByRole("button", { name: "Before: 0 (initial)" }).click();
      await page.getByRole("button", { name: "Before: 1 (initial)" }).waitFor();
      await page.evaluate(`globalThis.initial = { node: document.querySelector("button"),
        time: performance.timeOrigin, decoder: probe.decode, require: parcelRequire,
        namespace: parcelRequire(probe.token), component: parcelRequire(probe.token).Counter }`);

      const refreshed = await page.evaluate(
        (url) => Reflect.get(globalThis, "refresh")(url),
        candidateUrl,
      );
      expect(requests.filter((path) => path.startsWith(candidate))).toEqual([candidateUrl]);
      expect(refreshed).toBe(true);
      await page.getByRole("button", { name: "After: 1 (initial)" }).click();
      await page.getByRole("button", { name: "After: 2 (initial)" }).waitFor();
      expect(await page.evaluate('initial.node === document.querySelector("button")')).toBe(true);
      await page.evaluate("probe.decode('subsequent')");
      await page.getByRole("button", { name: "After: 0 (subsequent)" }).waitFor();
      expect(await page.evaluate('initial.node === document.querySelector("button")')).toBe(false);
      expect(
        await page.evaluate(`initial.time === performance.timeOrigin &&
        initial.decoder === probe.decode &&
        initial.require === parcelRequire && initial.namespace === parcelRequire(probe.token) &&
        initial.component === parcelRequire(probe.token).Counter`),
      ).toBe(true);
      expect(
        requests.filter((path) => path.includes("/flight?") || path.includes("/counter-")),
      ).toEqual([
        original + "flight?initial",
        original + basename(originalLeaf.path),
        candidateUrl,
        original + "flight?subsequent",
      ]);
      expect(errors).toEqual([]);

      for (const renderer of ["renderable", "composite"]) {
        requests.length = 0;
        const routed = await browser.newPage();
        routed.setDefaultTimeout(5_000);
        routed.on("pageerror", (error) => errors.push(error.message));
        routed.on("console", (message) => {
          if (message.type() === "error") errors.push(message.text());
        });
        const routeUrl = new URL(`counter?renderer=${renderer}`, server.url).href;
        await routed.goto(routeUrl);
        await routed.getByRole("button", { name: "Before: 0 (initial)" }).click();
        const routeButton = await routed
          .getByRole("button", { name: "Before: 1 (initial)" })
          .elementHandle();
        const awayLink = routed.getByRole("link", { name: "Away" });
        const routeLink = await awayLink.elementHandle();
        const timeOrigin = await routed.evaluate(() => performance.timeOrigin);
        await routed.evaluate(`globalThis.initial = {
          require: parcelRequire, decoder: probe.decode, invalidate: probe.invalidate,
          meta: parcelRequire.meta, load: parcelRequire.load(probe.token),
          namespace: parcelRequire(probe.token),
          context: observedContext,
        }`);
        expect(
          await routed.evaluate(`initial.context === probe.contextValue &&
          initial.load === parcelRequire.load("alias") && initial.namespace === parcelRequire("alias")`),
        ).toBe(true);
        await routed.evaluate("probe.invalidate('control')");
        await routed.getByRole("button", { name: "Before: 1 (control)" }).waitFor();
        expect(
          await routeButton.evaluate((node) => node === document.querySelector("button")),
        ).toBe(true);
        expect(
          await routed.evaluate((url) => Reflect.get(globalThis, "refresh")(url), candidateUrl),
        ).toBe(true);
        await routed.getByRole("button", { name: "After: 1 (control)" }).waitFor();
        expect(await routed.evaluate("observedContext === initial.context")).toBe(true);
        expect(
          await routeButton.evaluate((node) => node === document.querySelector("button")),
        ).toBe(true);
        expect(
          await routed.evaluate(`(() => {
          const button = document.querySelector("button");
          const host = button[Object.keys(button).find(key => key.startsWith("__reactFiber$"))];
          function mounted(fiber) {
            let root = fiber;
            while (root?.return) root = root.return;
            return root != null && root.stateNode?.current === root;
          }
          let leaf = (mounted(host) ? host : host.alternate)?.return;
          while (leaf && leaf.type !== refreshTypes.current) leaf = leaf.return;
          return !!leaf && leaf.elementType.$$typeof === Symbol.for("react.lazy") &&
            leaf.elementType._init(leaf.elementType._payload) === refreshTypes.original;
        })()`),
        ).toBe(true);
        await routed.evaluate("probe.invalidate('rerender')");
        const preserved = routed.getByRole("button", { name: "After: 1 (rerender)" });
        await preserved.waitFor();
        expect(
          await routeButton.evaluate((node) => node === document.querySelector("button")),
        ).toBe(true);
        expect(
          await routed.evaluate(`initial.require === parcelRequire &&
          initial.decoder === probe.decode && initial.invalidate === probe.invalidate &&
          initial.meta === parcelRequire.meta && initial.load === parcelRequire.load(probe.token) &&
          initial.load === parcelRequire.load("alias") &&
          parcelRequire("alias") === parcelRequire(probe.token) &&
          initial.namespace !== parcelRequire(probe.token) &&
          observedContext === initial.context`),
        ).toBe(true);
        expect(
          await routed.evaluate(`(() => {
        function resolveLazy(value) {
          while (value?.$$typeof === Symbol.for("react.lazy")) value = value._init(value._payload);
          return value;
        }
        const [first, control, next] = decodedTrees.map(tree => resolveLazy(tree));
        const leaf = parcelRequire(probe.token).Counter;
        return {
          stableRenderer: probe.proxyTypes.every(type => type === probe.proxyTypes[0]),
          sameLazyType: control.type === next.type,
          nextIsLazy: next.type.$$typeof === Symbol.for("react.lazy"),
          sameResolvedType: resolveLazy(control.type) === resolveLazy(next.type),
          originalType: resolveLazy(first.type) === refreshTypes.original,
          cacheIsCurrent: leaf === refreshTypes.current,
          nextTypeIsOriginal: resolveLazy(next.type) === refreshTypes.original,
          nextTypeIsCurrent: resolveLazy(next.type) === refreshTypes.current,
        };
      })()`),
        ).toEqual({
          stableRenderer: true,
          sameLazyType: false,
          nextIsLazy: true,
          sameResolvedType: false,
          originalType: true,
          cacheIsCurrent: true,
          nextTypeIsOriginal: false,
          nextTypeIsCurrent: true,
        });
        expect(await routeLink.evaluate((node) => node === document.querySelector("a"))).toBe(true);
        expect(routed.url()).toBe(routeUrl);
        expect(await routed.evaluate(() => performance.timeOrigin)).toBe(timeOrigin);
        expect(
          requests.filter((path) => path.includes("/flight?") || path.startsWith(candidate)),
        ).toEqual([
          original + "flight?initial",
          original + "flight?control",
          candidateUrl,
          original + "flight?rerender",
        ]);
        await preserved.click();
        await routed.getByRole("button", { name: "After: 2 (rerender)" }).waitFor();
        await awayLink.click();
        await routed.getByRole("link", { name: "Back" }).waitFor();
        expect(await routeButton.evaluate((node) => node.isConnected)).toBe(false);
        await routed.getByRole("link", { name: "Back" }).click();
        await routed.getByRole("button", { name: "After: 0 (rerender)" }).waitFor();
        expect(routed.url()).toBe(new URL("counter", server.url).href);
        expect(await routed.evaluate(() => performance.timeOrigin)).toBe(timeOrigin);
        expect(errors).toEqual([]);
        await routed.close();
      }
      console.info("Google Chrome:", browser.version());
    } finally {
      await browser.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}, 30_000);
