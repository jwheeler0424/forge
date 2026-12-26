import { expect, test } from "bun:test";
import { mkdir, mkdtemp, realpath, rename, rm, symlink } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../src/plugins/tanstack-start-build.ts";
import { createMiddlewareGraphResolver } from "../../src/plugins/tanstack-start-middleware.ts";

test("middleware graph resolution refreshes exports and records safe missing paths", async () => {
  const workspace = await mkdtemp(join(import.meta.dir, ".middleware-resolver-"));
  const root = join(workspace, "app");
  const member = join(workspace, "middleware");
  const manifest = join(member, "package.json");
  const importer = join(root, "src", "layers.ts");
  const provisional = new Set<string>();
  const watched = new Set<string>();
  try {
    await Promise.all([
      Bun.write(join(root, "package.json"), '{"type":"module"}'),
      Bun.write(importer, "export {};"),
      Bun.write(
        manifest,
        '{"name":"middleware-resolver-fixture","exports":{"browser":"./first.ts","default":"./server.ts"}}',
      ),
      Bun.write(join(member, "first.ts"), "export {};"),
      Bun.write(join(member, "second.ts"), "export {};"),
      Bun.write(join(member, "server.ts"), "export {};"),
      Bun.write(join(workspace, "outside", "existing.ts"), "export {};"),
    ]);
    await mkdir(join(root, "node_modules"), { recursive: true });
    await symlink(member, join(root, "node_modules", "middleware-resolver-fixture"), "junction");
    await symlink(join(workspace, "outside"), join(member, "escape"), "junction");
    const graph = createMiddlewareGraphResolver({
      root: await realpath(root),
      runtime: "react",
      development: true,
      provisional,
      watched,
    });
    const first = await graph.resolve(importer, "middleware-resolver-fixture", true);
    expect(first.resolved).toBe(await realpath(join(member, "first.ts")));
    expect((await graph.resolve(importer, "middleware-resolver-fixture", false)).resolved).toBe(
      await realpath(join(member, "server.ts")),
    );
    expect(watched.has(await realpath(manifest))).toBe(true);
    await expect(
      graph.resolve(first.resolved, "./nested/missing", true, first.packageRoot),
    ).rejects.toThrow();
    expect(provisional.has(join(await realpath(member), "nested", "missing.ts"))).toBe(true);
    await expect(
      graph.resolve(first.resolved, "../escape", true, first.packageRoot),
    ).rejects.toThrow();
    await expect(
      graph.resolve(first.resolved, "./escape/missing", true, first.packageRoot),
    ).rejects.toThrow();
    const outside = join(await realpath(workspace), "outside");
    expect([...provisional].some((file) => file.startsWith(outside))).toBe(false);
    await Bun.write(
      manifest,
      '{"name":"middleware-resolver-fixture","exports":{"browser":"./second.ts","default":"./server.ts"}}',
    );
    const next = createMiddlewareGraphResolver({
      root: await realpath(root),
      runtime: "react",
      development: true,
      provisional: new Set(),
      watched: new Set(),
    });
    expect((await next.resolve(importer, "middleware-resolver-fixture", true)).resolved).toBe(
      await realpath(join(member, "second.ts")),
    );
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test("middleware graph records an unresolved package manifest for recovery", async () => {
  const workspace = await mkdtemp(join(import.meta.dir, ".middleware-missing-package-"));
  const root = join(workspace, "app");
  const member = join(workspace, "middleware");
  const importer = join(root, "src", "layers.ts");
  const provisional = new Set<string>();
  try {
    await Promise.all([
      Bun.write(join(root, "package.json"), '{"type":"module"}'),
      Bun.write(importer, "export {};"),
      Bun.write(join(member, "package.json"), '{"name":"middleware-missing-fixture","exports":{}}'),
    ]);
    await mkdir(join(root, "node_modules"), { recursive: true });
    await symlink(member, join(root, "node_modules", "middleware-missing-fixture"), "junction");
    const graph = createMiddlewareGraphResolver({
      root: await realpath(root),
      runtime: "react",
      development: true,
      provisional,
      watched: new Set(),
    });
    await expect(
      graph.resolve(importer, "middleware-missing-fixture/guard", true),
    ).rejects.toThrow();
    expect(provisional.has(await realpath(join(member, "package.json")))).toBe(true);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test("middleware graph records contained missing package targets without watching escapes", async () => {
  const workspace = await mkdtemp(join(import.meta.dir, ".middleware-missing-target-"));
  const root = join(workspace, "app");
  const member = join(workspace, "middleware");
  const importer = join(root, "src", "layers.ts");
  const provisional = new Set<string>();
  try {
    await Promise.all([
      Bun.write(join(root, "package.json"), '{"type":"module"}'),
      Bun.write(importer, "export {};"),
      Bun.write(
        join(member, "package.json"),
        '{"name":"middleware-target-fixture","exports":{"./guard":{"browser":"./nested/browser.ts","default":"./escape/server.ts"}}}',
      ),
      Bun.write(join(workspace, "outside", "existing.ts"), "export {};"),
    ]);
    await mkdir(join(root, "node_modules"), { recursive: true });
    await symlink(member, join(root, "node_modules", "middleware-target-fixture"), "junction");
    await symlink(join(workspace, "outside"), join(member, "escape"), "junction");
    const graph = createMiddlewareGraphResolver({
      root: await realpath(root),
      runtime: "react",
      development: true,
      provisional,
      watched: new Set(),
    });
    await expect(
      graph.resolve(importer, "middleware-target-fixture/guard", true),
    ).rejects.toThrow();
    expect(provisional.has(join(await realpath(member), "nested", "browser.ts"))).toBe(true);
    const outside = await realpath(join(workspace, "outside"));
    expect([...provisional].some((file) => file.startsWith(outside))).toBe(false);
    await Bun.write(
      join(member, "package.json"),
      '{"name":"middleware-target-fixture","main":"./nested/main.js","browser":"./nested/client.js"}',
    );
    await expect(graph.resolve(importer, "middleware-target-fixture", true)).rejects.toThrow();
    expect(provisional.has(join(await realpath(member), "nested", "client.js"))).toBe(true);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test("middleware graph records scoped package manifests and matching wildcard targets", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".middleware-scoped-target-"));
  const importer = join(root, "src", "layers.ts");
  const packageDirectory = join(root, "node_modules", "@fixture", "middleware");
  const provisional = new Set<string>();
  try {
    await Promise.all([
      Bun.write(join(root, "package.json"), '{"type":"module"}'),
      Bun.write(importer, "export {};"),
      Bun.write(
        join(packageDirectory, "package.json"),
        '{"name":"@fixture/middleware","exports":{"./*":{"browser":"./browser/*.ts","default":"./server/*.ts"}}}',
      ),
    ]);
    const graph = createMiddlewareGraphResolver({
      root: await realpath(root),
      runtime: "react",
      development: true,
      provisional,
      watched: new Set(),
    });
    await expect(graph.resolve(importer, "@fixture/middleware/guard", true)).rejects.toThrow();
    expect(provisional.has(await realpath(join(packageDirectory, "package.json")))).toBe(true);
    expect(provisional.has(join(await realpath(packageDirectory), "browser", "guard.ts"))).toBe(
      true,
    );
    await expect(graph.resolve(importer, "@fixture/absent/guard", true)).rejects.toThrow();
    expect(
      provisional.has(
        join(await realpath(root), "node_modules", "@fixture", "absent", "package.json"),
      ),
    ).toBe(true);
    expect(
      provisional.has(
        join(await realpath(root), "node_modules", "@fixture", "unrelated", "package.json"),
      ),
    ).toBe(false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("middleware graph watches the app manifest for relative browser mappings", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".middleware-browser-mapping-"));
  const importer = join(root, "src", "layers.ts");
  const watched = new Set<string>();
  try {
    await Promise.all([
      Bun.write(
        join(root, "package.json"),
        '{"type":"module","browser":{"./src/guard.ts":"./src/browser.ts"}}',
      ),
      Bun.write(importer, "export {};"),
      Bun.write(join(root, "src", "guard.ts"), "export {};"),
      Bun.write(join(root, "src", "browser.ts"), "export {};"),
      Bun.write(join(root, "src", "browser-next.ts"), "export {};"),
    ]);
    const graph = createMiddlewareGraphResolver({
      root: await realpath(root),
      runtime: "react",
      development: true,
      provisional: new Set(),
      watched,
    });
    expect((await graph.resolve(importer, "./guard", true)).resolved).toBe(
      await realpath(join(root, "src", "browser.ts")),
    );
    expect(watched.has(await realpath(join(root, "package.json")))).toBe(true);
    await Bun.write(
      join(root, "package.json"),
      '{"type":"module","browser":{"./src/guard.ts":"./src/browser-next.ts"}}',
    );
    expect((await graph.resolve(importer, "./guard", true)).resolved).toBe(
      await realpath(join(root, "src", "browser-next.ts")),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test.each(["globalThis.__forgeUnprovenPath", "123n"])(
  "rejects unprovable dynamic import %s in imported server middleware",
  async (expression) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-unproven-middleware-"));
    try {
      await Bun.write(join(root, "package.json"), '{"type":"module"}');
      await Bun.write(
        join(root, "src/router.ts"),
        `
      import { createRouter } from "@tanstack/react-router";
      import { routeTree } from "virtual:tanstack-route-tree";
      export const getRouter = () => createRouter({ routeTree });
    `,
      );
      await Bun.write(
        join(root, "src/routes/__root.tsx"),
        `
      import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router";
      export const Route = createRootRoute({ component: () => <html><head/><body><Outlet/><Scripts/></body></html> });
    `,
      );
      await Bun.write(
        join(root, "src/guard.ts"),
        `
      import { createMiddleware } from "@tanstack/react-start";
      export const guard = createMiddleware({ type: "function" })
        .client(({ next }) => next())
        .server(async ({ next }) => { await import(${expression}); return next(); });
    `,
      );
      await Bun.write(
        join(root, "src/actions.ts"),
        `
      import { createServerFn } from "@tanstack/react-start";
      import { guard } from "./guard";
      export const action = createServerFn().middleware([guard]).handler(() => "private-action");
    `,
      );
      await Bun.write(
        join(root, "src/routes/index.tsx"),
        `
      import { createFileRoute } from "@tanstack/react-router";
      import { action } from "../actions";
      export const Route = createFileRoute("/")({ loader: () => action(), component: () => <p>ok</p> });
    `,
      );
      const suffix = process.platform === "win32" ? ".exe" : "";
      await expect(
        buildTanStackStart({
          root,
          outdir: "dist",
          rustCompiler: join(
            import.meta.dir,
            `../../crates/forge-start-compiler/target/debug/forge-start-compiler${suffix}`,
          ),
          serverFunctionModules: ["src/actions.ts"],
        }),
      ).rejects.toThrow("Unprovable dynamic middleware import");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  30_000,
);

test.each([
  "browser mapping",
  "package conditional exports",
  "direct package import",
  "escaped JSX package",
])(
  "projects reexported middleware with %s into native action graphs",
  async (resolution) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-imported-middleware-"));
    try {
      await Bun.write(
        join(root, "package.json"),
        JSON.stringify({
          type: "module",
          ...(resolution === "browser mapping" && {
            browser: {
              "./src/middleware.ts": "./src/browser-middleware.ts",
              "./src/effect.ts": "./src/browser-effect.ts",
            },
          }),
        }),
      );
      const middlewareDirectory =
        resolution === "browser mapping" ? "src" : "node_modules/middleware-condition-fixture";
      const extension =
        resolution === "browser mapping"
          ? "ts"
          : resolution === "escaped JSX package"
            ? "jsx"
            : "js";
      if (resolution !== "browser mapping") {
        await Bun.write(
          join(root, middlewareDirectory, "package.json"),
          JSON.stringify({
            name: "middleware-condition-fixture",
            type: "module",
            exports: {
              "./guard": {
                browser: `./browser-middleware.${extension}`,
                bun: "./middleware.js",
                default: "./fallback.js",
              },
            },
          }),
        );
        await Bun.write(
          join(root, middlewareDirectory, "fallback.js"),
          `
        import { createMiddleware } from "@tanstack/react-start";
        export const guard = createMiddleware({ type: "function" }).client(({ next }) => next({ sendContext: { prefix: "wrong-default:" } }));
      `,
        );
      }
      await Bun.write(
        join(root, "src/router.ts"),
        `
      import { createRouter } from "@tanstack/react-router";
      import { routeTree } from "virtual:tanstack-route-tree";
      export const getRouter = () => createRouter({ routeTree });
    `,
      );
      await Bun.write(
        join(root, "src/routes/__root.tsx"),
        `
      import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router";
      export const Route = createRootRoute({ component: () => <html><head/><body><Outlet/><Scripts/></body></html> });
    `,
      );
      if (resolution === "browser mapping") {
        await Bun.write(
          join(root, "src/effect.ts"),
          'export { layer as duplicate } from "./layers"; globalThis.middlewareOrder = [...(globalThis.middlewareOrder ?? []), "server-effect"];',
        );
        await Bun.write(
          join(root, "src/browser-effect.ts"),
          'export { layer as duplicate } from "./layers"; globalThis.middlewareOrder = [...(globalThis.middlewareOrder ?? []), "browser-effect"];',
        );
      }
      await Bun.write(
        join(
          root,
          middlewareDirectory,
          resolution === "browser mapping" ? `middleware.${extension}` : "server-implementation.js",
        ),
        `
      ${resolution === "browser mapping" ? 'import "./effect"; import "./effect"; globalThis.middlewareOrder.push("middleware");' : ""}
      import { createMiddleware } from "@tanstack/react-start";
      export const guard = createMiddleware({ type: "function" })
        .client(({ data, next }) => {
          if (data === "blocked") throw new Error("imported-client-denial");
          return next({ sendContext: { prefix: typeof window === "undefined" ? "imported-ssr:" : "imported-chrome:" } });
        })
        .server(({ context, next }) => next({ context: { trace: context.prefix + "private-guard:" } }));
    `,
      );
      if (resolution !== "browser mapping") {
        await Bun.write(
          join(root, middlewareDirectory, "middleware.js"),
          'export * from "./server-implementation.js";',
        );
      }
      await Bun.write(
        join(root, middlewareDirectory, `browser-middleware.${extension}`),
        `${resolution === "browser mapping" ? 'import "./effect"; import "./effect"; globalThis.middlewareOrder.push("middleware");' : ""}
       import { createMiddleware } from "@tanstack/react-start";
      ${resolution === "escaped JSX package" ? "void <span />;" : ""}
      export const guard = createMiddleware({ type: "function" }).client(({ data, next }) => {
         if (data === "blocked") throw new Error("imported-client-denial");
         return next({ sendContext: { prefix: "imported-chrome:" } });
       }).server(({ next }) => next({ context: { secret: "private-browser-guard" } }));`,
      );
      await Bun.write(
        join(root, "src/layers.ts"),
        `${resolution === "browser mapping" ? 'import "./effect"; globalThis.middlewareOrder.push("barrel");' : ""}
        export { guard as layer } from "${resolution === "browser mapping" ? "./middleware" : resolution === "escaped JSX package" ? "middleware-condition-fixture/\\u0067uard" : "middleware-condition-fixture/guard"}";`,
      );
      const layerImport =
        resolution === "direct package import"
          ? 'import { guard as layer } from "middleware-condition-fixture/guard";'
          : 'import { layer } from "./layers";';
      await Bun.write(
        join(root, "src/actions.ts"),
        `
      import { createServerFn } from "@tanstack/react-start";
      ${layerImport}
      export const action = createServerFn({ method: "POST" }).middleware([layer]).handler(({ context }) => context.trace + "private-action");
    `,
      );
      await Bun.write(
        join(root, "src/routes/index.tsx"),
        `
      import { useState } from "react";
      import { createFileRoute } from "@tanstack/react-router";
      import { action } from "../actions";
      ${resolution === "direct package import" ? layerImport : 'import { layer } from "../layers";'}
      ${resolution === "browser mapping" ? 'import { duplicate } from "../effect"; globalThis.cyclicMiddlewareIdentity = layer === duplicate; const originalClient = layer.options.client; layer.options.client = (options) => { globalThis.cyclicMiddlewareCalled = true; return originalClient(options); };' : ""}
      if (typeof window === "undefined") {
        const client = layer.options.client;
        layer.options.client = (options) => {
          globalThis.directMiddlewareCalled = true;
          return client(options);
        };
      }
      export const Route = createFileRoute("/")({ loader: async () => ({ result: await action(), directCalled: !!globalThis.directMiddlewareCalled }), component: Page });
      function Page() {
        const [result, setResult] = useState("waiting");
        async function call(data) {
          try { setResult(await action({ data })); } catch { setResult("denied"); }
        }
        return <><p>{Route.useLoaderData().result}</p><p id="identity">{String(Route.useLoaderData().directCalled)}</p><button id="allow" data-layer={typeof layer} onClick={() => call("allowed")}>Allow</button><button id="block" onClick={() => call("blocked")}>Block</button><output>{result}</output></>;
      }
    `,
      );
      const suffix = process.platform === "win32" ? ".exe" : "";
      const rustCompiler = join(
        import.meta.dir,
        `../../crates/forge-start-compiler/target/debug/forge-start-compiler${suffix}`,
      );
      Reflect.deleteProperty(globalThis, "middlewareOrder");
      Reflect.deleteProperty(globalThis, "cyclicMiddlewareIdentity");
      Reflect.deleteProperty(globalThis, "cyclicMiddlewareCalled");
      const result = await buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler,
        serverFunctionModules: ["src/actions.ts"],
      });
      expect(Reflect.has(globalThis, "middlewareOrder")).toBe(false);
      const expectedWatchFiles = [
        join(
          root,
          middlewareDirectory,
          `middleware.${resolution === "escaped JSX package" ? "js" : extension}`,
        ),
        join(root, middlewareDirectory, `browser-middleware.${extension}`),
        ...(resolution === "browser mapping"
          ? [join(root, "src/effect.ts"), join(root, "src/browser-effect.ts")]
          : [join(root, middlewareDirectory, "server-implementation.js")]),
        ...(resolution === "direct package import" ? [] : [join(root, "src/layers.ts")]),
      ];
      expect(result.workspaceWatchFiles).toEqual(
        expect.arrayContaining(await Promise.all(expectedWatchFiles.map((file) => realpath(file)))),
      );
      if (resolution !== "browser mapping") {
        expect(result.workspaceWatchFiles).not.toContain(
          await realpath(join(root, middlewareDirectory, "fallback.js")),
        );
      }
      let client = "";
      for await (const asset of new Bun.Glob("**/*.js").scan({
        cwd: join(root, "dist/public"),
      })) {
        client += await Bun.file(join(root, "dist/public", asset)).text();
      }
      expect(client).toContain("imported-chrome:");
      expect(client).not.toContain("private-guard:");
      expect(client).not.toContain("private-action");
      expect(client).not.toContain("private-browser-guard");
      if (resolution === "browser mapping") {
        expect(client).toContain("browser-effect");
        expect(client).not.toContain("server-effect");
        const serverSource = await Bun.file(result.serverEntry).text();
        expect(serverSource).toContain("server-effect");
        expect(serverSource).not.toContain("browser-effect");
        expect(serverSource).not.toContain("private-browser-guard");
      }
      const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
      const response = await handler.fetch(new Request("http://localhost/"));
      expect(response.status).toBe(200);
      const html = await response.text();
      expect(html).toContain("<p>imported-ssr:private-guard:private-action</p>");
      expect(html).toContain('<p id="identity">true</p>');
      if (resolution === "browser mapping") {
        expect(Reflect.get(globalThis, "middlewareOrder")).toEqual([
          "server-effect",
          "middleware",
          "barrel",
        ]);
        expect(Reflect.get(globalThis, "cyclicMiddlewareIdentity")).toBe(true);
        expect(Reflect.get(globalThis, "cyclicMiddlewareCalled")).toBe(true);
      }
      const methods: string[] = [];
      const server = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        fetch(request) {
          if (new URL(request.url).pathname.startsWith("/_serverFn/")) methods.push(request.method);
          return handler.fetch(request);
        },
      });
      try {
        await using browser = new Bun.WebView({ backend: "chrome" });
        await browser.navigate(server.url.href);
        for (let attempt = 0; attempt < 30; attempt++) {
          await browser.click("#allow");
          if (
            (await browser.evaluate('document.querySelector("output").textContent')) ===
            "imported-chrome:private-guard:private-action"
          )
            break;
          await Bun.sleep(50);
        }
        expect(await browser.evaluate('document.querySelector("output").textContent')).toBe(
          "imported-chrome:private-guard:private-action",
        );
        if (resolution === "browser mapping") {
          expect(await browser.evaluate("globalThis.middlewareOrder")).toEqual([
            "browser-effect",
            "middleware",
            "barrel",
          ]);
          expect(await browser.evaluate("globalThis.cyclicMiddlewareIdentity")).toBe(true);
          expect(await browser.evaluate("globalThis.cyclicMiddlewareCalled")).toBe(true);
        }
        expect(methods).toContain("POST");
        const beforeDenial = methods.length;
        for (let attempt = 0; attempt < 30; attempt++) {
          await browser.click("#block");
          if ((await browser.evaluate('document.querySelector("output").textContent')) === "denied")
            break;
          await Bun.sleep(50);
        }
        expect(await browser.evaluate('document.querySelector("output").textContent')).toBe(
          "denied",
        );
        expect(methods).toHaveLength(beforeDenial);
      } finally {
        await server.stop(true);
      }
    } finally {
      Reflect.deleteProperty(globalThis, "middlewareOrder");
      Reflect.deleteProperty(globalThis, "cyclicMiddlewareIdentity");
      Reflect.deleteProperty(globalThis, "cyclicMiddlewareCalled");
      await rm(root, { recursive: true, force: true });
    }
  },
  15_000,
);

test("dev watches only the current imported middleware graph and recovers after atomic saves", async () => {
  const workspace = await mkdtemp(join(import.meta.dir, ".native-imported-middleware-dev-"));
  const root = join(workspace, "app");
  const member = join(workspace, "middleware");
  const missingMember = join(workspace, "missing-middleware");
  const barrel = join(member, "index.ts");
  const first = join(member, "first.ts");
  const second = join(member, "second.ts");
  const missing = join(member, "new-directory", "missing.ts");
  const namedHelper = join(member, "named.ts");
  const dynamicHelper = join(member, "dynamic.ts");
  const rustCompiler = join(
    process.env.CARGO_TARGET_DIR ??
      join(import.meta.dir, "../../crates/forge-start-compiler/target"),
    "debug",
    `forge-start-compiler${process.platform === "win32" ? ".exe" : ""}`,
  );
  const plugin = join(import.meta.dir, "../../src/plugins/tanstack-start.ts").replaceAll("\\", "/");
  const middleware = (value: string) => `
    import { createMiddleware } from "@tanstack/react-start";
    export const guard = createMiddleware({ type: "function" })
      .client(({ next }) => next({ sendContext: { value: ${JSON.stringify(value)} } }))
      .server(({ context, next }) => next({ context: { value: context.value } }));
  `;
  let child: ReturnType<typeof Bun.spawn<"ignore", "pipe", "inherit">> | undefined;
  let browser: Bun.WebView | undefined;
  let socket: WebSocket | undefined;
  try {
    await Promise.all(
      Object.entries({
        [join(root, "package.json")]:
          '{"type":"module","browser":{"./src/relative-guard.ts":"./src/relative-browser-first.ts"}}',
        [join(root, "forge.config.ts")]:
          `import { tanstackStartPlugin } from ${JSON.stringify(plugin)}; export default { plugins: [tanstackStartPlugin], server: { port: 0 }, tanstackStart: { rustCompiler: ${JSON.stringify(rustCompiler)}, serverFunctionModules: ["src/actions.ts"] } };`,
        [join(root, "src/router.ts")]:
          'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
        [join(root, "src/routes/__root.tsx")]:
          'import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <html><head/><body><Outlet/><Scripts/></body></html> });',
        [join(root, "src/routes/index.tsx")]:
          'import { useEffect, useState } from "react"; import { createFileRoute } from "@tanstack/react-router"; import { action } from "../actions"; export const Route = createFileRoute("/")({ component: Page }); function Page() { const [ready, setReady] = useState(false); const [value, setValue] = useState(""); useEffect(() => setReady(true), []); return <><button disabled={!ready} onClick={async () => setValue(await action())}>Call</button><output>{value}</output></>; }',
        [join(root, "src/actions.ts")]:
          'import { createServerFn } from "@tanstack/react-start"; import { guard } from "./layers"; export const action = createServerFn().middleware([guard]).handler(({ context }) => context.value);',
        [join(root, "src/layers.ts")]: 'export { guard } from "middleware-watch-fixture";',
        [join(member, "package.json")]:
          '{"name":"middleware-watch-fixture","type":"module","exports":{"browser":"./index.ts","default":"./server-index.ts"}}',
        [barrel]: 'export { guard } from "./first";',
        [join(member, "server-index.ts")]: 'export { guard } from "./server-guard";',
        [join(member, "server-guard.ts")]: `
          import { createMiddleware } from "@tanstack/react-start";
          import { named } from "./named";
          import { type Missing } from "./type-only-missing";
          import { basename } from "path";
          export const guard = createMiddleware({ type: "function" })
            .client(({ next }) => next())
            .server(async ({ context, next }) => { void basename; return next({ context: { value: context.value + named() + (await import("./dynamic")).dynamic() } }); });
        `,
        [namedHelper]: 'export const named = () => "";',
        [dynamicHelper]: 'export const dynamic = () => "";',
        [first]: middleware("first"),
        [second]: middleware("second"),
        [join(missingMember, "package.json")]:
          '{"name":"middleware-recovery-fixture","type":"module","exports":{}}',
        [join(missingMember, "guard.ts")]: middleware("package-recovered"),
        [join(root, "src", "relative-guard.ts")]: middleware("relative-server"),
        [join(root, "src", "relative-browser-first.ts")]: middleware("relative-first"),
        [join(root, "src", "relative-browser-second.ts")]: middleware("relative-second"),
      }).map(([file, source]) => Bun.write(file, source)),
    );
    await mkdir(join(root, "node_modules"), { recursive: true });
    await symlink(member, join(root, "node_modules/middleware-watch-fixture"), "junction");
    await symlink(
      missingMember,
      join(root, "node_modules/middleware-recovery-fixture"),
      "junction",
    );
    child = Bun.spawn(
      [process.execPath, "--no-install", join(import.meta.dir, "../../bin/forge.ts"), "dev"],
      {
        cwd: root,
        stdin: "ignore",
        stdout: "pipe",
        stderr: "inherit",
      },
    );
    const deadline = AbortSignal.timeout(110_000);
    const terminate = () => child?.kill();
    deadline.addEventListener("abort", terminate, { once: true });
    const reader = child.stdout.getReader();
    let url = "";
    try {
      let output = "";
      while (!url) {
        const { value, done } = await reader.read();
        if (done) throw new Error(`Start dev exited before listening: ${output}`);
        output += new TextDecoder().decode(value);
        url = output.match(/http:\/\/\S+/)?.[0] ?? "";
      }
    } finally {
      reader.releaseLock();
    }
    const endpoint = new URL("/_hmr", url);
    endpoint.protocol = "ws:";
    const connection = (socket = new WebSocket(endpoint));
    const next = (type: "open" | "message") =>
      new Promise<Event>((resolve, reject) => {
        if (deadline.aborted) return reject(deadline.reason);
        connection.addEventListener(type, resolve, { once: true, signal: deadline });
        deadline.addEventListener("abort", () => reject(deadline.reason), { once: true });
      });
    await next("open");
    const change = async (
      edit: () => Promise<unknown>,
      type: "update" | "error",
      label: string = type,
    ) => {
      const event = next("message");
      await edit();
      const received = await Promise.race([
        event,
        Bun.sleep(5000).then(() => {
          throw new Error(`Timed out waiting for middleware ${label}`);
        }),
      ]);
      expect(JSON.parse((received as MessageEvent).data).type).toBe(type);
    };
    browser = new Bun.WebView({ backend: { type: "chrome", url: false } });
    await browser.navigate(url);
    const view = browser;
    const waitFor = (expression: string) =>
      view.evaluate(`new Promise((resolve, reject) => {
      const check = () => { if (${expression}) { observer.disconnect(); clearTimeout(timeout); resolve(true); } };
      const observer = new MutationObserver(check);
      const timeout = setTimeout(() => { observer.disconnect(); reject(new Error("Browser condition timed out")); }, 5000);
      observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true }); check();
    })`);
    const call = async (value: string) => {
      await waitFor('document.querySelector("button:enabled")');
      await view.click("button");
      await waitFor(`document.querySelector("output")?.textContent === ${JSON.stringify(value)}`);
    };
    const reloadScript = () =>
      view.evaluate(
        'document.querySelector(\'script[src*="browser-reload"]\')?.getAttribute("src")',
      );
    await call("first");
    let version = await reloadScript();
    expect(version).toBeTruthy();
    const reloaded = async () => {
      const timeout = AbortSignal.timeout(5000);
      while (!timeout.aborted) {
        const nextVersion = await reloadScript().catch((error: unknown) => {
          if (!String(error).includes("Inspected target navigated or closed")) throw error;
        });
        if (nextVersion && nextVersion !== version) {
          version = nextVersion;
          return;
        }
        await Bun.sleep(25);
      }
      throw new Error("Chrome did not reload to a new Start generation");
    };
    await change(() => Bun.write(namedHelper, 'export const named = () => ":named";'), "update");
    await reloaded();
    await call("first:named");
    await change(
      () => Bun.write(dynamicHelper, 'export const dynamic = () => ":dynamic";'),
      "update",
    );
    await reloaded();
    await call("first:named:dynamic");
    await change(() => Bun.write(dynamicHelper, "export const dynamic = ;"), "error");
    expect(await reloadScript()).toBe(version);
    await view.navigate(url);
    await call("first:named:dynamic");
    await change(
      () => Bun.write(dynamicHelper, 'export const dynamic = () => ":dynamic";'),
      "update",
    );
    await reloaded();
    await call("first:named:dynamic");
    await change(() => Bun.write(first, middleware("edited")), "update");
    await reloaded();
    await call("edited:named:dynamic");
    await change(
      () =>
        Bun.write(
          join(root, "src/layers.ts"),
          'export { guard } from "middleware-watch-fixture";\n',
        ),
      "update",
    );
    const duplicate = new Promise<boolean>((resolve) =>
      connection.addEventListener("message", () => resolve(true), { once: true, signal: deadline }),
    );
    await reloaded();
    expect(await Promise.race([duplicate, Bun.sleep(1000).then(() => false)])).toBe(false);
    await change(() => Bun.write(first, "export const guard = ;"), "error");
    expect(await reloadScript()).toBe(version);
    await view.navigate(url);
    await call("edited:named:dynamic");
    const save = `${first}.tmp`;
    await Bun.write(save, middleware("recovered"));
    await change(() => rename(save, first), "update");
    await reloaded();
    await call("recovered:named:dynamic");
    await Bun.write(second, "export const guard = ;");
    await change(() => Bun.write(barrel, 'export { guard } from "./second";'), "error");
    await change(() => Bun.write(first, middleware("still watched")), "error");
    expect(await reloadScript()).toBe(version);
    await view.navigate(url);
    await call("recovered:named:dynamic");
    await change(() => Bun.write(second, middleware("second")), "update");
    await reloaded();
    await call("second:named:dynamic");
    const unexpected = new Promise<boolean>((resolve) =>
      connection.addEventListener("message", () => resolve(true), { once: true, signal: deadline }),
    );
    await Promise.all([
      Bun.write(first, middleware("old")),
      Bun.write(join(member, "sibling.ts"), "export {};"),
    ]);
    expect(await Promise.race([unexpected, Bun.sleep(1000).then(() => false)])).toBe(false);
    expect(await reloadScript()).toBe(version);
    await change(
      () => Bun.write(barrel, 'export { guard } from "./new-directory/missing";'),
      "error",
    );
    expect(await reloadScript()).toBe(version);
    await view.navigate(url);
    await call("second:named:dynamic");
    await change(
      () => Bun.write(missing, middleware("created")),
      "update",
      "missing-file recovery",
    );
    await reloaded();
    await call("created:named:dynamic");
    await change(
      () =>
        Bun.write(
          join(member, "package.json"),
          '{"name":"middleware-watch-fixture","type":"module","exports":{"browser":"./first.ts","default":"./server-index.ts"}}',
        ),
      "update",
      "package export change",
    );
    const duplicateManifest = new Promise<boolean>((resolve) =>
      connection.addEventListener("message", () => resolve(true), { once: true, signal: deadline }),
    );
    await reloaded();
    await call("old:named:dynamic");
    expect(await Promise.race([duplicateManifest, Bun.sleep(1000).then(() => false)])).toBe(false);
    await change(
      () =>
        Bun.write(
          join(root, "src/layers.ts"),
          'export { guard } from "middleware-recovery-fixture/guard";',
        ),
      "error",
      "missing package export",
    );
    expect(await reloadScript()).toBe(version);
    await view.navigate(url);
    await call("old:named:dynamic");
    await change(
      () =>
        Bun.write(
          join(missingMember, "package.json"),
          '{"name":"middleware-recovery-fixture","type":"module","exports":{"./guard":"./guard.ts"}}',
        ),
      "update",
      "package manifest recovery",
    );
    await reloaded();
    await call("package-recovered");
    await change(
      () =>
        Bun.write(
          join(missingMember, "package.json"),
          '{"name":"middleware-recovery-fixture","type":"module","exports":{"./guard":"./new-target/guard.ts"}}',
        ),
      "error",
      "missing package target",
    );
    expect(await reloadScript()).toBe(version);
    await view.navigate(url);
    await call("package-recovered");
    await change(
      () =>
        Bun.write(join(missingMember, "new-target", "guard.ts"), middleware("target-recovered")),
      "update",
      "package target recovery",
    );
    await reloaded();
    await call("target-recovered");
    await change(
      () => Bun.write(join(root, "src/layers.ts"), 'export { guard } from "./relative-guard";'),
      "update",
      "relative middleware",
    );
    await reloaded();
    await call("relative-first");
    await change(
      () =>
        Bun.write(
          join(root, "package.json"),
          '{"type":"module","browser":{"./src/relative-guard.ts":"./src/relative-browser-second.ts"}}',
        ),
      "update",
      "app browser mapping change",
    );
    await reloaded();
    await call("relative-second");
    deadline.removeEventListener("abort", terminate);
  } finally {
    socket?.close();
    browser?.close();
    child?.kill();
    await child?.exited;
    await rm(workspace, { recursive: true, force: true });
  }
}, 125_000);

test.each(["browser traversal", "server traversal", "browser symlink", "server symlink"])(
  "rejects middleware package escapes via %s without watching the escaped file",
  async (scenario) => {
    const workspace = await mkdtemp(
      join(import.meta.dir, ".native-imported-middleware-containment-"),
    );
    const root = join(workspace, "app");
    const member = join(workspace, "middleware");
    const outside = join(workspace, "outside", "outside.ts");
    const browser = scenario.startsWith("browser");
    const dependency = scenario.endsWith("symlink") ? "./escape/outside" : "../outside/outside";
    const provisionalMiddlewareFiles = new Set<string>();
    try {
      await Promise.all(
        Object.entries({
          [join(root, "package.json")]: '{"type":"module"}',
          [join(root, "src/router.ts")]: "export const getRouter = () => ({});",
          [join(root, "src/actions.ts")]:
            'import { createServerFn } from "@tanstack/react-start"; import { guard } from "middleware-containment-fixture"; export const action = createServerFn().middleware([guard]).handler(() => "ok");',
          [join(member, "package.json")]:
            '{"name":"middleware-containment-fixture","type":"module","exports":{"browser":"./browser.ts","default":"./server.ts"}}',
          [join(member, "browser.ts")]: browser
            ? `export { guard } from ${JSON.stringify(dependency)};`
            : 'import { createMiddleware } from "@tanstack/react-start"; export const guard = createMiddleware({ type: "function" }).client(({ next }) => next());',
          [join(member, "server.ts")]:
            `import { createMiddleware } from "@tanstack/react-start"; import { helper } from ${JSON.stringify(dependency)}; export const guard = createMiddleware({ type: "function" }).server(({ next }) => next({ context: { value: helper() } }));`,
          [outside]:
            'import { createMiddleware } from "@tanstack/react-start"; export const helper = () => "outside"; export const guard = createMiddleware({ type: "function" }).client(({ next }) => next());',
        }).map(([file, source]) => Bun.write(file, source)),
      );
      await mkdir(join(root, "node_modules"), { recursive: true });
      await symlink(member, join(root, "node_modules/middleware-containment-fixture"), "junction");
      if (scenario.endsWith("symlink"))
        await symlink(join(workspace, "outside"), join(member, "escape"), "junction");
      await expect(
        buildTanStackStart({
          root,
          outdir: "dist",
          rustCompiler: join(
            import.meta.dir,
            `../../crates/forge-start-compiler/target/debug/forge-start-compiler${process.platform === "win32" ? ".exe" : ""}`,
          ),
          serverFunctionModules: ["src/actions.ts"],
          provisionalMiddlewareFiles,
        }),
      ).rejects.toThrow("Unsupported middleware path");
      expect(provisionalMiddlewareFiles.has(await realpath(outside))).toBe(false);
      expect(await Bun.file(join(root, "dist/server.mjs")).exists()).toBe(false);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  },
  15_000,
);

test.each(["solid", "vue"] as const)(
  "executes conditional package middleware in %s Start",
  async (framework) => {
    const root = await mkdtemp(
      join(import.meta.dir, `../tanstack-start-${framework}/.native-imported-middleware-`),
    );
    try {
      await Bun.write(
        join(root, "package.json"),
        JSON.stringify({
          type: "module",
          dependencies: { [`@tanstack/${framework}-start`]: "1.170.1" },
        }),
      );
      if (framework === "vue") await Bun.write(join(root, "tsr.config.json"), '{"target":"vue"}');
      await Bun.write(
        join(root, "node_modules/middleware-condition-fixture/package.json"),
        JSON.stringify({
          type: "module",
          exports: {
            "./guard": { browser: "./browser.ts", bun: "./server.ts", default: "./fallback.ts" },
          },
        }),
      );
      await Bun.write(
        join(root, "node_modules/middleware-condition-fixture/fallback.ts"),
        `
      import { createMiddleware } from "@tanstack/${framework}-start";
      export const guard = createMiddleware({ type: "function" }).client(({ next }) => next({ sendContext: { branch: "wrong-default:" } }));
    `,
      );
      await Bun.write(
        join(root, "node_modules/middleware-condition-fixture/server.ts"),
        `
      import { createMiddleware } from "@tanstack/${framework}-start";
      export const guard = createMiddleware({ type: "function" })
        .client(({ next }) => next({ sendContext: { branch: "ssr-condition:" } }))
        .server(({ context, next }) => next({ context: { trace: context.branch + "private-provider:" } }));
    `,
      );
      await Bun.write(
        join(root, "node_modules/middleware-condition-fixture/browser.ts"),
        `
      import { createMiddleware } from "@tanstack/${framework}-start";
      export const guard = createMiddleware({ type: "function" })
        .client(({ next }) => next({ sendContext: { branch: "browser-condition:" } }))
        .server(({ next }) => next({ context: { secret: "private-browser-callback" } }));
    `,
      );
      await Bun.write(
        join(root, "src/layers.ts"),
        'export { guard as layer } from "middleware-condition-fixture/guard";',
      );
      await Bun.write(
        join(root, "src/actions.ts"),
        `
      import { createServerFn } from "@tanstack/${framework}-start";
      import { layer } from "./layers";
      export const action = createServerFn({ method: "POST" }).middleware([layer]).handler(({ context }) => context.trace + "private-action");
    `,
      );
      await Bun.write(
        join(root, "src/router.ts"),
        `
      import { createRouter } from "@tanstack/${framework}-router";
      import { routeTree } from "virtual:tanstack-route-tree";
      export const getRouter = () => createRouter({ routeTree });
    `,
      );
      const identity = `
      import { layer } from "../layers";
      if (typeof window === "undefined") {
        const client = layer.options.client;
        layer.options.client = (options) => { globalThis.directMiddlewareCalled = true; return client(options); };
      }
    `;
      if (framework === "solid") {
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
        import { createSignal, onMount } from "solid-js";
        import { action } from "../actions";
        ${identity}
        export const Route = createFileRoute("/")({ loader: async () => ({ result: await action(), identity: !!globalThis.directMiddlewareCalled }), component: Page });
        function Page() {
          const data = Route.useLoaderData();
          const [ready, setReady] = createSignal(false);
          const [value, setValue] = createSignal(data().result);
          onMount(() => setReady(true));
          return <><p id="identity">{String(data().identity)}</p><button id="rpc" data-ready={ready()} onClick={async () => setValue(await action())}>Call</button><output>{value()}</output></>;
        }
      `,
        );
      } else {
        await Bun.write(
          join(root, "src/routes/__root.ts"),
          `
        import { Body, createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/vue-router";
        import { h } from "vue";
        export const Route = createRootRoute({ component: () => h("html", [h("head", [h(HeadContent)]), h(Body, null, { default: () => [h(Outlet), h(Scripts)] })]) });
      `,
        );
        await Bun.write(
          join(root, "src/routes/index.ts"),
          `
        import { createFileRoute } from "@tanstack/vue-router";
        import { action } from "../actions";
        ${identity}
        export const Route = createFileRoute("/")({ loader: async () => ({ result: await action(), identity: !!globalThis.directMiddlewareCalled }) });
      `,
        );
        await Bun.write(
          join(root, "src/routes/index.component.vue"),
          `
        <script setup lang="ts">
        import { onMounted, ref } from "vue";
        import { action } from "../actions";
        import { Route } from "./index";
        const data = Route.useLoaderData();
        const value = ref(data.value.result);
        const ready = ref(false);
        onMounted(() => { ready.value = true; });
        async function call() { value.value = await action(); }
        </script>
        <template><p id="identity">{{ String(data.identity) }}</p><button id="rpc" :data-ready="ready" @click="call">Call</button><output>{{ value }}</output></template>
      `,
        );
      }
      const result = await buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler: join(
          import.meta.dir,
          `../../crates/forge-start-compiler/target/debug/forge-start-compiler${process.platform === "win32" ? ".exe" : ""}`,
        ),
        serverFunctionModules: ["src/actions.ts"],
      });
      for await (const asset of new Bun.Glob("**/*.js").scan(join(root, "dist/public"))) {
        const source = await Bun.file(join(root, "dist/public", asset)).text();
        expect(source).not.toContain("private-provider:");
        expect(source).not.toContain("private-action");
        expect(source).not.toContain("private-browser-callback");
      }
      const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
      using server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: handler.fetch });
      const html = await (await fetch(server.url)).text();
      expect(html).toContain("ssr-condition:private-provider:private-action");
      expect(html).toContain('id="identity">true</p>');
      await using browser = new Bun.WebView({ backend: "chrome" });
      await browser.navigate(server.url.href);
      for (let attempt = 0; attempt < 100; attempt++) {
        if ((await browser.evaluate('document.querySelector("#rpc")?.dataset.ready')) === "true")
          break;
        await Bun.sleep(50);
      }
      expect(await browser.evaluate('document.querySelector("#rpc")?.dataset.ready')).toBe("true");
      await browser.click("#rpc");
      for (let attempt = 0; attempt < 100; attempt++) {
        if (
          (await browser.evaluate('document.querySelector("output")?.textContent')) ===
          "browser-condition:private-provider:private-action"
        )
          break;
        await Bun.sleep(50);
      }
      expect(await browser.evaluate('document.querySelector("output")?.textContent')).toBe(
        "browser-condition:private-provider:private-action",
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  20_000,
);

test.each([
  {
    name: "unresolved cyclic reexports",
    layers: `export { guard as layer } from "./middleware";`,
    middleware: `export { layer as guard } from "./layers";`,
    error: "Forge Rust compiler could not project middleware layer",
  },
  {
    name: "mutable middleware",
    layers: `export { guard as layer } from "./middleware";`,
    middleware: `import { createMiddleware } from "@tanstack/react-start";
      export let guard = createMiddleware({ type: "function" }).client(({ next }) => next());
      guard = createMiddleware({ type: "function" }).client(({ next }) => next());`,
    error: "Forge Rust compiler could not project middleware layer",
  },
  {
    name: "opaque middleware factory",
    layers: `export { guard as layer } from "./middleware";`,
    middleware: `import { createMiddleware } from "@tanstack/react-start";
      const makeGuard = () => createMiddleware({ type: "function" }).client(({ next }) => next());
      export const guard = makeGuard();`,
    error: "Forge Rust compiler could not project middleware layer",
  },
  {
    name: "cyclic middleware graph",
    layers: `export { guard as layer } from "./middleware";`,
    middleware: `import { createMiddleware } from "@tanstack/react-start";
      export const guard = createMiddleware({ type: "function" }).middleware([guard]).client(({ next }) => next());`,
    error: "Forge Rust compiler could not project middleware layer",
  },
  {
    name: "private server import graph",
    layers: `export { guard as layer } from "./middleware";`,
    middleware: `import { createMiddleware } from "@tanstack/react-start";
      import { privateValue } from "./private.server";
      export const guard = createMiddleware({ type: "function" })
        .server(({ next }) => next({ context: { value: privateValue() } }));`,
    error: "Forge Rust compiler could not project middleware layer",
  },
  {
    name: "ambiguous star reexports",
    layers: `export * from "./middleware"; export * from "./other";`,
    middleware: `import { createMiddleware } from "@tanstack/react-start";
      export const layer = createMiddleware({ type: "function" }).client(({ next }) => next());`,
    error: "Forge Rust compiler could not project middleware layer",
  },
  {
    name: "duplicate middleware references",
    layers: `export { guard as layer } from "./middleware";`,
    middleware: `import { createMiddleware } from "@tanstack/react-start";
      export const guard = createMiddleware({ type: "function" }).client(({ next }) => next());`,
    actionLayers: "layer, layer",
    error: "Forge Rust compiler could not lower src/actions.ts",
  },
])(
  "rejects imported middleware with $name",
  async ({ layers, middleware, error, actionLayers = "layer" }) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-imported-middleware-negative-"));
    try {
      await Bun.write(join(root, "package.json"), '{"type":"module"}');
      await Bun.write(join(root, "src/router.ts"), `export const getRouter = () => ({});`);
      await Bun.write(
        join(root, "src/actions.ts"),
        `import { createServerFn } from "@tanstack/react-start";
       import { layer } from "./layers";
      export const action = createServerFn().middleware([${actionLayers}]).handler(() => "private-action");`,
      );
      await Bun.write(join(root, "src/layers.ts"), layers);
      await Bun.write(join(root, "src/middleware.ts"), middleware);
      await Bun.write(
        join(root, "src/other.ts"),
        `import { createMiddleware } from "@tanstack/react-start"; export const layer = createMiddleware({ type: "function" }).client(({ next }) => next());`,
      );
      await Bun.write(
        join(root, "src/private.server.ts"),
        `export { privateValue } from "./private-leaf.server";`,
      );
      await Bun.write(
        join(root, "src/private-leaf.server.ts"),
        `export const privateValue = () => "private-server-import-graph";`,
      );
      const suffix = process.platform === "win32" ? ".exe" : "";
      await expect(
        buildTanStackStart({
          root,
          outdir: "dist",
          rustCompiler: join(
            import.meta.dir,
            `../../crates/forge-start-compiler/target/debug/forge-start-compiler${suffix}`,
          ),
          serverFunctionModules: ["src/actions.ts"],
        }),
      ).rejects.toThrow(error);
      expect(await Bun.file(join(root, "dist/server.mjs")).exists()).toBe(false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  15_000,
);
