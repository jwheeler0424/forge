import { expect, test } from "bun:test";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart, tanstackStartPlugin } from "../../../src/plugins/tanstack-start.ts";
import { detectFrameworks } from "../../../src/frameworks/detection.ts";

const babelCoreModule: string = "@babel/core";
const solidPresetModule: string = "babel-preset-solid";
const {
  transformSync,
}: { transformSync: (source: string, options: object) => { code?: string | null } | null } =
  await import(babelCoreModule);
const { default: solid }: { default: unknown } = await import(solidPresetModule);

test("Forge builds and serves Solid Start SSR and browser assets", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".forge-test-"));
  try {
    expect(await tanstackStartPlugin.detect?.({ root: import.meta.dir })).toBe(true);
    expect(await detectFrameworks(import.meta.dir)).toContain("tanstack-start");
    await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
    await Bun.write(join(root, "package.json"), '{"dependencies":{"@tanstack/solid-start":"*"}}');
    await Bun.write(
      join(root, "src/environment.server.ts"),
      `
      globalThis.__forgeSolidEnvironment = "solid-private-source-marker";
      export const serverValue = () => "server-only";
    `,
    );
    const router = Bun.file(join(root, "src/router.jsx"));
    await Bun.write(
      router,
      (await router.text())
        .replace(
          "function Home() {",
          `
      import { createClientOnlyFn as client, createIsomorphicFn as iso, createServerOnlyFn as server } from "@tanstack/solid-start";
      import { serverValue } from "./environment.server";
      const serverOnly = server(serverValue);
      const clientOnly = client(() => "client-only");
      const environment = iso().server(() => "solid-ssr").client(() => "solid-chrome");
      function result(allowed, blocked) {
        try { blocked(); } catch { return environment() + ":" + allowed() + ":blocked"; }
        return "wrong target";
      }
      function Home() {
        const [target, setTarget] = createSignal(typeof window === "undefined"
          ? result(serverOnly, clientOnly)
          : document.querySelector("#environment")?.getAttribute("data-target"));
        onMount(() => setTarget(result(clientOnly, serverOnly)));
    `,
        )
        .replace("<h1>", '<h1 id="environment" data-target={target()}>'),
    );
    const outdir = join(root, "dist");
    const rustCompiler = join(
      import.meta.dir,
      `../../../crates/forge-start-compiler/target/debug/forge-start-compiler${process.platform === "win32" ? ".exe" : ""}`,
    );
    const { serverEntry, clientEntry, clientUrl } = await buildTanStackStart({
      root,
      outdir,
      rustCompiler,
    });
    const serverSource = await Bun.file(serverEntry).text();
    expect(serverSource).toContain("solid-private-source-marker");
    expect(serverSource).not.toContain("solid-chrome");
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const response = await handler.fetch(new Request("http://localhost/"));
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("Solid Start production SSR");
    expect(html).toContain('data-target="solid-ssr:server-only:blocked"');
    expect(html).toContain(clientUrl);
    const asset = await handler.fetch(new Request(`http://localhost${clientUrl}`));
    expect(asset.status).toBe(200);
    expect(await asset.text()).toBe(await Bun.file(clientEntry).text());
    for await (const path of new Bun.Glob("**/*").scan({
      cwd: join(outdir, "public"),
      absolute: true,
    })) {
      const source = await Bun.file(path).text();
      expect(source).not.toContain("solid-private-source-marker");
      expect(source).not.toContain("solid-ssr");
    }
    const listening = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: handler.fetch });
    try {
      await using browser = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"] } : "chrome" });
      await browser.navigate("about:blank");
      await browser.cdp("Runtime.enable");
      const exceptions: unknown[] = [];
      browser.addEventListener("Runtime.exceptionThrown", (event) => exceptions.push(event));
      await browser.navigate(listening.url.href);
      await browser.evaluate(`new Promise((resolve, reject) => {
        const timeout = setTimeout(() => { clearInterval(interval); reject(new Error("hydration timed out")); }, 5000);
        const interval = setInterval(() => {
          if (document.documentElement.dataset.hydrated === "true") { clearTimeout(timeout); clearInterval(interval); resolve(true); }
        }, 20);
      })`);
      expect(await browser.evaluate('document.querySelector("#environment").dataset.target')).toBe(
        "solid-chrome:client-only:blocked",
      );
      await browser.click("#counter");
      expect(await browser.evaluate('document.querySelector("#counter").textContent')).toBe("1");
      expect(exceptions).toEqual([]);
    } finally {
      await listening.stop(true);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 10_000);

test("compiles Solid JSX separately for server and browser", () => {
  const source = "export const App = () => <h1>Solid Start production SSR</h1>;";
  const compile = (generate: "ssr" | "dom") =>
    transformSync(source, {
      filename: "app.jsx",
      configFile: false,
      babelrc: false,
      presets: [[solid, { generate, hydratable: true }]],
    })!.code!;

  const server = compile("ssr");
  const browser = compile("dom");
  expect(server).toContain("solid-js/web");
  expect(server).toContain("ssr");
  expect(browser).toContain("solid-js/web");
  expect(browser).toContain("template");
  expect(server).not.toEqual(browser);
});

test("builds and renders with the official Solid Start production server", async () => {
  const outdir = await mkdtemp(join(import.meta.dir, ".runtime-test-"));
  try {
    const modules: Record<string, string> = {
      "#tanstack-start-entry": "export const startInstance = undefined;",
      "#tanstack-start-plugin-adapters":
        "export const hasPluginAdapters = false; export const pluginSerializationAdapters = [];",
      "#tanstack-start-server-fn-resolver":
        'export function getServerFnById() { throw new Error("No server functions"); }',
      "tanstack-start-manifest:v": `export const tsrStartManifest = () => ({ routes: {
        __root__: { scripts: [{ attrs: { type: "module", src: "/assets/client.js" } }] }
      } });`,
    };
    const define = {
      "process.env.NODE_ENV": '"production"',
      "process.env.TSS_DEV_SERVER": '"false"',
      "process.env.TSS_ROUTER_BASEPATH": '"/"',
      "process.env.TSS_SERVER_FN_BASE": "undefined",
    };
    const build = async (browser: boolean) => {
      const resolved: string[] = [];
      const compiled: string[] = [];
      const result = await Bun.build({
        entrypoints: [join(import.meta.dir, browser ? "src/client.jsx" : "src/server.js")],
        outdir: join(outdir, browser ? "assets" : "server"),
        naming: "[name].[ext]",
        target: browser ? "browser" : "bun",
        conditions: ["solid", browser ? "browser" : "node"],
        define,
        plugins: [
          {
            name: "solid-start-fixture",
            setup(builder) {
              builder.onResolve({ filter: /^#tanstack-router-entry$/ }, () => ({
                path: join(import.meta.dir, "src/router.jsx"),
              }));
              builder.onResolve(
                { filter: /^(#tanstack-start-|tanstack-start-manifest:)/ },
                ({ path }) => {
                  if (!(path in modules)) throw new Error(`Unexpected virtual module: ${path}`);
                  return { path, namespace: "fixture" };
                },
              );
              builder.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
                contents: modules[path]!,
                loader: "js",
              }));
              builder.onLoad(
                { filter: /[/\\]solid-js[/\\](?:web[/\\])?dist[/\\](?:server|solid|web)\.js$/ },
                ({ path }) => {
                  resolved.push(path.replaceAll("\\", "/"));
                  return undefined;
                },
              );
              builder.onLoad({ filter: /\.jsx$/ }, async ({ path }) => {
                compiled.push(path.replaceAll("\\", "/"));
                return {
                  contents: transformSync(await Bun.file(path).text(), {
                    filename: path,
                    configFile: false,
                    babelrc: false,
                    presets: [[solid, { generate: browser ? "dom" : "ssr", hydratable: true }]],
                  })!.code!,
                  loader: "js",
                  resolveDir: dirname(path),
                };
              });
            },
          },
        ],
      });
      expect(result.logs).toEqual([]);
      expect(result.success).toBe(true);
      return { result, resolved, compiled };
    };

    const client = await build(true);
    expect(client.result.outputs.map((output) => output.path.split(/[\\/]/).at(-1))).toEqual([
      "client.js",
    ]);
    expect(client.resolved.some((path) => path.endsWith("/solid-js/dist/solid.js"))).toBe(true);
    expect(client.resolved.some((path) => path.endsWith("/solid-js/dist/server.js"))).toBe(false);
    expect(client.resolved.some((path) => path.endsWith("/solid-js/web/dist/web.js"))).toBe(true);
    expect(client.resolved.some((path) => path.endsWith("/solid-js/web/dist/server.js"))).toBe(
      false,
    );
    const server = await build(false);
    expect(
      server.compiled.some(
        (path) => path.includes("/solid-router/dist/source/") && path.endsWith(".jsx"),
      ),
    ).toBe(true);
    expect(server.resolved.some((path) => path.endsWith("/solid-js/dist/server.js"))).toBe(true);
    expect(server.resolved.some((path) => path.endsWith("/solid-js/dist/solid.js"))).toBe(false);
    expect(server.resolved.some((path) => path.endsWith("/solid-js/web/dist/server.js"))).toBe(
      true,
    );
    expect(server.resolved.some((path) => path.endsWith("/solid-js/web/dist/web.js"))).toBe(false);
    const { default: handler } = await import(pathToFileURL(server.result.outputs[0]!.path).href);
    const response = await handler.fetch(new Request("http://localhost/"));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    const html = await response.text();
    expect(html).toContain("Solid Start production SSR");
    expect(html).toMatch(/<script[^>]+src="\/assets\/client\.js"/);
  } finally {
    await rm(outdir, { recursive: true, force: true });
  }
});

test("Forge supplies Solid defaults and compiles TSX", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".forge-defaults-"));
  try {
    await Bun.write(
      join(root, "package.json"),
      '{"type":"module","dependencies":{"@tanstack/solid-start":"1.170.1"}}',
    );
    const router = await Bun.file(join(import.meta.dir, "src/router.jsx")).text();
    await Bun.write(
      join(root, "src/router.tsx"),
      router.replace("function Home()", "function Home(): JSX.Element"),
    );
    const { serverEntry, clientUrl } = await buildTanStackStart({ root, outdir: "dist" });
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const response = await handler.fetch(new Request("http://localhost/"));
    expect(await response.text()).toContain("Solid Start production SSR");
    expect((await handler.fetch(new Request(`http://localhost${clientUrl}`))).status).toBe(200);
    const listening = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: handler.fetch });
    try {
      await using browser = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"] } : "chrome" });
      await browser.navigate(listening.url.href);
      await browser.evaluate(`new Promise((resolve, reject) => {
        const timeout = setTimeout(() => { clearInterval(interval); reject(new Error("hydration timed out")); }, 5000);
        const interval = setInterval(() => {
          if (document.documentElement.dataset.hydrated === "true") { clearTimeout(timeout); clearInterval(interval); resolve(true); }
        }, 20);
      })`);
      await browser.click("#counter");
      expect(await browser.evaluate('document.querySelector("#counter").textContent')).toBe("1");
    } finally {
      await listening.stop(true);
    }
    await expect(buildTanStackStart({ root, outdir: "dist", reactCompiler: true })).rejects.toThrow(
      /Solid.*React/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 10_000);

test("Forge links Solid file routes and checks the configured router target", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".forge-routes-"));
  try {
    await Bun.write(
      join(root, "package.json"),
      '{"type":"module","dependencies":{"@tanstack/solid-start":"1.170.1"}}',
    );
    await Bun.write(
      join(root, "src/router.ts"),
      `
      import { createRouter } from "@tanstack/solid-router";
      import { routeTree } from "virtual:tanstack-route-tree";
      export function getRouter() { return createRouter({ routeTree }); }
    `,
    );
    await Bun.write(
      join(root, "src/routes/__root.tsx"),
      `
      import { createRootRoute, Outlet, Scripts } from "@tanstack/solid-router";
      import { HydrationScript } from "solid-js/web";
      export const Route = createRootRoute({ component: () => <html><head><HydrationScript /></head><body><Outlet /><Scripts /></body></html> });
    `,
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      `
      import { createFileRoute } from "@tanstack/solid-router";
      export const Route = createFileRoute("/")({ component: () => <h1>Solid file route</h1> });
    `,
    );
    const options = { root, outdir: "dist" };
    const { serverEntry } = await buildTanStackStart(options);
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    expect(await (await handler.fetch(new Request("http://localhost/"))).text()).toContain(
      "Solid file route",
    );
    await Bun.write(join(root, "tsr.config.json"), '{"target":"react"}');
    await expect(buildTanStackStart(options)).rejects.toThrow(/target.*react.*solid/i);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 10_000);

test.each(["explicit", "automatic"] as const)(
  "dispatches %s Solid actions and file handlers without shipping private code",
  async (mode) => {
    const root = await mkdtemp(join(import.meta.dir, ".forge-rpc-"));
    const rustCompiler = join(
      import.meta.dir,
      `../../../crates/forge-start-compiler/target/debug/forge-start-compiler${process.platform === "win32" ? ".exe" : ""}`,
    );
    try {
      await Bun.write(
        join(root, "package.json"),
        '{"type":"module","dependencies":{"@tanstack/solid-start":"1.170.1"}}',
      );
      await Bun.write(
        join(root, "src/router.ts"),
        `
      import { createRouter } from "@tanstack/solid-router";
      import { routeTree } from "virtual:tanstack-route-tree";
      export const getRouter = () => createRouter({ routeTree });
    `,
      );
      await Bun.write(
        join(root, "src/routes/__root.tsx"),
        `
      import { createRootRoute, Outlet, Scripts } from "@tanstack/solid-router";
      import { HydrationScript } from "solid-js/web";
      export const Route = createRootRoute({ component: () => <html><head><HydrationScript /></head><body><Outlet /><Scripts /></body></html> });
    `,
      );
      await Bun.write(
        join(root, "src/private.server.ts"),
        `
      export { renderToString } from "solid-js/web";
      export const marker = "solid-handler-private:";
    `,
      );
      await Bun.write(
        join(root, "src/actions.tsx"),
        `
      import { createMiddleware, createServerFn } from "@tanstack/solid-start";
      import { renderToString } from "./private.server";
      const client = createMiddleware({ type: "function" }).client(({ next }) =>
        next({ sendContext: { label: typeof window === "undefined" ? "ssr" : "chrome" } }));
      export const action = createServerFn({ method: "POST" }).middleware([client]).handler(({ context }) =>
        context.label + (renderToString(() => <i>solid-provider-private</i>).includes("<i") ? ":server" : ":wrong"));
    `,
      );
      await Bun.write(
        join(root, "src/routes/index.tsx"),
        `
      import { createFileRoute } from "@tanstack/solid-router";
      import { createSignal, onMount } from "solid-js";
      import { action } from "../actions";
      import { marker } from "../private.server";
      export const Route = createFileRoute("/")({
        loader: () => action(),
        server: { handlers: { POST: async ({ request }) => new Response(marker + await request.text(), { status: 201 }) } },
        component: Page,
      });
      function Page() {
        const data = Route.useLoaderData();
        const [ready, setReady] = createSignal(false);
        const [value, setValue] = createSignal(data());
        onMount(() => setReady(true));
        return <><strong>Solid label</strong><button id="rpc" data-ready={ready()} onClick={async () => setValue(await action())}>Call</button><output>{value()}</output></>;
      }
    `,
      );
      const result = await buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler,
        ...(mode === "explicit" && { serverFunctionModules: ["src/actions.tsx"] }),
      });
      const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
      const calls: string[] = [];
      using server = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        fetch(request) {
          if (new URL(request.url).pathname.startsWith("/_serverFn/")) calls.push(request.method);
          return handler.fetch(request);
        },
      });
      const page = await fetch(server.url);
      expect(page.status).toBe(200);
      const html = await page.text();
      expect(html).toContain("ssr:server");
      expect(html).toMatch(/<strong\b[^>]*>Solid label<\/strong>/);
      expect(calls).toEqual([]);
      const api = await fetch(server.url, { method: "POST", body: "body" });
      expect(api.status).toBe(201);
      expect(await api.text()).toBe("solid-handler-private:body");
      await using browser = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"] } : "chrome" });
      await browser.navigate(server.url.href);
      const waitFor = async (expression: string, expected: string) => {
        const deadline = AbortSignal.timeout(5_000);
        let actual: unknown;
        do {
          actual = await browser.evaluate(expression);
          if (actual === expected) break;
          await Bun.sleep(25);
        } while (!deadline.aborted);
        expect(actual).toBe(expected);
      };
      await waitFor('document.querySelector("#rpc")?.dataset.ready', "true");
      await browser.click("#rpc");
      await waitFor('document.querySelector("output")?.textContent', "chrome:server");
      expect(calls).toEqual(["POST"]);
      expect(await Bun.file(result.serverEntry).text()).toContain("solid-provider-private");
      for await (const asset of new Bun.Glob("**/*.js").scan(join(root, "dist/public"))) {
        const source = await Bun.file(join(root, "dist/public", asset)).text();
        expect(source).not.toContain("solid-provider-private");
        expect(source).not.toContain("solid-handler-private");
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  20_000,
);

test("Forge CLI builds and starts Solid Start", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".forge-cli-"));
  try {
    await Bun.write(
      join(root, "package.json"),
      '{"type":"module","dependencies":{"@tanstack/solid-start":"1.170.1"}}',
    );
    await Bun.write(
      join(root, "src/router.jsx"),
      await Bun.file(join(import.meta.dir, "src/router.jsx")).text(),
    );
    await Bun.write(
      join(root, "forge.config.ts"),
      `
      import { tanstackStartPlugin } from ${JSON.stringify(import.meta.resolve("../../../src/plugins/tanstack-start.ts"))};
      export default { plugins: [tanstackStartPlugin], server: { port: 0 } };
    `,
    );
    const cli = join(import.meta.dir, "../../../bin/forge.ts");
    const build = Bun.spawn([process.execPath, "--no-install", "--no-env-file", cli, "build"], {
      cwd: root,
      stderr: "pipe",
    });
    const errors = await new Response(build.stderr).text();
    expect({ exit: await build.exited, errors }).toEqual({ exit: 0, errors: "" });
    const start = Bun.spawn([process.execPath, "--no-install", "--no-env-file", cli, "start"], {
      cwd: root,
      stdout: "pipe",
      stderr: "pipe",
    });
    const reader = start.stdout.getReader();
    try {
      const { value } = await reader.read();
      const url = new TextDecoder().decode(value).match(/http:\/\/\S+/)?.[0];
      expect(url).toBeDefined();
      expect(await (await fetch(url!)).text()).toContain("Solid Start production SSR");
    } finally {
      start.kill();
      await reader.cancel();
      await start.exited;
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 10_000);
