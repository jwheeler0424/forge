import { expect, spyOn, test } from "bun:test";
import { renameSync, unlinkSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build.ts";
import {
  lowerRustStartFunctions,
  parseRustStartSelectorFrame,
} from "../../../src/plugins/tanstack-start-rust.ts";

function compilerPath(targetDir: string | null | undefined = process.env.CARGO_TARGET_DIR) {
  return resolve(
    targetDir ?? join(import.meta.dir, "../../../crates/forge-start-compiler/target"),
    "debug",
    `forge-start-compiler${process.platform === "win32" ? ".exe" : ""}`,
  );
}

const rustCompiler = compilerPath();

test("compiler selection does not bypass CARGO_TARGET_DIR", async () => {
  const source = await Bun.file(import.meta.path).text();
  expect(source.includes(["../../../crates/forge-start-compiler/target", "debug"].join("/"))).toBe(
    false,
  );
  const executable = `forge-start-compiler${process.platform === "win32" ? ".exe" : ""}`;
  expect(compilerPath("custom-target")).toBe(
    join(process.cwd(), "custom-target", "debug", executable),
  );
  const absoluteTarget = join(process.cwd(), "absolute-target");
  expect(compilerPath(absoluteTarget)).toBe(join(absoluteTarget, "debug", executable));
  expect(compilerPath(null)).toBe(
    join(import.meta.dir, "../../../crates/forge-start-compiler/target", "debug", executable),
  );
});

async function expectPrivateClientAsset(
  assetUrl: URL,
  expectedContents: string,
  privateMarkers: RegExp,
) {
  const response = await fetch(assetUrl);
  expect(response.status).toBe(200);
  const contents = await response.text();
  expect(contents).toBe(expectedContents);
  expect(contents).not.toMatch(privateMarkers);

  const advertisedMaps = [
    response.headers.get("SourceMap"),
    response.headers.get("X-SourceMap"),
    ...Array.from(
      contents.matchAll(/[#@]\s*sourceMappingURL\s*=\s*([^\s*]+)/gi),
      (match) => match[1]!,
    ),
  ].filter((value): value is string => value !== null);
  const mapResponses = await Promise.all(
    [...new Set([`${assetUrl.pathname}.map`, ...advertisedMaps])].map(async (reference) => {
      const mapUrl = new URL(reference, assetUrl);
      expect(mapUrl.protocol === "data:" || mapUrl.origin === assetUrl.origin).toBe(true);
      const mapResponse = await fetch(mapUrl);
      return { status: mapResponse.status, contents: await mapResponse.text() };
    }),
  );
  for (const mapResponse of mapResponses) {
    expect(mapResponse.contents).not.toMatch(privateMarkers);
    expect(mapResponse.status).toBe(404);
  }
  expect(advertisedMaps).toEqual([]);
  expect(contents).not.toMatch(/data:application\/json/i);
}

test("client privacy check rejects an unadvertised marker-free 200 map", async () => {
  const contents = "console.log('client');";
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      if (new URL(request.url).pathname === "/nested/client.js") return new Response(contents);
      return new Response(
        '{"version":3,"sources":["actions.ts"],"names":[],"mappings":"AAAA","sourcesContent":["private\\u002dfirst"]}',
        { headers: { "content-type": "application/json" } },
      );
    },
  });
  try {
    await expect(
      expectPrivateClientAsset(new URL("/nested/client.js", server.url), contents, /private-/),
    ).rejects.toThrow();
  } finally {
    await server.stop(true);
  }
});

test("client privacy check rejects marker-free maps advertised in headers and comments", async () => {
  const requested: string[] = [];
  const contents = "console.log('client');\n//# sourceMappingURL=comment.map";
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const path = new URL(request.url).pathname;
      requested.push(path);
      if (path === "/nested/client.js") {
        return new Response(contents, {
          headers: { SourceMap: "header.map", "X-SourceMap": "legacy.map" },
        });
      }
      if (path === "/nested/client.js.map") return new Response(null, { status: 404 });
      return Response.json({
        version: 3,
        sources: [],
        names: [],
        mappings: "",
        sourcesContent: [],
      });
    },
  });
  try {
    await expect(
      expectPrivateClientAsset(new URL("/nested/client.js", server.url), contents, /private-/),
    ).rejects.toThrow();
    expect(requested.sort()).toEqual([
      "/nested/client.js",
      "/nested/client.js.map",
      "/nested/comment.map",
      "/nested/header.map",
      "/nested/legacy.map",
    ]);
  } finally {
    await server.stop(true);
  }
});

test.each([
  ["shared import", "./guard.server.ts", 6, "retry"],
  ["unsupported lowering", "./guard", 1, "retry"],
  ["unsafe browser projection", "./guard.server.ts", 6, "projection"],
  ["invalid browser source", "./guard.server.ts", 6, "parse"],
  ["reentrant server graph", "./guard.server.ts", 6, "reentry"],
  ["unprovable server import", "./guard.server.ts", 6, "dynamic"],
  ["unsupported server leaf", "./guard.server.ts", 6, "leaf"],
  ["unprovable import in unsupported server leaf", "./guard.server.ts", 6, "leaf-dynamic"],
])(
  "preserves the initial %s diagnostic when projected retries fail",
  async (_kind, importPath, initialExit, failure) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-shared-diagnostic-"));
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "__forgeDiagnosticExecuted");
    const reads: string[] = [];
    const guard =
      'import { createMiddleware } from "@tanstack/react-start"; export const guard = createMiddleware({ type: "function" }).client(({ next }) => next()).server(({ next }) => next());';
    const source = `import { createMiddleware, createServerFn } from "@tanstack/react-start";
    import { guard } from ${JSON.stringify(importPath)};
    const client = createMiddleware({ type: "function" }).client(({ next }) => next());
    const group = createMiddleware({ type: "function" }).middleware(globalThis.flip ? [client] : []);
    export const first = createServerFn().middleware([group]).handler(() => guard());
    export const second = createServerFn().middleware([group]).handler(() => 2);`;
    try {
      Object.defineProperty(globalThis, "__forgeDiagnosticExecuted", {
        configurable: true,
        set() {
          reads.push("executed");
        },
      });
      await Promise.all(
        Object.entries({
          [join(root, "package.json")]:
            '{"type":"module","browser":{"./src/guard.server.ts":"./src/guard.ts"}}',
          [join(root, "src/router.ts")]:
            'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
          [join(root, "src/routes/__root.tsx")]:
            'import { createRootRoute, Outlet } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <Outlet/> });',
          [join(root, "src/routes/index.tsx")]:
            'import { createFileRoute } from "@tanstack/react-router"; export const Route = createFileRoute("/")({ component: () => null });',
          [join(root, "src/guard.ts")]:
            failure === "projection"
              ? `${guard.replace("export const guard", "export let guard")} guard = globalThis.__forgeDiagnosticExecuted;`
              : failure === "parse"
                ? "export const = ;"
                : guard,
          [join(root, "src/guard.server.ts")]:
            failure === "reentry"
              ? `${guard} export { first } from "./actions";`
              : failure === "dynamic"
                ? `${guard} void import(globalThis.__forgeDiagnosticPath);`
                : failure === "leaf" || failure === "leaf-dynamic"
                  ? `${guard} globalThis.__forgeDiagnosticExecuted = true; ${failure === "leaf-dynamic" ? "void import(globalThis.__forgeDiagnosticPath);" : ""}`
                  : guard,
          [join(root, "src/actions.ts")]: source,
        }).map(([file, contents]) => Bun.write(file, contents)),
      );
      await expect(lowerRustStartFunctions(rustCompiler, "src/actions.ts", source)).rejects.toThrow(
        `(exit ${initialExit})`,
      );
      await expect(
        lowerRustStartFunctions(
          rustCompiler,
          "src/actions.ts",
          source,
          "react",
          "forge-start:middleware:test",
          "shared",
        ),
      ).rejects.toThrow("(exit 1)");
      const diagnostic =
        failure === "projection"
          ? "could not project middleware guard"
          : failure === "parse"
            ? "Unexpected token"
            : failure === "reentry"
              ? "Middleware graph re-enters action module"
              : failure === "dynamic" || failure === "leaf-dynamic"
                ? "Unprovable dynamic middleware import"
                : initialExit === 6
                  ? "(exit 6): shared dynamic middleware cannot use runtime imports"
                  : "(exit 1)";
      const build = buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler,
        serverFunctionModules: ["src/actions.ts"],
      });
      await expect(build).rejects.toThrow(diagnostic);
      expect(reads).toEqual([]);
      expect(await Bun.file(join(root, "dist/server.mjs")).exists()).toBe(false);
    } finally {
      if (descriptor) Object.defineProperty(globalThis, "__forgeDiagnosticExecuted", descriptor);
      else Reflect.deleteProperty(globalThis, "__forgeDiagnosticExecuted");
      await rm(root, { recursive: true, force: true });
    }
  },
  30_000,
);

test("lowers shared dynamic imported middleware with target-specific resolution", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-shared-imported-success-"));
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "__forgeSharedImportedEnabled");
  const eventsDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "__forgeSharedImportedEvents",
  );
  try {
    Object.defineProperty(globalThis, "__forgeSharedImportedEnabled", {
      configurable: true,
      value: true,
    });
    Object.defineProperty(globalThis, "__forgeSharedImportedEvents", {
      configurable: true,
      value: [],
    });
    await Bun.write(
      join(root, "package.json"),
      '{"type":"module","browser":{"./src/guard.ts":"./src/guard.client.ts"}}',
    );
    await Bun.write(
      join(root, "src/router.ts"),
      'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
    );
    await Bun.write(
      join(root, "src/routes/__root.tsx"),
      'import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <html><head><script dangerouslySetInnerHTML={{ __html: "globalThis.__forgeSharedImportedEnabled = true; globalThis.__forgeSharedImportedEvents = [];" }}/></head><body><Outlet/><Scripts/></body></html> });',
    );
    await Bun.write(
      join(root, "src/guard.ts"),
      'import { createMiddleware } from "@tanstack/react-start"; export const guard = createMiddleware({ type: "function" }).client(({ next }) => next({ sendContext: { trace: "ssr:" } })).server(({ context, next }) => next({ context: { trace: context.trace + "private-middleware:" } }));',
    );
    await Bun.write(
      join(root, "src/guard.client.ts"),
      'import { createMiddleware } from "@tanstack/react-start"; export const guard = createMiddleware({ type: "function" }).client(({ next }) => next({ sendContext: { trace: "browser:" } })).server(({ next }) => next({ context: { trace: "private-client-server" } }));',
    );
    await Bun.write(
      join(root, "src/actions.ts"),
      'import { createServerFn, createMiddleware } from "@tanstack/react-start"; import { guard } from "./guard"; const choice = globalThis.__forgeSharedImportedEnabled; const group = createMiddleware({ type: "function" }).middleware(choice ? [guard] : []); export const first = createServerFn().middleware([group]).handler(({ context }) => context.trace + "private-first"); export const second = createServerFn().middleware([group]).handler(({ context }) => context.trace + "private-second");',
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      `import { useEffect, useState } from "react"; import { createFileRoute } from "@tanstack/react-router"; import { first, second } from "../actions"; import { guard } from "../guard";
      const original = guard.options.client; let calls = 0; guard.options.client = async (options) => { const call = ++calls; globalThis.__forgeSharedImportedEvents.push("start:" + call); const result = await original(options); globalThis.__forgeSharedImportedEvents.push("end:" + call); return result; };
      export const Route = createFileRoute("/")({ loader: async () => [await first(), await second()], component: Page });
      function Page() { const values = Route.useLoaderData(); const [result, setResult] = useState("waiting"); useEffect(() => { document.body.dataset.ready = "true"; }, []); return <><p>{values.join("|")}</p><button id="run" onClick={async () => setResult([await first(), await second()].join("|"))}>Run</button><output>{result}</output></>; }`,
    );
    const result = await buildTanStackStart({
      root,
      outdir: "dist",
      rustCompiler,
      serverFunctionModules: ["src/actions.ts"],
    });
    const clientScripts: string[] = [];
    for await (const asset of new Bun.Glob("**/*").scan({
      cwd: join(root, "dist/public"),
      onlyFiles: true,
    })) {
      expect(asset).not.toMatch(/\.map$/i);
      const contents = await Bun.file(join(root, "dist/public", asset)).text();
      const privateLeak = contents.match(/private-(middleware|client-server|first|second)/)?.[0];
      if (privateLeak) throw new Error(`Private browser source leaked in ${asset}: ${privateLeak}`);
      if (asset.endsWith(".js")) {
        clientScripts.push(asset);
      }
    }
    expect(clientScripts.length).toBeGreaterThan(0);
    const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
    const response = await handler.fetch(new Request("http://localhost/"));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain(
      "ssr:private-middleware:private-first|ssr:private-middleware:private-second",
    );
    expect(Reflect.get(globalThis, "__forgeSharedImportedEvents")).toEqual([
      "start:1",
      "end:1",
      "start:2",
      "end:2",
    ]);
    const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: handler.fetch });
    try {
      for (const asset of clientScripts) {
        await expectPrivateClientAsset(
          new URL(`/${asset.replaceAll("\\", "/")}`, server.url),
          await Bun.file(join(root, "dist/public", asset)).text(),
          /private-(middleware|client-server|first|second)/,
        );
      }
      await using browser = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
      await browser.navigate(server.url.href);
      await browser.evaluate(
        `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.body.dataset.ready === "true") return resolve(true); if (performance.now() > deadline) return reject(new Error("Browser did not hydrate")); requestAnimationFrame(check); } check(); })`,
      );
      await browser.click("#run");
      await browser.evaluate(
        `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.querySelector("output").textContent !== "waiting") return resolve(true); if (performance.now() > deadline) return reject(new Error("Actions did not finish")); requestAnimationFrame(check); } check(); })`,
      );
      expect(await browser.evaluate("document.querySelector('output').textContent")).toBe(
        "browser:private-middleware:private-first|browser:private-middleware:private-second",
      );
      expect(await browser.evaluate("globalThis.__forgeSharedImportedEvents")).toEqual([
        "start:1",
        "end:1",
        "start:2",
        "end:2",
      ]);
    } finally {
      await server.stop(true);
    }
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "__forgeSharedImportedEnabled", descriptor);
    else Reflect.deleteProperty(globalThis, "__forgeSharedImportedEnabled");
    if (eventsDescriptor)
      Object.defineProperty(globalThis, "__forgeSharedImportedEvents", eventsDescriptor);
    else Reflect.deleteProperty(globalThis, "__forgeSharedImportedEvents");
    await rm(root, { recursive: true, force: true });
  }
}, 30_000);

test("uses native shared imported lowering without middleware AST projection", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-shared-imported-opaque-"));
  const originalSpawn = Bun.spawn.bind(Bun);
  const calls: string[] = [];
  const source =
    'import { createServerFn, createMiddleware } from "@tanstack/react-start"; import { guard } from "./opaque"; const choice = globalThis.__forgeOpaqueChoice; const group = createMiddleware({ type: "function" }).middleware(choice ? [guard] : []); export const first = createServerFn().middleware([group]).handler(({ context }) => context.value + "-first"); export const second = createServerFn().middleware([group]).handler(({ context }) => context.value + "-second");';
  const browser =
    'export const first = async () => "browser-first"; export const second = async () => "browser-second";';
  const ssr =
    'export const first = async () => "server-first"; export const second = async () => "server-second";';
  const providerRows = ["first", "second"]
    .map((binding) => {
      const fields = [
        binding,
        Buffer.from(`src/actions.ts\0${binding}`).toString("base64url"),
        "provide",
        'export const provide = () => ({ value: "server" });',
      ];
      return `${fields.map((field) => Buffer.byteLength(field)).join(" ")}\n${fields.join("")}`;
    })
    .join("");
  const lowered = `FORGE_START_LOWER_MANY 1\n${Buffer.byteLength(browser)} ${Buffer.byteLength(ssr)} 2\n${browser}${ssr}${providerRows}`;
  const spawn = spyOn(Bun, "spawn").mockImplementation(
    new Proxy(originalSpawn, {
      apply(target, thisArg, args) {
        const [command, options] = args;
        if (!Array.isArray(command)) return Reflect.apply(target, thisArg, args);
        calls.push(command[1] ?? "unknown");
        if (command[1] === "lower-many-v1")
          return originalSpawn(
            [process.execPath, "--no-env-file", "-e", "process.exit(6);"],
            options,
          );
        if (command[1] === "lower-many-imported-v1")
          return originalSpawn(
            [
              process.execPath,
              "--no-env-file",
              "-e",
              `process.stdout.write(${JSON.stringify(lowered)});`,
            ],
            options,
          );
        if (command[1] === "graph-v1" || command[1] === "middleware-v1")
          return originalSpawn(
            [process.execPath, "--no-env-file", "-e", "process.exit(99);"],
            options,
          );
        return Reflect.apply(target, thisArg, args);
      },
    }),
  );
  try {
    await Promise.all(
      Object.entries({
        "package.json": '{"type":"module","browser":{"./src/opaque.ts":"./src/opaque.client.ts"}}',
        "src/router.ts":
          'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
        "src/routes/__root.tsx":
          'import { createRootRoute, Outlet } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <Outlet/> });',
        "src/routes/index.tsx":
          'import { createFileRoute } from "@tanstack/react-router"; export const Route = createFileRoute("/")({ component: () => null });',
        "src/actions.ts": source,
        "src/opaque.ts": 'export { guard } from "./opaque.impl";',
        "src/opaque.impl.ts":
          'import { createMiddleware } from "@tanstack/react-start"; export const guard = createMiddleware({ type: "function" }).server(({ next }) => next({ context: { value: "opaque-private" } }));',
        "src/opaque.client.ts":
          'import { createMiddleware } from "@tanstack/react-start"; export const guard = createMiddleware({ type: "function" }).client(({ next }) => next());',
      }).map(([file, contents]) => Bun.write(join(root, file), contents)),
    );
    const result = await buildTanStackStart({
      root,
      outdir: "dist",
      rustCompiler,
      serverFunctionModules: ["src/actions.ts"],
    });
    expect(await Bun.file(join(root, "dist/server.mjs")).exists()).toBe(true);
    expect(calls).toContain("lower-many-imported-v1");
    expect(calls).not.toContain("graph-v1");
    expect(calls).not.toContain("middleware-v1");
    expect(result.serverEntry).toBe(join(root, "dist/server.mjs"));
  } finally {
    spawn.mockRestore();
    await rm(root, { recursive: true, force: true });
  }
}, 30_000);

test("runs a native opaque shared middleware barrel across SSR, browser RPC, and providers", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-opaque-shared-barrel-"));
  const enabledDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "__forgeOpaqueSharedEnabled",
  );
  const eventsDescriptor = Object.getOwnPropertyDescriptor(globalThis, "__forgeOpaqueSharedEvents");
  try {
    Object.defineProperty(globalThis, "__forgeOpaqueSharedEnabled", {
      configurable: true,
      value: true,
    });
    Object.defineProperty(globalThis, "__forgeOpaqueSharedEvents", {
      configurable: true,
      value: [],
    });
    await Bun.write(
      join(root, "package.json"),
      '{"type":"module","browser":{"./src/middleware.ts":"./src/middleware.browser.ts"}}',
    );
    await Bun.write(
      join(root, "src/router.ts"),
      'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
    );
    await Bun.write(
      join(root, "src/routes/__root.tsx"),
      'import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <html><head><script dangerouslySetInnerHTML={{ __html: "globalThis.__forgeOpaqueSharedEnabled = true; globalThis.__forgeOpaqueSharedEvents = [];" }}/></head><body><Outlet/><Scripts/></body></html> });',
    );
    await Bun.write(
      join(root, "src/middleware.ts"),
      'export { guard } from "./middleware.server";',
    );
    await Bun.write(
      join(root, "src/middleware.server.ts"),
      `import { createMiddleware } from "@tanstack/react-start";
      globalThis.__forgeOpaqueSharedEvents.push("server:barrel");
      export let privateOpaqueMutable = "private-opaque-mut-before";
      privateOpaqueMutable = "private-opaque-mut-after";
      const leaf = createMiddleware({ type: "function" })
        .client(({ next }) => { globalThis.__forgeOpaqueSharedEvents.push("server:leaf-client"); return next({ sendContext: { trace: "ssr:" } }); })
        .server(({ context, next }) => { globalThis.__forgeOpaqueSharedEvents.push("server:leaf-server"); return next({ context: { trace: context.trace + "private-opaque-leaf:" } }); });
      export const guard = createMiddleware({ type: "function" }).middleware([leaf])
        .server(({ context, next }) => { globalThis.__forgeOpaqueSharedEvents.push("server:nested"); return next({ context: { trace: context.trace + "private-opaque-nested:" } }); });`,
    );
    await Bun.write(
      join(root, "src/middleware.browser.ts"),
      `import { createMiddleware } from "@tanstack/react-start";
      globalThis.__forgeOpaqueSharedEvents ??= [];
      globalThis.__forgeOpaqueSharedEvents.push("browser:barrel");
      export const guard = createMiddleware({ type: "function" })
        .client(({ next }) => { globalThis.__forgeOpaqueSharedEvents.push("browser:leaf"); return next({ sendContext: { trace: "browser:" } }); });`,
    );
    await Bun.write(
      join(root, "src/actions.ts"),
      `import { createServerFn, createMiddleware } from "@tanstack/react-start";
      import { guard } from "./middleware";
      const choice = globalThis.__forgeOpaqueSharedEnabled;
      const group = createMiddleware({ type: "function" }).middleware(choice ? [guard] : []);
      export const first = createServerFn().middleware([group]).handler(({ context }) => context.trace + "private-opaque-first");
      export const second = createServerFn().middleware([group]).handler(({ context }) => context.trace + "private-opaque-second");`,
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      `import { useEffect, useState } from "react";
      import { createFileRoute } from "@tanstack/react-router";
      import { first, second } from "../actions";
      export const Route = createFileRoute("/")({ loader: async () => [await first(), await second()], component: Page });
      function Page() { const values = Route.useLoaderData(); const [result, setResult] = useState("waiting"); useEffect(() => { document.body.dataset.ready = "true"; }, []); return <><p>{values.join("|")}</p><button id="run" onClick={async () => setResult([await first(), await second()].join("|"))}>Run</button><output>{result}</output></>; }`,
    );

    const result = await buildTanStackStart({
      root,
      outdir: "dist",
      rustCompiler,
      serverFunctionModules: ["src/actions.ts"],
    });

    expect(await Bun.file(join(root, "dist/server.mjs")).exists()).toBe(true);
    for await (const asset of new Bun.Glob("**/*").scan({
      cwd: join(root, "dist/public"),
      onlyFiles: true,
    })) {
      if (/\.map$/i.test(asset)) continue;
      const source = await Bun.file(join(root, "dist/public", asset)).text();
      expect(source).not.toMatch(/private-opaque-(mut|leaf|nested|first|second)/);
    }

    const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
    const response = await handler.fetch(new Request("http://localhost/"));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain(
      "ssr:private-opaque-leaf:private-opaque-nested:private-opaque-first|ssr:private-opaque-leaf:private-opaque-nested:private-opaque-second",
    );
    expect(Reflect.get(globalThis, "__forgeOpaqueSharedEvents")).toEqual([
      "server:barrel",
      "server:leaf-client",
      "server:leaf-server",
      "server:nested",
      "server:leaf-client",
      "server:leaf-server",
      "server:nested",
    ]);

    const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: handler.fetch });
    try {
      await using browser = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
      await browser.navigate(server.url.href);
      await browser.evaluate(
        `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.body.dataset.ready === "true") return resolve(true); if (performance.now() > deadline) return reject(new Error("Browser did not hydrate")); requestAnimationFrame(check); } check(); })`,
      );
      await browser.click("#run");
      await browser.evaluate(
        `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.querySelector("output").textContent !== "waiting") return resolve(true); if (performance.now() > deadline) return reject(new Error("Opaque actions did not finish")); requestAnimationFrame(check); } check(); })`,
      );
      expect(await browser.evaluate("document.querySelector('output').textContent")).toBe(
        "browser:private-opaque-leaf:private-opaque-nested:private-opaque-first|browser:private-opaque-leaf:private-opaque-nested:private-opaque-second",
      );
    } finally {
      await server.stop(true);
    }
  } finally {
    if (enabledDescriptor)
      Object.defineProperty(globalThis, "__forgeOpaqueSharedEnabled", enabledDescriptor);
    else Reflect.deleteProperty(globalThis, "__forgeOpaqueSharedEnabled");
    if (eventsDescriptor)
      Object.defineProperty(globalThis, "__forgeOpaqueSharedEvents", eventsDescriptor);
    else Reflect.deleteProperty(globalThis, "__forgeOpaqueSharedEvents");
    console.log(`PRESERVED_OPAQUE_FIXTURE=${root}`);
  }
}, 30_000);

test("dev rebuilds shared imported middleware when the server leaf changes", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-shared-imported-dev-"));
  const plugin = join(import.meta.dir, "../../../src/plugins/tanstack-start.ts").replaceAll("\\", "/");
  const guard = (value: string) =>
    `import { createMiddleware } from "@tanstack/react-start"; export const guard = createMiddleware({ type: "function" }).client(({ next }) => next()).server(({ next }) => next({ context: { value: ${JSON.stringify(value)} } }));`;
  let child: ReturnType<typeof Bun.spawn<"ignore", "pipe", "inherit">> | undefined;
  let socket: WebSocket | undefined;
  try {
    await Promise.all(
      Object.entries({
        [join(root, "package.json")]: '{"type":"module"}',
        [join(root, "forge.config.ts")]:
          `import { tanstackStartPlugin } from ${JSON.stringify(plugin)}; export default { plugins: [tanstackStartPlugin], server: { port: 0 }, tanstackStart: { rustCompiler: ${JSON.stringify(rustCompiler)}, serverFunctionModules: ["src/actions.ts"] } };`,
        [join(root, "src/router.ts")]:
          'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; globalThis.__forgeSharedDevChoice = true; export const getRouter = () => createRouter({ routeTree });',
        [join(root, "src/routes/__root.tsx")]:
          'import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <html><head/><body><Outlet/><Scripts/></body></html> });',
        [join(root, "src/routes/index.tsx")]:
          'import { createFileRoute } from "@tanstack/react-router"; import { first, second } from "../actions"; export const Route = createFileRoute("/")({ loader: async () => [await first(), await second()], component: () => <p>{Route.useLoaderData().join("|")}</p> });',
        [join(root, "src/actions.ts")]:
          'import { createServerFn, createMiddleware } from "@tanstack/react-start"; import { guard } from "./guard"; const choice = globalThis.__forgeSharedDevChoice; const group = createMiddleware({ type: "function" }).middleware(choice ? [guard] : []); export const first = createServerFn().middleware([group]).handler(({ context }) => context.value + ":private-dev-first"); export const second = createServerFn().middleware([group]).handler(({ context }) => context.value + ":private-dev-second");',
        [join(root, "src/guard.ts")]: guard("private-dev-before"),
      }).map(([file, source]) => Bun.write(file, source)),
    );
    child = Bun.spawn(
      [process.execPath, "--no-install", join(import.meta.dir, "../../../bin/forge.ts"), "dev"],
      {
        cwd: root,
        env: { ...process.env, TEMP: root, TMP: root, TMPDIR: root },
        stdin: "ignore",
        stdout: "pipe",
        stderr: "inherit",
      },
    );
    const deadline = AbortSignal.timeout(90_000);
    deadline.addEventListener("abort", () => child?.kill(), { once: true });
    const reader = child.stdout.getReader();
    let output = "";
    let url = "";
    try {
      while (!url) {
        const chunk = await reader.read();
        if (chunk.done) throw new Error(`Start dev exited before listening: ${output}`);
        output += new TextDecoder().decode(chunk.value);
        url = output.match(/http:\/\/\S+/)?.[0] ?? "";
      }
    } finally {
      reader.releaseLock();
    }
    let previousPublicDir: string | undefined;
    const checkClientArtifacts = async (html: string) => {
      const clientUrl = html.match(/src="(\/_forge\/start\/client-[\w-]+\.js)"/)?.[1];
      expect(clientUrl).toBeDefined();
      const files = await Array.fromAsync(
        new Bun.Glob("forge-start-dev-*/generation-*/public/**/*").scan({
          cwd: root,
          onlyFiles: true,
        }),
      );
      const entry = files.find((file) => {
        const path = file.replaceAll("\\", "/");
        return (
          path.endsWith(`/public${clientUrl}`) &&
          path.slice(0, -clientUrl!.length) !== previousPublicDir
        );
      });
      expect(entry).toBeDefined();
      const publicDir = entry!.replaceAll("\\", "/").slice(0, -clientUrl!.length);
      previousPublicDir = publicDir;
      const assets = files.filter((file) => file.replaceAll("\\", "/").startsWith(`${publicDir}/`));
      expect(assets.some((file) => file.endsWith(".js"))).toBe(true);
      for (const asset of assets) {
        expect(asset).not.toMatch(/\.map$/i);
        if (!asset.endsWith(".js")) continue;
        const path = asset.replaceAll("\\", "/").slice(publicDir.length);
        const contents = await Bun.file(join(root, asset)).text();
        expect(contents).not.toMatch(/private-dev-(before|after|first|second)/);
        await expectPrivateClientAsset(
          new URL(path, url),
          contents,
          /private-dev-(before|after|first|second)/,
        );
      }
    };
    const initialHtml = await (await fetch(url)).text();
    expect(initialHtml).toContain(
      "private-dev-before:private-dev-first|private-dev-before:private-dev-second",
    );
    await checkClientArtifacts(initialHtml);
    const endpoint = new URL("/_hmr", url);
    endpoint.protocol = "ws:";
    socket = new WebSocket(endpoint);
    await new Promise<void>((resolve, reject) => {
      socket!.addEventListener("open", () => resolve(), { once: true, signal: deadline });
      deadline.addEventListener("abort", () => reject(deadline.reason), { once: true });
    });
    const update = new Promise<MessageEvent>((resolve, reject) => {
      socket!.addEventListener("message", (event) => resolve(event), {
        once: true,
        signal: deadline,
      });
      deadline.addEventListener("abort", () => reject(deadline.reason), { once: true });
    });
    await Bun.write(join(root, "src/guard.ts"), guard("private-dev-after"));
    expect(JSON.parse((await update).data).type).toBe("update");
    const rebuiltHtml = await (await fetch(url)).text();
    expect(rebuiltHtml).toContain(
      "private-dev-after:private-dev-first|private-dev-after:private-dev-second",
    );
    await checkClientArtifacts(rebuiltHtml);
  } finally {
    socket?.close();
    if (child) {
      child.kill();
      await child.exited;
    }
    await rm(root, { recursive: true, force: true });
  }
}, 100_000);

test.each([
  [
    "side effect",
    "globalThis.__forgeUnexpectedEffect = true;",
    "Forge Rust compiler could not lower src/actions.ts",
    "",
  ],
  [
    "computed import",
    "void import(globalThis.__forgeRuntimePath);",
    "Unprovable dynamic middleware import",
    "",
  ],
  ["numeric import", "void import(42);", "Unprovable dynamic middleware import", ""],
  [
    "opaque loader",
    'void globalThis[globalThis.__forgeRuntimeLoader]("./actions");',
    "Unprovable dynamic middleware import",
    "",
  ],
  [
    "aliased require",
    'const load = require; void load("./actions");',
    "Forge Rust compiler could not lower src/actions.ts",
    "",
  ],
  [
    "Function constructor",
    'void Function("return import(\\"./actions\\")")();',
    "Unprovable dynamic middleware import",
    "",
  ],
  [
    "aliased createRequire",
    'const load = globalThis.createRequire; void load(import.meta.url)("./actions");',
    "Unprovable dynamic middleware import",
    "",
  ],
  [
    "nested aliased createRequire",
    'const load = globalThis.createRequire; const nested = () => load; void nested()(import.meta.url)("./actions");',
    "Unprovable dynamic middleware import",
    "",
  ],
  [
    "imported createRequire",
    'const load = makeLoader(import.meta.url); void load("./actions");',
    "Forge Rust compiler could not lower src/actions.ts",
    'import { createRequire as makeLoader } from "node:module";',
  ],
  [
    "top-level side effect",
    "",
    "Forge Rust compiler could not lower src/actions.ts",
    "globalThis.__forgeUnexpectedEffect = true;",
  ],
])(
  "fails closed for %s shared dynamic imported middleware across mapped targets before execution",
  async (_kind, serverLoad, diagnostic, serverPrefix = "") => {
    const root = await mkdtemp(join(import.meta.dir, ".native-shared-imported-closed-"));
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "__forgeSharedImportedSuccess");
    const effectDescriptor = Object.getOwnPropertyDescriptor(globalThis, "__forgeUnexpectedEffect");
    const reads: string[] = [];
    try {
      Object.defineProperty(globalThis, "__forgeSharedImportedSuccess", {
        configurable: true,
        get() {
          reads.push("selector");
          return true;
        },
      });
      Object.defineProperty(globalThis, "__forgeUnexpectedEffect", {
        configurable: true,
        set() {
          reads.push("effect");
        },
      });
      await Bun.write(
        join(root, "package.json"),
        '{"type":"module","browser":{"./src/guard.ts":"./src/guard.client.ts"}}',
      );
      await Bun.write(
        join(root, "src/router.ts"),
        'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
      );
      await Bun.write(
        join(root, "src/routes/__root.tsx"),
        'import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <html><head><script dangerouslySetInnerHTML={{ __html: "globalThis.__forgeSharedImportedSuccess = true" }}/></head><body><Outlet/><Scripts/></body></html> });',
      );
      await Bun.write(
        join(root, "src/guard.ts"),
        `import { createMiddleware } from "@tanstack/react-start"; ${serverPrefix}
      export const guard = createMiddleware({ type: "function" })
        .client(({ next }) => next({ sendContext: { trace: "ssr:" } }))
        .server(({ context, next }) => { ${serverLoad} return next({ context: { trace: context.trace + "private-server:" } }); });`,
      );
      await Bun.write(
        join(root, "src/guard.client.ts"),
        `import { createMiddleware } from "@tanstack/react-start";
      export const guard = createMiddleware({ type: "function" })
        .client(({ next }) => next({ sendContext: { trace: "browser:" } }))
        .server(({ next }) => next({ context: { trace: "private-browser-callback" } }));`,
      );
      await Bun.write(
        join(root, "src/actions.ts"),
        `import { createServerFn, createMiddleware } from "@tanstack/react-start";
      import { guard } from "./guard";
      const choice = globalThis.__forgeSharedImportedSuccess;
      const group = createMiddleware({ type: "function" }).middleware(choice ? [guard] : []);
      export const first = createServerFn().middleware([group]).handler(({ context }) => context.trace + "private-first");
      export const second = createServerFn().middleware([group]).handler(({ context }) => context.trace + "private-second");`,
      );
      await Bun.write(
        join(root, "src/routes/index.tsx"),
        `import { useEffect, useState } from "react";
      import { createFileRoute } from "@tanstack/react-router";
      import { first, second } from "../actions";
      import { guard } from "../guard";
      const original = guard.options.client;
      guard.options.client = (options) => { globalThis.__forgeSharedImportedCalled = true; return original(options); };
      export const Route = createFileRoute("/")({ loader: async () => [await first(), await second(), !!globalThis.__forgeSharedImportedCalled], component: Page });
      function Page() {
        const values = Route.useLoaderData();
        const [result, setResult] = useState("waiting");
        useEffect(() => { document.body.dataset.ready = "true"; }, []);
        return <><p id="ssr">{values.join("|")}</p><button id="run" onClick={async () => setResult([await first(), await second(), !!globalThis.__forgeSharedImportedCalled].join("|"))}>Run</button><output>{result}</output></>;
      }`,
      );
      await expect(
        buildTanStackStart({
          root,
          outdir: "dist",
          rustCompiler,
          serverFunctionModules: ["src/actions.ts"],
        }),
      ).rejects.toThrow(diagnostic);
      expect(reads).toEqual([]);
      expect(await Bun.file(join(root, "dist/server.mjs")).exists()).toBe(false);
    } finally {
      if (descriptor) Object.defineProperty(globalThis, "__forgeSharedImportedSuccess", descriptor);
      else Reflect.deleteProperty(globalThis, "__forgeSharedImportedSuccess");
      if (effectDescriptor)
        Object.defineProperty(globalThis, "__forgeUnexpectedEffect", effectDescriptor);
      else Reflect.deleteProperty(globalThis, "__forgeUnexpectedEffect");
      await rm(root, { recursive: true, force: true });
    }
  },
  30_000,
);

test.each(["direct", "transitive", "dynamic"])(
  "rejects %s reentrant shared dynamic imported middleware across mapped targets",
  async (kind) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-shared-imported-"));
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "__forgeSharedImportedChoice");
    try {
      Object.defineProperty(globalThis, "__forgeSharedImportedChoice", {
        configurable: true,
        value: true,
      });
      await Bun.write(
        join(root, "package.json"),
        '{"type":"module","browser":{"./src/guard.ts":"./src/guard.client.ts"}}',
      );
      await Bun.write(
        join(root, "src/router.ts"),
        'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
      );
      await Bun.write(
        join(root, "src/routes/__root.tsx"),
        'import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <html><head><script dangerouslySetInnerHTML={{ __html: "globalThis.__forgeSharedImportedChoice = true" }}/></head><body><Outlet/><Scripts/></body></html> });',
      );
      await Bun.write(
        join(root, "src/guard.ts"),
        `import { createMiddleware } from "@tanstack/react-start";
      ${kind === "direct" ? 'import { first } from "./actions";' : kind === "transitive" ? 'import "./bridge";' : ""}
       export const guard = createMiddleware({ type: "function" })
         .client(({ next }) => next({ sendContext: { trace: "ssr:" } }))
         .server(({ context, next }) => { ${kind === "direct" ? "void first;" : kind === "dynamic" ? 'void import("./actions");' : ""} return next({ context: { trace: context.trace + "private-guard:" } }); });`,
      );
      await Bun.write(join(root, "src/bridge.ts"), 'export { first } from "./actions";');
      await Bun.write(
        join(root, "src/guard.client.ts"),
        `import { createMiddleware } from "@tanstack/react-start";
       export const guard = createMiddleware({ type: "function" })
         .client(({ next }) => next({ sendContext: { trace: "browser:" } }))
         .server(({ next }) => next({ context: { trace: "private-browser-sentinel" } }));`,
      );
      await Bun.write(
        join(root, "src/actions.ts"),
        `import { createServerFn, createMiddleware } from "@tanstack/react-start";
       import { guard } from "./guard";
       const choice = globalThis.__forgeSharedImportedChoice;
       const group = createMiddleware({ type: "function" }).middleware(choice ? [guard] : []);
       export const first = createServerFn().middleware([group]).handler(({ context }) => context.trace + "private-first");
       export const second = createServerFn().middleware([group]).handler(({ context }) => context.trace + "private-second");`,
      );
      await Bun.write(
        join(root, "src/routes/index.tsx"),
        `import { useState } from "react";
       import { createFileRoute } from "@tanstack/react-router";
       import { first, second } from "../actions";
       import { guard } from "../guard";
       const original = guard.options.client;
       guard.options.client = (options) => { globalThis.__forgeSharedImportedIdentity = true; return original(options); };
       export const Route = createFileRoute("/")({ loader: async () => [await first(), await second(), !!globalThis.__forgeSharedImportedIdentity], component: Page });
       function Page() {
         const values = Route.useLoaderData();
         const [result, setResult] = useState("waiting");
         return <><p id="ssr">{values.join("|")}</p><button id="run" onClick={async () => setResult([await first(), await second(), !!globalThis.__forgeSharedImportedIdentity].join("|"))}>Run</button><output>{result}</output></>;
       }`,
      );
      await expect(
        buildTanStackStart({
          root,
          outdir: "dist",
          rustCompiler,
          serverFunctionModules: ["src/actions.ts"],
        }),
      ).rejects.toThrow("Middleware graph re-enters action module");
      expect(await Bun.file(join(root, "dist/server.mjs")).exists()).toBe(false);
    } finally {
      if (descriptor) Object.defineProperty(globalThis, "__forgeSharedImportedChoice", descriptor);
      else Reflect.deleteProperty(globalThis, "__forgeSharedImportedChoice");
      await rm(root, { recursive: true, force: true });
    }
  },
  30_000,
);

test("Bun server bundles permit builtin named imports to be redirected to application code", async () => {
  const applicationModule = pathToFileURL(
    join(import.meta.dir, "../../../src/plugins/tanstack-start-rust.ts"),
  ).href;
  const script = `
    import path from "node:path";
    import { syncBuiltinESMExports } from "node:module";
    const result = await Bun.build({
      entrypoints: ["probe:entry"], target: "bun",
      plugins: [{ name: "probe", setup(build) {
        build.onResolve({ filter: /^probe:entry$/ }, ({ path }) => ({ path, namespace: "probe" }));
        build.onLoad({ filter: /.*/, namespace: "probe" }, () => ({
          contents: 'import { join } from "node:path"; export const call = () => join("a", "b");',
          loader: "js",
        }));
      } }],
    });
    if (!result.success) throw new Error("probe build failed");
    const bundled = await import("data:text/javascript," + encodeURIComponent(await result.outputs[0].text()));
    path.join = () => import(${JSON.stringify(applicationModule)});
    syncBuiltinESMExports();
    const loaded = await bundled.call();
    if (typeof loaded.lowerRustStartFunctions !== "function") throw new Error("builtin import was not redirected");
  `;
  const child = Bun.spawn([process.execPath, "--no-env-file", "-e", script], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const [exit, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
  expect({ exit, stderr }).toEqual({ exit: 0, stderr: "" });
});

test.each([
  [true, false],
  [false, true],
])(
  "uses mapped boolean selector browser=%s server=%s for shared actions",
  async (browserChoice, serverChoice) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-shared-boolean-selector-"));
    try {
      await Promise.all(
        Object.entries({
          "package.json":
            '{"type":"module","browser":{"./src/selector.ts":"./src/selector.client.ts"}}',
          "src/router.ts":
            'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
          "src/routes/__root.tsx":
            'import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <html><head/><body><Outlet/><Scripts/></body></html> });',
          "src/selector.ts": `export const choose = ${serverChoice}; export const secret = "private-selector-secret";`,
          "src/selector.client.ts": `export const choose = ${browserChoice};`,
          "src/actions.ts":
            'import { createServerFn, createMiddleware } from "@tanstack/react-start"; import { choose } from "./selector"; const client = createMiddleware({ type: "function" }).client(({ next }) => next({ sendContext: { trace: "client:" } })).server(({ context, next }) => next({ context: { trace: (context.trace ?? "") + "private-middleware:" } })); const group = createMiddleware({ type: "function" }).middleware(choose ? [client] : []); export const first = createServerFn().middleware([group]).handler(({ context }) => (context.trace ?? "") + "private-first"); export const second = createServerFn().middleware([group]).handler(({ context }) => (context.trace ?? "") + "private-second");',
          "src/routes/index.tsx":
            'import { useEffect, useState } from "react"; import { createFileRoute } from "@tanstack/react-router"; import { first, second } from "../actions"; export const Route = createFileRoute("/")({ loader: async () => [await first(), await second()], component: Page }); function Page() { const values = Route.useLoaderData(); const [result, setResult] = useState("waiting"); useEffect(() => { document.body.dataset.ready = "true"; }, []); return <><p>{values.join("|")}</p><button id="run" onClick={async () => setResult([await first(), await second()].join("|"))}>Run</button><output>{result}</output></>; }',
        }).map(([file, contents]) => Bun.write(join(root, file), contents)),
      );
      const result = await buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler,
        serverFunctionModules: ["src/actions.ts"],
      });
      const assets: string[] = [];
      for await (const asset of new Bun.Glob("**/*").scan({
        cwd: join(root, "dist/public"),
        onlyFiles: true,
      })) {
        expect(asset).not.toMatch(/\.map$/i);
        expect(await Bun.file(join(root, "dist/public", asset)).text()).not.toMatch(
          /private-(selector-secret|middleware|first|second)/,
        );
        if (asset.endsWith(".js")) assets.push(asset);
      }
      expect(assets.length).toBeGreaterThan(0);
      const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
      const response = await handler.fetch(new Request("http://localhost/"));
      expect(response.status).toBe(200);
      const ssrPrefix = serverChoice ? "client:private-middleware:" : "";
      expect(await response.text()).toContain(
        `${ssrPrefix}private-first|${ssrPrefix}private-second`,
      );
      const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: handler.fetch });
      try {
        for (const asset of assets)
          await expectPrivateClientAsset(
            new URL(`/${asset.replaceAll("\\", "/")}`, server.url),
            await Bun.file(join(root, "dist/public", asset)).text(),
            /private-(selector-secret|middleware|first|second)/,
          );
        await using browser = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
        await browser.navigate(server.url.href);
        await browser.evaluate(
          `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.body.dataset.ready === "true") return resolve(true); if (performance.now() > deadline) return reject(new Error("Browser did not hydrate")); requestAnimationFrame(check); } check(); })`,
        );
        await browser.click("#run");
        await browser.evaluate(
          `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.querySelector("output").textContent !== "waiting") return resolve(true); if (performance.now() > deadline) return reject(new Error("Actions did not finish")); requestAnimationFrame(check); } check(); })`,
        );
        const browserPrefix = `${browserChoice ? "client:" : ""}${serverChoice ? "private-middleware:" : ""}`;
        expect(await browser.evaluate("document.querySelector('output').textContent")).toBe(
          `${browserPrefix}private-first|${browserPrefix}private-second`,
        );
      } finally {
        await server.stop(true);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  30_000,
);

test("dev rebuilds mapped boolean selectors when browser and server snapshots change", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-selector-dev-"));
  const plugin = join(import.meta.dir, "../../../src/plugins/tanstack-start.ts").replaceAll("\\", "/");
  let child: ReturnType<typeof Bun.spawn<"ignore", "pipe", "inherit">> | undefined;
  let socket: WebSocket | undefined;
  try {
    await Promise.all(
      Object.entries({
        "package.json":
          '{"type":"module","browser":{"./src/selector.ts":"./src/selector.client.ts"}}',
        "forge.config.ts": `import { tanstackStartPlugin } from ${JSON.stringify(plugin)}; export default { plugins: [tanstackStartPlugin], server: { port: 0 }, tanstackStart: { rustCompiler: ${JSON.stringify(rustCompiler)}, serverFunctionModules: ["src/actions.ts"] } };`,
        "src/router.ts":
          'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
        "src/routes/__root.tsx":
          'import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <html><head/><body><Outlet/><Scripts/></body></html> });',
        "src/routes/index.tsx":
          'import { createFileRoute } from "@tanstack/react-router"; import { first, second } from "../actions"; export const Route = createFileRoute("/")({ loader: async () => [await first(), await second()], component: () => <><p>{Route.useLoaderData().join("|")}</p><button onClick={() => first()}>Run</button></> });',
        "src/actions.ts":
          'import { createServerFn, createMiddleware } from "@tanstack/react-start"; import { choose } from "./selector"; const client = createMiddleware({ type: "function" }).client(({ next }) => next()).server(({ next }) => next({ context: { value: "private-selector-before:" } })); const group = createMiddleware({ type: "function" }).middleware(choose ? [client] : []); export const first = createServerFn().middleware([group]).handler(({ context }) => (context.value ?? "") + "private-first"); export const second = createServerFn().middleware([group]).handler(({ context }) => (context.value ?? "") + "private-second");',
        "src/selector.ts":
          'export const choose = true; export const secret = "private-selector-secret";',
        "src/selector.client.ts": "export const choose = true;",
      }).map(([file, contents]) => Bun.write(join(root, file), contents)),
    );
    child = Bun.spawn(
      [process.execPath, "--no-install", join(import.meta.dir, "../../../bin/forge.ts"), "dev"],
      {
        cwd: root,
        env: { ...process.env, TEMP: root, TMP: root, TMPDIR: root },
        stdin: "ignore",
        stdout: "pipe",
        stderr: "inherit",
      },
    );
    const deadline = AbortSignal.timeout(90_000);
    deadline.addEventListener("abort", () => child?.kill(), { once: true });
    const reader = child.stdout.getReader();
    let output = "";
    let url = "";
    try {
      while (!url) {
        const chunk = await reader.read();
        if (chunk.done) throw new Error(`Start dev exited before listening: ${output}`);
        output += new TextDecoder().decode(chunk.value);
        url = output.match(/http:\/\/\S+/)?.[0] ?? "";
      }
    } finally {
      reader.releaseLock();
    }
    const getHtml = async () => {
      const response = await fetch(url);
      expect(response.status).toBe(200);
      const html = await response.text();
      const clientPath = html.match(/src="(\/_forge\/start\/client-[\w-]+\.js)"/)?.[1];
      expect(clientPath).toBeDefined();
      const client = await (await fetch(new URL(clientPath!, url))).text();
      await expectPrivateClientAsset(
        new URL(clientPath!, url),
        client,
        /private-(selector-secret|selector-before|first|second)/,
      );
      return { html, client };
    };
    expect((await getHtml()).html).toContain(
      "private-selector-before:private-first|private-selector-before:private-second",
    );
    const endpoint = new URL("/_hmr", url);
    endpoint.protocol = "ws:";
    socket = new WebSocket(endpoint);
    await new Promise<void>((resolve, reject) => {
      socket!.addEventListener("open", () => resolve(), { once: true, signal: deadline });
      deadline.addEventListener("abort", () => reject(deadline.reason), { once: true });
    });
    const update = () =>
      new Promise<MessageEvent>((resolve, reject) => {
        socket!.addEventListener("message", resolve, { once: true, signal: deadline });
        deadline.addEventListener("abort", () => reject(deadline.reason), { once: true });
      });
    let next = update();
    await Bun.write(
      join(root, "src/selector.ts"),
      'export const choose = false; export const secret = "private-selector-secret";',
    );
    expect(JSON.parse((await next).data).type).toBe("update");
    const serverRebuilt = await getHtml();
    expect(serverRebuilt.html).toContain("private-first|private-second");
    next = update();
    await Bun.write(join(root, "src/selector.client.ts"), "export const choose = false;");
    expect(JSON.parse((await next).data).type).toBe("update");
    const browserRebuilt = await getHtml();
    expect(browserRebuilt.html).toContain("private-first|private-second");
    expect(browserRebuilt.client).not.toBe(serverRebuilt.client);
  } finally {
    socket?.close();
    if (child) {
      child.kill();
      await child.exited;
    }
    await rm(root, { recursive: true, force: true });
  }
}, 100_000);

test.each(["change", "delete", "rename"])(
  "selector host bundles pinned browser and server snapshots after files %s",
  async (operation) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-selector-snapshot-"));
    const source =
      'import { createServerFn, createMiddleware } from "@tanstack/react-start"; import { choose } from "./selector"; const client = createMiddleware({ type: "function" }).client(({ next }) => next()); const group = createMiddleware({ type: "function" }).middleware(choose ? [client] : []); export const first = createServerFn().middleware([group]).handler(() => "one"); export const second = createServerFn().middleware([group]).handler(() => "two");';
    const span = (text: string, from = 0) => {
      const start = source.indexOf(text, from);
      return `${Buffer.byteLength(source.slice(0, start))} ${Buffer.byteLength(source.slice(0, start + text.length))}\n`;
    };
    const proof = `FORGE_START_SELECTOR 1\n10 6 6 1\n${span('import { choose } from "./selector";')}${span('"./selector"')}${span("choose")}${span("choose")}${span("choose")}${span("choose", source.indexOf("middleware(choose"))}./selectorchoosechoose`;
    const browser =
      'import { choose } from "./selector"; export const first = async () => "browser:" + choose; export const second = first;';
    const ssr =
      'import { choose } from "./selector"; export const first = async () => "server:" + choose; export const second = first;';
    const provider = 'import { choose } from "./selector"; export const provide = () => choose;';
    const providerRows = ["first", "second"]
      .map((binding) => {
        const fields = [
          binding,
          Buffer.from(`src/actions.ts\0${binding}`).toString("base64url"),
          "provide",
          provider,
        ];
        return `${fields.map((field) => Buffer.byteLength(field)).join(" ")}\n${fields.join("")}`;
      })
      .join("");
    const lowered = `FORGE_START_LOWER_MANY 1\n${Buffer.byteLength(browser)} ${Buffer.byteLength(ssr)} 2\n${browser}${ssr}${providerRows}`;
    const originalSpawn = Bun.spawn.bind(Bun);
    let loweredCount = 0;
    const spawn = spyOn(Bun, "spawn").mockImplementation(
      new Proxy(originalSpawn, {
        apply(target, thisArg, args) {
          const [command, options] = args;
          if (!Array.isArray(command)) return Reflect.apply(target, thisArg, args);
          if (command[1] === "lower-many-v1")
            return originalSpawn(
              [process.execPath, "--no-env-file", "-e", "process.exit(6);"],
              options,
            );
          if (command[1] === "selector-v1")
            return originalSpawn(
              [
                process.execPath,
                "--no-env-file",
                "-e",
                `process.stdout.write(${JSON.stringify(proof)});`,
              ],
              options,
            );
          if (command[1] === "lower-selector-v1") {
            loweredCount++;
            for (const file of ["selector.ts", "server-value.ts"]) {
              const path = join(root, "src", file);
              if (operation === "delete") unlinkSync(path);
              else if (operation === "rename") renameSync(path, `${path}.moved`);
              else writeFileSync(path, 'export const choose = "MUTATED_SERVER";');
            }
            const browserPath = join(root, "src/selector.client.ts");
            if (operation === "delete") unlinkSync(browserPath);
            else if (operation === "rename") renameSync(browserPath, `${browserPath}.moved`);
            else writeFileSync(browserPath, 'export const choose = "MUTATED_BROWSER";');
            return originalSpawn(
              [
                process.execPath,
                "--no-env-file",
                "-e",
                `process.stdout.write(${JSON.stringify(lowered)});`,
              ],
              options,
            );
          }
          return originalSpawn(command, options);
        },
      }),
    );
    try {
      await Promise.all(
        Object.entries({
          "package.json":
            '{"type":"module","browser":{"./src/selector.ts":"./src/selector.client.ts"}}',
          "src/router.ts":
            'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
          "src/routes/__root.tsx":
            'import { createRootRoute, Outlet } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <Outlet/> });',
          "src/routes/index.tsx":
            'import { createFileRoute } from "@tanstack/react-router"; import { first, second } from "../actions"; export const Route = createFileRoute("/")({ loader: async () => [await first(), await second()], component: () => <p>{Route.useLoaderData().join("|")}</p> });',
          "src/actions.ts": source,
          "src/selector.ts":
            'export { choose } from "./server-value"; export const secret = "private-selector-secret";',
          "src/server-value.ts": "export const choose = false;",
          "src/selector.client.ts": "export const choose = true;",
        }).map(([file, contents]) => Bun.write(join(root, file), contents)),
      );
      const provisional = new Set<string>();
      const result = await buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler,
        serverFunctionModules: ["src/actions.ts"],
        provisionalMiddlewareFiles: provisional,
      });
      expect(loweredCount).toBe(1);
      expect([...provisional].some((file) => file.endsWith("selector.ts"))).toBe(true);
      expect([...provisional].some((file) => file.endsWith("selector.client.ts"))).toBe(true);
      const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
      expect(await (await handler.fetch(new Request("http://localhost/"))).text()).toContain(
        "server:false|server:false",
      );
      let clientContents = "";
      for await (const asset of new Bun.Glob("**/*").scan({
        cwd: join(root, "dist/public"),
        onlyFiles: true,
      })) {
        const contents = await Bun.file(join(root, "dist/public", asset)).text();
        expect(contents).not.toMatch(/MUTATED_BROWSER|MUTATED_SERVER|private-selector-secret/);
        if (asset.endsWith(".js")) clientContents += contents;
      }
      expect(clientContents).toContain("browser:");
      expect(clientContents).toMatch(/(?:const|let|var) choose\s*=\s*true\b/);
      expect(await Bun.file(result.serverEntry).text()).not.toContain("MUTATED_SERVER");
      expect(result.workspaceWatchFiles).toContain(join(root, "package.json"));
      expect(result.workspaceWatchFiles).toContain(join(root, "src/server-value.ts"));
      expect(result.workspaceWatchFiles).toContain(join(root, "src/selector.client.ts"));
      await Bun.write(
        join(root, "package.json"),
        '{"type":"module","browser":{"./src/selector.ts":"./src/selector.next.ts"}}',
      );
      await Bun.write(join(root, "src/selector.ts"), 'export { choose } from "./server-next";');
      await Bun.write(join(root, "src/server-value.ts"), "export const choose = true;");
      await Bun.write(join(root, "src/server-next.ts"), "export const choose = true;");
      await Bun.write(join(root, "src/selector.client.ts"), "export const choose = false;");
      await Bun.write(join(root, "src/selector.next.ts"), "export const choose = false;");
      const rebuilt = await buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler,
        serverFunctionModules: ["src/actions.ts"],
      });
      const { default: rebuiltHandler } = await import(
        `${pathToFileURL(rebuilt.serverEntry).href}?rebuilt`
      );
      expect(await (await rebuiltHandler.fetch(new Request("http://localhost/"))).text()).toContain(
        "server:true|server:true",
      );
      expect(await Bun.file(rebuilt.clientEntry).text()).toMatch(
        /(?:const|let|var) choose\s*=\s*false\b/,
      );
      expect(rebuilt.workspaceWatchFiles).toContain(join(root, "package.json"));
      expect(rebuilt.workspaceWatchFiles).toContain(join(root, "src/server-next.ts"));
      expect(rebuilt.workspaceWatchFiles).toContain(join(root, "src/selector.next.ts"));
      expect(rebuilt.workspaceWatchFiles).not.toContain(join(root, "src/server-value.ts"));
      expect(rebuilt.workspaceWatchFiles).not.toContain(join(root, "src/selector.client.ts"));
      expect(loweredCount).toBe(2);
    } finally {
      spawn.mockRestore();
      await rm(root, { recursive: true, force: true });
    }
  },
  30_000,
);

test.each([
  [
    "browser side effects",
    "globalThis.bad = true; export const choose = true;",
    "export const choose = false;",
    "shared dynamic middleware cannot use runtime imports",
  ],
  [
    "server reentry",
    "export const choose = true;",
    'export { first } from "./actions"; export const choose = false;',
    "Middleware graph re-enters action module",
  ],
  [
    "JSX runtime reentry",
    "export const choose = true;",
    'export { choose } from "./server-view";',
    "Unprovable dynamic middleware import",
  ],
  [
    "opaque server import",
    "export const choose = true;",
    "void import(globalThis.path); export const choose = false;",
    "Unprovable dynamic middleware import",
  ],
  [
    "server require",
    "export const choose = true;",
    'require("./actions"); export const choose = false;',
    "Unprovable dynamic middleware import",
  ],
  [
    "aliased builtin loader",
    "export const choose = true;",
    'import { createRequire as load } from "node:module"; load(import.meta.url)("./actions"); export const choose = false;',
    "Unprovable dynamic middleware import",
  ],
  [
    "constructor loader",
    "export const choose = true;",
    `({}).constructor.constructor("return import('./actions')")(); export const choose = false;`,
    "Unprovable dynamic middleware import",
  ],
])(
  "selector host rejects %s before lowering",
  async (_kind, browserSource, serverSource, diagnostic) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-selector-host-"));
    const source =
      'import { createServerFn, createMiddleware } from "@tanstack/react-start"; import { choose } from "./selector"; const client = createMiddleware({ type: "function" }).client(({ next }) => next()); const group = createMiddleware({ type: "function" }).middleware(choose ? [client] : []); export const first = createServerFn().middleware([group]).handler(() => "one"); export const second = createServerFn().middleware([group]).handler(() => "two");';
    const span = (text: string, from = 0) => {
      const start = source.indexOf(text, from);
      return `${Buffer.byteLength(source.slice(0, start))} ${Buffer.byteLength(source.slice(0, start + text.length))}\n`;
    };
    const proof = `FORGE_START_SELECTOR 1\n10 6 6 1\n${span('import { choose } from "./selector";')}${span('"./selector"')}${span("choose")}${span("choose")}${span("choose")}${span("choose", source.indexOf("middleware(choose"))}./selectorchoosechoose`;
    expect(parseRustStartSelectorFrame("src/actions.ts", source, proof)).toMatchObject({
      specifier: "./selector",
      importedName: "choose",
      binding: "choose",
    });
    const originalSpawn = Bun.spawn.bind(Bun);
    let proofs = 0;
    let lowerings = 0;
    const spawn = spyOn(Bun, "spawn").mockImplementation(
      new Proxy(originalSpawn, {
        apply(target, thisArg, args) {
          const [command, options] = args;
          if (!Array.isArray(command)) return Reflect.apply(target, thisArg, args);
          if (command[1] === "lower-many-v1")
            return originalSpawn(
              [process.execPath, "--no-env-file", "-e", "process.exit(6);"],
              options,
            );
          if (command[1] === "selector-v1") {
            proofs++;
            return originalSpawn(
              [
                process.execPath,
                "--no-env-file",
                "-e",
                `process.stdout.write(${JSON.stringify(proof)});`,
              ],
              options,
            );
          }
          if (command[1] === "lower-selector-v1") lowerings++;
          return originalSpawn(command, options);
        },
      }),
    );
    try {
      await Promise.all(
        Object.entries({
          "package.json":
            '{"type":"module","browser":{"./src/selector.ts":"./src/selector.client.ts"}}',
          "src/router.ts":
            'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
          "src/routes/__root.tsx":
            'import { createRootRoute, Outlet } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <Outlet/> });',
          "src/routes/index.tsx":
            'import { createFileRoute } from "@tanstack/react-router"; export const Route = createFileRoute("/")({ component: () => null });',
          "src/selector.ts": serverSource,
          "src/selector.client.ts": browserSource,
          "src/server-view.tsx": "/** @jsxImportSource . */ export const choose = <div />;",
          "src/jsx-runtime.ts":
            'export { first } from "./actions"; export const jsx = () => first;',
          "src/actions.ts": source,
        }).map(([file, contents]) => Bun.write(join(root, file), contents)),
      );
      await expect(lowerRustStartFunctions(rustCompiler, "src/actions.ts", source)).rejects.toThrow(
        "shared dynamic middleware cannot use runtime imports",
      );
      await expect(
        buildTanStackStart({
          root,
          outdir: "dist",
          rustCompiler,
          serverFunctionModules: ["src/actions.ts"],
        }),
      ).rejects.toThrow(diagnostic);
      expect(proofs).toBe(1);
      expect(lowerings).toBe(0);
      expect(await Bun.file(join(root, "dist/server.mjs")).exists()).toBe(false);
    } finally {
      spawn.mockRestore();
      await rm(root, { recursive: true, force: true });
    }
  },
  30_000,
);

test("fails closed for unsupported target-specific imported selectors", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-shared-target-selector-"));
  try {
    await Bun.write(
      join(root, "package.json"),
      '{"type":"module","browser":{"./src/selector.ts":"./src/selector.client.ts"}}',
    );
    await Bun.write(
      join(root, "src/router.ts"),
      'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
    );
    await Bun.write(
      join(root, "src/routes/__root.tsx"),
      'import { createRootRoute, Outlet } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <Outlet/> });',
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      'import { createFileRoute } from "@tanstack/react-router"; import { first, second } from "../actions"; export const Route = createFileRoute("/")({ loader: async () => [await first(), await second()], component: () => null });',
    );
    await Bun.write(
      join(root, "src/selector.ts"),
      'export const choose = true; export const secret = "server-private-selector";',
    );
    await Bun.write(join(root, "src/selector.client.ts"), "export let choose = true;");
    await Bun.write(
      join(root, "src/actions.ts"),
      'import { createServerFn, createMiddleware } from "@tanstack/react-start"; import { choose } from "./selector"; const client = createMiddleware({ type: "function" }).client(({ next }) => next()); const group = createMiddleware({ type: "function" }).middleware(choose ? [client] : []); export const first = createServerFn().middleware([group]).handler(() => "private-first"); export const second = createServerFn().middleware([group]).handler(() => "private-second");',
    );
    await expect(
      buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler,
        serverFunctionModules: ["src/actions.ts"],
      }),
    ).rejects.toThrow(
      /could not project middleware choose|shared dynamic middleware cannot use runtime imports/,
    );
    expect(await Bun.file(join(root, "dist/server.mjs")).exists()).toBe(false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 30_000);

test("rejects side effects in a browser-mapped shared selector without executing them", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-shared-public-selector-"));
  const name = "__forgePublicSelectorExecuted";
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
  const writes: unknown[] = [];
  try {
    Object.defineProperty(globalThis, name, {
      configurable: true,
      set(value) {
        writes.push(value);
      },
    });
    await Bun.write(
      join(root, "package.json"),
      '{"type":"module","browser":{"./src/selector.ts":"./src/selector.client.ts"}}',
    );
    await Bun.write(
      join(root, "src/router.ts"),
      'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
    );
    await Bun.write(
      join(root, "src/routes/__root.tsx"),
      'import { createRootRoute, Outlet } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <Outlet/> });',
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      'import { createFileRoute } from "@tanstack/react-router"; import { first, second } from "../actions"; export const Route = createFileRoute("/")({ loader: async () => [await first(), await second()], component: Page }); function Page() { return <p>{Route.useLoaderData().join("|")}</p>; }',
    );
    await Bun.write(
      join(root, "src/selector.ts"),
      'export const choose = true; export const secret = "server-private-selector";',
    );
    await Bun.write(
      join(root, "src/selector.client.ts"),
      "globalThis.__forgePublicSelectorExecuted = true; export const choose = false;",
    );
    await Bun.write(
      join(root, "src/actions.ts"),
      'import { createServerFn, createMiddleware } from "@tanstack/react-start"; import { choose } from "./selector"; const client = createMiddleware({ type: "function" }).client(({ next }) => next({ sendContext: { value: "public-client" } })).server(({ context, next }) => next({ context: { value: context.value + ":private-middleware" } })); const group = createMiddleware({ type: "function" }).middleware(choose ? [client] : []); export const first = createServerFn().middleware([group]).handler(({ context }) => context.value + ":private-first"); export const second = createServerFn().middleware([group]).handler(({ context }) => context.value + ":private-second");',
    );
    const error: unknown = await buildTanStackStart({
      root,
      outdir: "dist",
      rustCompiler,
      serverFunctionModules: ["src/actions.ts"],
    }).catch((failure: unknown) => failure);
    expect(error).toBeInstanceOf(Error);
    if (!(error instanceof Error)) throw new Error("Expected a build error");
    expect(error.message).toContain("shared dynamic middleware cannot use runtime imports");
    expect(error.message).not.toContain("__forgePublicSelectorExecuted");
    expect(error.message).not.toContain("server-private-selector");
    expect(error.cause).toBeUndefined();
    expect(writes).toEqual([]);
    expect(await Bun.file(join(root, "dist/server.mjs")).exists()).toBe(false);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
    await rm(root, { recursive: true, force: true });
  }
}, 30_000);

test("runs shared nested middleware in each Rust-compiled action's order during React SSR", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-multi-middleware-"));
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
    const actions = "src/actions.ts";
    await Bun.write(
      join(root, actions),
      `
      import { createServerFn as action, createMiddleware as middleware } from "@tanstack/react-start";
      const leaf = middleware({ type: "function" })
        .client(({ next }) => next({ sendContext: { prefix: "forge-multi-client:" } }))
        .server(({ context, next }) => next({ context: { trace: (context.trace ?? context.prefix) + "leaf:" } }));
      const branch = middleware({ type: "function" }).middleware([leaf])
        .server(({ context, next }) => next({ context: { trace: context.trace + "private-branch:" } }));
      const tail = middleware({ type: "function" })
        .server(({ context, next }) => next({ context: { trace: (context.trace ?? context.prefix) + "private-tail:" } }));
      export const first = action().middleware([branch, tail]).handler(({ context }) => context.trace + "private-first");
      export const second = action().middleware([tail, branch]).handler(({ context }) => context.trace + "private-second");
    `,
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      `
      import { createFileRoute } from "@tanstack/react-router";
      import { first, second } from "../actions";
      export const Route = createFileRoute("/")({
        loader: async () => ({ first: await first(), second: await second() }),
        component: Page,
      });
      function Page() {
        const { first, second } = Route.useLoaderData();
        return <><p>{first}</p><p>{second}</p></>;
      }
    `,
    );
    const result = await buildTanStackStart({
      root,
      outdir: "dist",
      rustCompiler,
      serverFunctionModules: [actions],
    });
    let hasClientMiddleware = false;
    for await (const asset of new Bun.Glob("**/*.js").scan({
      cwd: join(root, "dist/public"),
    })) {
      const source = await Bun.file(join(root, "dist/public", asset)).text();
      hasClientMiddleware ||= source.includes("forge-multi-client:");
      expect(source).not.toMatch(/private-(branch|tail|first|second)/);
    }
    expect(hasClientMiddleware).toBe(true);
    const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
    const response = await handler.fetch(new Request("http://localhost/"));
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain(
      "<p>forge-multi-client:leaf:private-branch:private-tail:private-first</p>",
    );
    expect(html).toContain(
      "<p>forge-multi-client:private-tail:leaf:private-branch:private-second</p>",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 15_000);

test("rejects getter-based mixed middleware predicates before executing application code", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-unstable-middleware-"));
  const names = ["__forgeUnstablePredicate", "__forgeUnstableExecuted"] as const;
  const descriptors = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
  const reads: string[] = [];
  try {
    for (const name of names) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        get() {
          reads.push(name);
          return true;
        },
      });
    }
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
      import { createRootRoute, Outlet } from "@tanstack/react-router";
      globalThis.__forgeUnstableExecuted;
      export const Route = createRootRoute({ component: () => <Outlet/> });
    `,
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      `
      import { createFileRoute } from "@tanstack/react-router";
      export const Route = createFileRoute("/")({ component: () => null });
    `,
    );
    await Bun.write(
      join(root, "src/actions.ts"),
      `
      import { createServerFn as action, createMiddleware as middleware } from "@tanstack/react-start";
      const client = middleware({ type: "function" }).client(({ next }) => { globalThis.__forgeUnstableExecuted; return next(); });
      const server = middleware({ type: "function" }).server(({ next }) => { globalThis.__forgeUnstableExecuted; return next(); });
      const choice = globalThis.__forgeUnstablePredicate && true;
      export const first = action().middleware(choice ? [client, server] : [server]).handler(() => { globalThis.__forgeUnstableExecuted; return "private-first"; });
    `,
    );
    await expect(
      buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler,
        serverFunctionModules: ["src/actions.ts"],
      }),
    ).rejects.toThrow(
      "Forge Rust compiler could not lower src/actions.ts (exit 5): Unstable middleware predicate would be evaluated more than once; use a predicate built from boolean constants or move the decision into middleware callbacks",
    );
    expect(reads).toEqual([]);
  } finally {
    names.forEach((name, index) => {
      const descriptor = descriptors[index];
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    });
    await rm(root, { recursive: true, force: true });
  }
}, 15_000);

test("rejects shared provider dynamic module loads during build before executing app code", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-shared-dynamic-import-"));
  const name = "__forgeDynamicImportExecuted";
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
  const reads: string[] = [];
  try {
    Object.defineProperty(globalThis, name, {
      configurable: true,
      get() {
        reads.push(name);
        return true;
      },
    });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(
      join(root, "src/router.ts"),
      `import { createRouter } from "@tanstack/react-router";
       import { routeTree } from "virtual:tanstack-route-tree";
       export const getRouter = () => createRouter({ routeTree });`,
    );
    await Bun.write(
      join(root, "src/routes/__root.tsx"),
      `import { createRootRoute, Outlet } from "@tanstack/react-router";
       globalThis.__forgeDynamicImportExecuted;
       export const Route = createRootRoute({ component: () => <Outlet/> });`,
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      `import { createFileRoute } from "@tanstack/react-router";
       export const Route = createFileRoute("/")({ component: () => null });`,
    );
    for (const expression of [
      `(await import("./actions")).first === first`,
      `(await import(globalThis.__forgeDynamicPath)).first === first`,
      `require("./actions").first === first`,
      `require(globalThis.__forgeDynamicPath).first === first`,
      `(() => { const { require: loader } = globalThis; return loader("./actions"); })()`,
      `(() => { const { createRequire: load } = process.getBuiltinModule("module"); return load(import.meta.url)("./actions.ts").first === first; })()`,
      `(() => { const { ["createRequire"]: load } = process.getBuiltinModule("module"); return load(import.meta.url)("./actions.ts"); })()`,
      `process.getBuiltinModule("module")["create" + "Require"](import.meta.url)("node:path")`,
      `process.getBuiltinModule("module")[globalThis.__forgeDynamicName](import.meta.url)("node:path")`,
      `(() => { const { [globalThis.__forgeDynamicName]: load } = process.getBuiltinModule("module"); return load(import.meta.url)("node:path"); })()`,
      `globalThis.module.createRequire("/tmp/actions")("./actions")`,
      `globalThis.eval("require('./actions')")`,
      `new Function("return require('./actions')")()`,
      `(() => {}).constructor("return require('./actions')")()`,
      `globalThis[globalThis.__forgeDynamicName]("./actions")`,
      `({ nested: () => import("./actions") })`,
    ]) {
      await Bun.write(
        join(root, "src/actions.ts"),
        `import { createServerFn, createMiddleware } from "@tanstack/react-start";
         const client = createMiddleware({ type: "function" }).client(({ next }) => next());
         const group = createMiddleware({ type: "function" }).middleware(globalThis.__forgeDynamicImportExecuted ? [client] : []);
         export const first = createServerFn().middleware([group]).handler(async () => ${expression});
         export const second = createServerFn().middleware([group]).handler(() => 2);`,
      );
      await expect(
        buildTanStackStart({
          root,
          outdir: "dist",
          rustCompiler,
          serverFunctionModules: ["src/actions.ts"],
        }),
      ).rejects.toThrow(
        "Forge Rust compiler could not lower src/actions.ts (exit 6): shared dynamic middleware cannot use runtime imports",
      );
      expect(reads).toEqual([]);
    }
    await Bun.write(
      join(root, "src/actions.ts"),
      `import { createServerFn, createMiddleware } from "@tanstack/react-start";
       import { join as serverJoin } from "node:path";
       const client = createMiddleware({ type: "function" }).client(({ next }) => next());
       const group = createMiddleware({ type: "function" }).middleware(globalThis.__forgeDynamicImportExecuted ? [client] : []);
       export const first = createServerFn().middleware([group]).handler(() => serverJoin("private-first", "value"));
       export const second = createServerFn().middleware([group]).handler(() => serverJoin("private-second", "value"));`,
    );
    await expect(
      buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler,
        serverFunctionModules: ["src/actions.ts"],
      }),
    ).rejects.toThrow("Unsupported middleware import node:path");
    expect(reads).toEqual([]);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
}, 30_000);

test("rejects unproven shared dynamic actions with a direct server-only leaf", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-shared-leaf-"));
  try {
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(
      join(root, "src/router.ts"),
      `import { createRouter } from "@tanstack/react-router";
       import { routeTree } from "virtual:tanstack-route-tree";
       export const getRouter = () => createRouter({ routeTree });`,
    );
    await Bun.write(
      join(root, "src/routes/__root.tsx"),
      `import { createRootRoute, Outlet } from "@tanstack/react-router";
       export const Route = createRootRoute({ component: () => <Outlet/> });`,
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      `import { createFileRoute } from "@tanstack/react-router";
       export const Route = createFileRoute("/")({ component: () => null });`,
    );
    await Bun.write(
      join(root, "src/leaf.server.ts"),
      `export function secret(value: string) { return "private-leaf:" + value; }`,
    );
    await Bun.write(
      join(root, "src/actions.ts"),
      `import { createServerFn, createMiddleware } from "@tanstack/react-start";
       import { secret } from "./leaf.server";
       const client = createMiddleware({ type: "function" }).client(({ next }) => next());
       const group = createMiddleware({ type: "function" }).middleware(globalThis.__forgeSharedChoice ? [client] : []);
       export const first = createServerFn().middleware([group]).handler(() => secret("first"));
       export const second = createServerFn().middleware([group]).handler(() => secret("second"));`,
    );
    const build = buildTanStackStart({
      root,
      outdir: "dist",
      rustCompiler,
      serverFunctionModules: ["src/actions.ts"],
    });
    await expect(build).rejects.toThrow("Unsupported middleware path");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 30_000);

test("compares upstream and Forge shared selector initialization", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-upstream-selector-"));
  const names = ["__forgeUpstreamFirst", "__forgeUpstreamSecond"] as const;
  const descriptors = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
  const reads: string[] = [];
  const source = `
    import { createServerFn, createMiddleware } from "@tanstack/react-start";
    const client = createMiddleware({ type: "function" }).client((args) => ({ result: typeof args.middleware[0].options.middleware[1].options.server + ":" + typeof args.validator }));
    const server = createMiddleware({ type: "function" }).server(({ next }) => next({ context: { secret: "private-upstream" } }));
    const choice = globalThis.__forgeUpstreamFirst && globalThis.__forgeUpstreamSecond;
    const group = createMiddleware({ type: "function" }).middleware(choice ? [client, server] : [server]);
    export const first = createServerFn().middleware([group]).validator((value) => value).handler(() => "private-first");
    export const second = createServerFn().middleware([group]).handler(() => "private-second");
  `;
  try {
    for (const name of names) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        get() {
          reads.push(name);
          return true;
        },
      });
    }
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    const exampleRequire = createRequire(join(import.meta.dir, "package.json"));
    const runtimeManifestPath = exampleRequire.resolve("@tanstack/react-start/package.json");
    const runtimeManifest = await Bun.file(runtimeManifestPath).json();
    expect(runtimeManifest.version).toBe("1.170.1");
    expect(runtimeManifest.dependencies["@tanstack/start-plugin-core"]).toBe("1.173.1");
    const runtimeRequire = createRequire(runtimeManifestPath);
    const compilerManifestPath = runtimeRequire.resolve("@tanstack/start-plugin-core/package.json");
    const compilerManifest = await Bun.file(compilerManifestPath).json();
    expect(compilerManifest.version).toBe(
      runtimeManifest.dependencies["@tanstack/start-plugin-core"],
    );
    const compilerDir = join(
      dirname(compilerManifestPath),
      dirname(compilerManifest.exports["."].import.default),
      "start-compiler",
    );
    const { StartCompiler, getLookupKindsForEnv } = await import(
      pathToFileURL(join(compilerDir, "compiler.js")).href
    );
    const { getLookupConfigurationsForEnv } = await import(
      pathToFileURL(join(compilerDir, "config.js")).href
    );
    const id = join(root, "actions.ts").replaceAll("\\", "/");
    const compile = async (env: "client" | "server", split: boolean) => {
      const compiler = new StartCompiler({
        env,
        envName: env === "client" ? "client" : "ssr",
        root: root.replaceAll("\\", "/"),
        lookupConfigurations: getLookupConfigurationsForEnv(env, "react"),
        lookupKinds: getLookupKindsForEnv(env),
        loadModule: async () => {},
        resolveId: async () => null,
        framework: "react",
        providerEnvName: "server",
        mode: "build",
        getKnownServerFns: () => ({}),
      });
      const result = await compiler.compile({
        code: source,
        id: split ? `${id}?tss-serverfn-split` : id,
      });
      expect(result).not.toBeNull();
      return result.code as string;
    };
    const client = await compile("client", false);
    const ssr = await compile("server", false);
    const provider = await compile("server", true);
    expect(client).not.toMatch(/private-(upstream|first|second)/);
    expect(provider).toContain("private-upstream");
    expect(provider).toContain("first_createServerFn_handler");
    expect(provider).toContain("second_createServerFn_handler");
    const lowered = await lowerRustStartFunctions(rustCompiler, "src/actions.ts", source);
    expect(lowered.providers).toHaveLength(2);
    expect(lowered.providers[0]!.code).toContain("second_createServerFn_handler");
    expect(lowered.providers[1]!.code).toContain(
      `forge-start:provider:${lowered.providers[0]!.id}`,
    );
    expect(reads).toEqual([]);
    const groups: object[] = [];
    for (const [name, code] of [
      ["ssr", ssr],
      ["provider", provider],
      ["client", client],
      ["forge-ssr", lowered.ssr],
      ["forge-provider", lowered.providers[0]!.code],
      ["forge-client", lowered.browser],
    ] as const) {
      const file = join(root, `${name}.mjs`);
      await Bun.write(file, `${code}\nexport { group, client, server };`);
      const loaded = await import(pathToFileURL(file).href);
      expect(reads.splice(0)).toEqual([...names]);
      expect(loaded.group.options.middleware[0]).toBe(loaded.client);
      expect(loaded.group.options.middleware[1]).toBe(loaded.server);
      if (name.endsWith("provider")) {
        expect(typeof loaded.first_createServerFn_handler).toBe("function");
        expect(typeof loaded.second_createServerFn_handler).toBe("function");
      } else {
        const storage = Reflect.get(globalThis, Symbol.for("tanstack-start:start-storage-context"));
        expect(await storage.run({ startOptions: {} }, () => loaded.first())).toBe(
          name.endsWith("ssr") ? "function:function" : "undefined:undefined",
        );
        const calls: string[] = [];
        loaded.client.options.client = async () => {
          calls.push("original");
          return { result: "shared middleware" };
        };
        await storage.run({ startOptions: {} }, async () => {
          expect(await loaded.first()).toBe("shared middleware");
          loaded.client.options.client = async () => {
            calls.push("mutated");
            return { result: "mutated middleware" };
          };
          expect(await loaded.second()).toBe("mutated middleware");
        });
        expect(calls).toEqual(["original", "mutated"]);
      }
      expect(reads).toEqual([]);
      groups.push(loaded.group);
    }
    expect(new Set(groups).size).toBe(6);
    Object.defineProperty(globalThis, names[0], {
      configurable: true,
      get() {
        reads.push(names[0]);
        throw new Error("upstream selector failure");
      },
    });
    const throwingFile = join(root, "throwing.mjs");
    await Bun.write(throwingFile, provider);
    await expect(import(pathToFileURL(throwingFile).href)).rejects.toThrow(
      "upstream selector failure",
    );
    expect(reads.splice(0)).toEqual([names[0]]);
    expect(reads).toEqual([]);
  } finally {
    names.forEach((name, index) => {
      const descriptor = descriptors[index];
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    });
    await rm(root, { recursive: true, force: true });
  }
}, 15_000);

test("preserves shared middleware observations in SSR and browser RPC", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-shared-observation-"));
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "__forgeParityChoice");
  try {
    Object.defineProperty(globalThis, "__forgeParityChoice", { configurable: true, value: true });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(
      join(root, "src/router.ts"),
      `import { createRouter } from "@tanstack/react-router";
       import { routeTree } from "virtual:tanstack-route-tree";
       export const getRouter = () => createRouter({ routeTree });`,
    );
    await Bun.write(
      join(root, "src/routes/__root.tsx"),
      `import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router";
       export const Route = createRootRoute({ component: () => <html><head><script dangerouslySetInnerHTML={{ __html: "globalThis.__forgeParityChoice = true" }}/></head><body><Outlet/><Scripts/></body></html> });`,
    );
    await Bun.write(
      join(root, "src/actions.ts"),
      `import { createServerFn, createMiddleware } from "@tanstack/react-start";
       const client = createMiddleware({ type: "function" }).client((args) => args.next({ sendContext: { observation: typeof args.middleware[0].options.middleware[1].options.server + ":" + typeof args.validator } }));
       const server = createMiddleware({ type: "function" }).server(({ next }) => next({ context: { value: "private-observation" } }));
       const choice = globalThis.__forgeParityChoice;
       const group = createMiddleware({ type: "function" }).middleware(choice ? [client, server] : [server]);
       export const first = createServerFn().middleware([group]).validator((value) => value).handler(({ context }) => context.observation + ":" + context.value);
       export const second = createServerFn().middleware([group]).validator((value) => value).handler(({ context }) => context.observation + ":" + context.value);`,
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      `import { useEffect, useState } from "react";
       import { createFileRoute } from "@tanstack/react-router";
       import { first, second } from "../actions";
       export const Route = createFileRoute("/")({ loader: async () => await first(), component: Page });
       function Page() {
         const value = Route.useLoaderData();
         const [result, setResult] = useState("waiting");
         useEffect(() => { document.body.dataset.ready = "true"; }, []);
         return <><p id="ssr">{value}</p><button id="run" onClick={async () => setResult(await second())}>Run</button><output>{result}</output></>;
       }`,
    );
    const result = await buildTanStackStart({
      root,
      outdir: "dist",
      rustCompiler,
      serverFunctionModules: ["src/actions.ts"],
    });
    for await (const asset of new Bun.Glob("**/*.js").scan({ cwd: join(root, "dist/public") })) {
      expect(await Bun.file(join(root, "dist/public", asset)).text()).not.toContain(
        "private-observation",
      );
    }
    const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
    const response = await handler.fetch(new Request("http://localhost/"));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("function:function:private-observation");
    const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: handler.fetch });
    try {
      await using browser = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
      await browser.navigate(server.url.href);
      await browser.evaluate(
        `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.body.dataset.ready === "true") return resolve(true); if (performance.now() > deadline) return reject(new Error("Browser did not hydrate")); requestAnimationFrame(check); } check(); })`,
      );
      await browser.click("#run");
      await browser.evaluate(
        `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.querySelector("output").textContent !== "waiting") return resolve(true); if (performance.now() > deadline) return reject(new Error("Action did not finish")); requestAnimationFrame(check); } check(); })`,
      );
      expect(await browser.evaluate("document.querySelector('output').textContent")).toBe(
        "undefined:undefined:private-observation",
      );
    } finally {
      await server.stop(true);
    }
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "__forgeParityChoice", descriptor);
    else Reflect.deleteProperty(globalThis, "__forgeParityChoice");
    await rm(root, { recursive: true, force: true });
  }
}, 30_000);

test("matches pinned upstream constructor literals in Forge SSR and browser RPC", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-own-constructor-"));
  const name = "__forgeOwnConstructorChoice";
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
  const source = `
    import { createServerFn, createMiddleware } from "@tanstack/react-start";
    const client = createMiddleware({ type: "function" }).client(({ next }) => next());
    const group = createMiddleware({ type: "function" }).middleware(globalThis.__forgeOwnConstructorChoice ? [client] : []);
    export const first = createServerFn().middleware([group]).handler(() => ({ constructor: 42 }).constructor);
    export const second = createServerFn().middleware([group]).handler(() => ({ constructor: 42 })['constructor']);
  `;
  try {
    Object.defineProperty(globalThis, name, { configurable: true, value: true });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    const runtimeManifestPath = createRequire(join(import.meta.dir, "package.json")).resolve(
      "@tanstack/react-start/package.json",
    );
    const runtimeManifest = await Bun.file(runtimeManifestPath).json();
    expect(runtimeManifest.version).toBe("1.170.1");
    expect(runtimeManifest.dependencies["@tanstack/start-plugin-core"]).toBe("1.173.1");
    const compilerManifestPath = createRequire(runtimeManifestPath).resolve(
      "@tanstack/start-plugin-core/package.json",
    );
    const compilerManifest = await Bun.file(compilerManifestPath).json();
    expect(compilerManifest.version).toBe("1.173.1");
    const compilerDir = join(
      dirname(compilerManifestPath),
      dirname(compilerManifest.exports["."].import.default),
      "start-compiler",
    );
    const { StartCompiler, getLookupKindsForEnv } = await import(
      pathToFileURL(join(compilerDir, "compiler.js")).href
    );
    const { getLookupConfigurationsForEnv } = await import(
      pathToFileURL(join(compilerDir, "config.js")).href
    );
    const compiler = new StartCompiler({
      env: "server",
      envName: "ssr",
      root: root.replaceAll("\\", "/"),
      lookupConfigurations: getLookupConfigurationsForEnv("server", "react"),
      lookupKinds: getLookupKindsForEnv("server"),
      loadModule: async () => {},
      resolveId: async () => null,
      framework: "react",
      providerEnvName: "server",
      mode: "build",
      getKnownServerFns: () => ({}),
    });
    const id = join(root, "src/actions.ts").replaceAll("\\", "/");
    const provider = await compiler.compile({ code: source, id: `${id}?tss-serverfn-split` });
    expect(provider).not.toBeNull();
    const providerFile = join(root, "upstream-provider.mjs");
    await Bun.write(providerFile, `${provider.code}\nexport { first, second };`);
    const upstream = await import(pathToFileURL(providerFile).href);
    const storage = Reflect.get(globalThis, Symbol.for("tanstack-start:start-storage-context"));
    const upstreamResults = await storage.run(
      {
        startOptions: {},
        contextAfterGlobalMiddlewares: {},
        request: new Request("http://localhost/"),
      },
      async () => [
        (await upstream.first.__executeServer({ method: "GET", context: {} })).result,
        (await upstream.second.__executeServer({ method: "GET", context: {} })).result,
      ],
    );
    expect(upstreamResults).toEqual([42, 42]);

    await Bun.write(join(root, "src/actions.ts"), source);
    await Bun.write(
      join(root, "src/router.ts"),
      `import { createRouter } from "@tanstack/react-router";
       import { routeTree } from "virtual:tanstack-route-tree";
       export const getRouter = () => createRouter({ routeTree });`,
    );
    await Bun.write(
      join(root, "src/routes/__root.tsx"),
      `import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router";
       export const Route = createRootRoute({ component: () => <html><head><script dangerouslySetInnerHTML={{ __html: "globalThis.__forgeOwnConstructorChoice = true" }}/></head><body><Outlet/><Scripts/></body></html> });`,
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      `import { useEffect, useState } from "react";
       import { createFileRoute } from "@tanstack/react-router";
       import { first, second } from "../actions";
       export const Route = createFileRoute("/")({ loader: async () => [await first(), await second()], component: Page });
       function Page() {
         const values = Route.useLoaderData();
         const [result, setResult] = useState("waiting");
         useEffect(() => { document.body.dataset.ready = "true"; }, []);
         return <><p id="ssr">{values.join(",")}</p><button id="run" onClick={async () => setResult([await first(), await second()].join(","))}>Run</button><output>{result}</output></>;
       }`,
    );
    const result = await buildTanStackStart({
      root,
      outdir: "dist",
      rustCompiler,
      serverFunctionModules: ["src/actions.ts"],
    });
    const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
    const response = await handler.fetch(new Request("http://localhost/"));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain(`<p id="ssr">${upstreamResults.join(",")}</p>`);
    const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: handler.fetch });
    try {
      await using browser = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
      await browser.navigate(server.url.href);
      await browser.evaluate(
        `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.body.dataset.ready === "true") return resolve(true); if (performance.now() > deadline) return reject(new Error("Browser did not hydrate")); requestAnimationFrame(check); } check(); })`,
      );
      await browser.click("#run");
      await browser.evaluate(
        `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.querySelector("output").textContent !== "waiting") return resolve(true); if (performance.now() > deadline) return reject(new Error("Browser actions did not finish")); requestAnimationFrame(check); } check(); })`,
      );
      expect(await browser.evaluate("document.querySelector('output').textContent")).toBe(
        upstreamResults.join(","),
      );
    } finally {
      await server.stop(true);
    }
  } finally {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
    await rm(root, { recursive: true, force: true });
  }
}, 30_000);

test("matches upstream shared-provider identity through a global loader", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-upstream-identity-"));
  const names = [
    "__forgeIdentityChoice",
    "__forgeIdentityEvents",
    "__forgeIdentityId",
    "loadAction",
  ] as const;
  const descriptors = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
  const events: string[] = [];
  const source = `
    import { createServerFn, createMiddleware } from "@tanstack/react-start";
    const client = createMiddleware({ type: "function" }).client(({ next }) => next());
    const group = createMiddleware({ type: "function" }).middleware(globalThis.__forgeIdentityChoice ? [client] : []);
    export const first = createServerFn().middleware([group]).handler(async () => (await globalThis.loadAction()).first === first);
    export const second = createServerFn().middleware([group]).handler(() => 2);
  `;
  try {
    Object.defineProperty(globalThis, names[0], {
      configurable: true,
      get() {
        events.push("selector");
        return true;
      },
    });
    Object.defineProperty(globalThis, names[1], { configurable: true, value: events });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    const exampleRequire = createRequire(join(import.meta.dir, "package.json"));
    const runtimeManifestPath = exampleRequire.resolve("@tanstack/react-start/package.json");
    const runtimeManifest = await Bun.file(runtimeManifestPath).json();
    expect(runtimeManifest.version).toBe("1.170.1");
    expect(runtimeManifest.dependencies["@tanstack/start-plugin-core"]).toBe("1.173.1");
    const compilerManifestPath = createRequire(runtimeManifestPath).resolve(
      "@tanstack/start-plugin-core/package.json",
    );
    const compilerManifest = await Bun.file(compilerManifestPath).json();
    expect(compilerManifest.version).toBe("1.173.1");
    const compilerDir = join(
      dirname(compilerManifestPath),
      dirname(compilerManifest.exports["."].import.default),
      "start-compiler",
    );
    const { StartCompiler, getLookupKindsForEnv } = await import(
      pathToFileURL(join(compilerDir, "compiler.js")).href
    );
    const { getLookupConfigurationsForEnv } = await import(
      pathToFileURL(join(compilerDir, "config.js")).href
    );
    const compiler = new StartCompiler({
      env: "server",
      envName: "ssr",
      root: root.replaceAll("\\", "/"),
      lookupConfigurations: getLookupConfigurationsForEnv("server", "react"),
      lookupKinds: getLookupKindsForEnv("server"),
      loadModule: async () => {},
      resolveId: async () => null,
      framework: "react",
      providerEnvName: "server",
      mode: "build",
      getKnownServerFns: () => ({}),
    });
    const id = join(root, "actions.ts").replaceAll("\\", "/");
    const ssr = await compiler.compile({ code: source, id });
    const provider = await compiler.compile({ code: source, id: `${id}?tss-serverfn-split` });
    expect(ssr).not.toBeNull();
    expect(provider).not.toBeNull();
    const lowered = await lowerRustStartFunctions(rustCompiler, "src/actions.ts", source);
    expect(lowered.providers).toHaveLength(2);
    expect(events).toEqual([]);

    const observations = [];
    for (const [label, callerCode, providerCode] of [
      ["upstream", ssr.code, provider.code],
      ["forge", lowered.ssr, lowered.providers[0]!.code],
    ] as const) {
      const directory = join(root, label);
      const callerFile = join(directory, "caller.mjs");
      const providerFile = join(directory, "provider.mjs");
      const resolverFile = join(directory, "resolver.mjs");
      await Bun.write(callerFile, callerCode);
      await Bun.write(providerFile, providerCode);
      await Bun.write(
        resolverFile,
        `export async function getServerFnById(id, access) {
          if (id !== globalThis.__forgeIdentityId || access.origin !== "server") throw new Error("unexpected server function resolution");
          globalThis.__forgeIdentityEvents.push("resolve");
          return (await import("./provider.mjs")).first_createServerFn_handler;
        }`,
      );
      const outdir = join(directory, "out");
      const build = await Bun.build({
        entrypoints: [callerFile],
        outdir,
        target: "bun",
        splitting: true,
        plugins: [
          {
            name: "identity-resolver",
            setup(builder) {
              builder.onResolve({ filter: /^#tanstack-start-server-fn-resolver$/ }, () => ({
                path: resolverFile,
              }));
            },
          },
        ],
      });
      expect(build.success).toBe(true);
      const caller = await import(pathToFileURL(join(outdir, "caller.js")).href);
      Object.defineProperty(globalThis, names[2], {
        configurable: true,
        value: caller.first.serverFnMeta.id,
      });
      Object.defineProperty(globalThis, names[3], {
        configurable: true,
        value: async () => {
          events.push("loadAction");
          return caller;
        },
      });
      events.push("call");
      const storage = Reflect.get(globalThis, Symbol.for("tanstack-start:start-storage-context"));
      const result = await storage.run(
        {
          startOptions: {},
          contextAfterGlobalMiddlewares: {},
          request: new Request("http://localhost/"),
        },
        () => caller.first(),
      );
      observations.push({ result, events: events.splice(0) });
    }
    expect(observations[0]).toEqual({
      result: false,
      events: ["selector", "call", "resolve", "selector", "loadAction"],
    });
    expect(observations[1]).toEqual(observations[0]);

    const unsplitFile = join(root, "unsplit.mjs");
    await Bun.write(unsplitFile, `${provider.code}\nexport { first };`);
    const unsplit = await import(pathToFileURL(unsplitFile).href);
    Object.defineProperty(globalThis, names[3], {
      configurable: true,
      value: async () => {
        events.push("loadAction");
        return unsplit;
      },
    });
    events.push("call");
    const storage = Reflect.get(globalThis, Symbol.for("tanstack-start:start-storage-context"));
    const response = await storage.run(
      {
        startOptions: {},
        contextAfterGlobalMiddlewares: {},
        request: new Request("http://localhost/"),
      },
      () => unsplit.first.__executeServer({ method: "GET", context: {} }),
    );
    expect(response).toEqual({ result: true });
    expect(events).toEqual(["selector", "call", "loadAction"]);
  } finally {
    names.forEach((name, index) => {
      const descriptor = descriptors[index];
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    });
    await rm(root, { recursive: true, force: true });
  }
}, 15_000);

test("fails closed for a server-only imported selector shared by actions", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-imported-selector-"));
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "__forgePrivateSelector");
  try {
    Reflect.deleteProperty(globalThis, "__forgePrivateSelector");
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(
      join(root, "node_modules/selector-fixture/package.json"),
      JSON.stringify({
        name: "selector-fixture",
        type: "module",
        exports: "./server.js",
      }),
    );
    await Bun.write(
      join(root, "node_modules/selector-fixture/server.js"),
      'export const choice = globalThis.__forgeSelectorChoice; globalThis.__forgePrivateSelector = "private-selector-marker";',
    );
    await Bun.write(
      join(root, "src/router.ts"),
      'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
    );
    await Bun.write(
      join(root, "src/routes/__root.tsx"),
      'import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <html><head/><body><Outlet/><Scripts/></body></html> });',
    );
    await Bun.write(
      join(root, "src/actions.ts"),
      `
      import { createServerFn, createMiddleware } from "@tanstack/react-start";
      import { choice } from "selector-fixture";
      const selected = createMiddleware({ type: "function" }).client(({ next }) => next()).server(({ next }) => next({ context: { value: "private-selected" } }));
      const alternate = createMiddleware({ type: "function" }).server(({ next }) => next({ context: { value: "private-alternate" } }));
      const group = createMiddleware({ type: "function" }).middleware(choice ? [selected] : [alternate]);
      export const first = createServerFn().middleware([group]).handler(({ context }) => context.value + ":first");
      export const second = createServerFn().middleware([group]).handler(({ context }) => context.value + ":second");
    `,
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      'import { createFileRoute } from "@tanstack/react-router"; import { first, second } from "../actions"; export const Route = createFileRoute("/")({ loader: async () => [await first(), await second()], component: () => <p>{Route.useLoaderData().join("|")}</p> });',
    );
    const error: unknown = await buildTanStackStart({
      root,
      outdir: "dist",
      rustCompiler,
      serverFunctionModules: ["src/actions.ts"],
    }).catch((failure: unknown) => failure);
    expect(error).toBeInstanceOf(Error);
    if (!(error instanceof Error)) throw new Error("Expected a build error");
    expect(error.message).toContain("Unsupported middleware path");
    expect(error.message).not.toContain("private-selector-marker");
    expect(error.cause).toBeInstanceOf(Error);
    expect(String(error.cause)).toContain("Unsupported middleware path");
    expect(Reflect.has(globalThis, "__forgePrivateSelector")).toBe(false);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "__forgePrivateSelector", descriptor);
    else Reflect.deleteProperty(globalThis, "__forgePrivateSelector");
    await rm(root, { recursive: true, force: true });
  }
}, 30_000);

test.each([false, true])(
  "shares dynamic middleware across provider calls in SSR and the browser (cyclic: %s)",
  async (cyclic) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-shared-provider-"));
    const names = [
      "__forgeSharedChoice",
      "__forgeSharedReads",
      "__forgeSharedValue",
      "__forgeSharedEvents",
    ] as const;
    const descriptors = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
    const reads: boolean[] = [];
    const events: string[] = [];
    let value = true;
    const setup = `
    globalThis.__forgeSharedReads = [];
    globalThis.__forgeSharedValue = true;
    Object.defineProperty(globalThis, "__forgeSharedChoice", { configurable: true, get() { globalThis.__forgeSharedReads.push(globalThis.__forgeSharedValue); return globalThis.__forgeSharedValue; } });
  `;
    try {
      Object.defineProperty(globalThis, names[0], {
        configurable: true,
        get() {
          const selected = reads.length === 0 ? false : value;
          reads.push(selected);
          events.push(`selector:${selected}`);
          return selected;
        },
      });
      Object.defineProperty(globalThis, names[2], {
        configurable: true,
        get: () => value,
        set: (next) => {
          value = next;
        },
      });
      Object.defineProperty(globalThis, names[3], { configurable: true, value: events });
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
      export const Route = createRootRoute({ component: () => <html><head><script dangerouslySetInnerHTML={{ __html: ${JSON.stringify(setup)} }}/></head><body><Outlet/><Scripts/></body></html> });
    `,
      );
      await Bun.write(
        join(root, "src/sentinel.server.ts"),
        cyclic
          ? `import { first } from "./actions"; globalThis.__forgeSharedEvents.push("import"); export const marker = (value) => String(value === first);`
          : `globalThis.__forgeSharedEvents.push("import"); export const marker = () => "";`,
      );
      await Bun.write(
        join(root, "src/actions.ts"),
        `
      import { createServerFn, createMiddleware } from "@tanstack/react-start";
      ${cyclic ? 'import { marker } from "./sentinel.server";' : ""}
      const client = createMiddleware({ type: "function" }).client(({ next }) => next());
      const selected = createMiddleware({ type: "function" }).server(({ next }) => next({ context: { selected: "private-selected" } }));
      const alternate = createMiddleware({ type: "function" }).server(({ next }) => next({ context: { selected: "private-alternate" } }));
      const choice = globalThis.__forgeSharedChoice;
      const group = createMiddleware({ type: "function" }).middleware(choice ? [client, selected] : [alternate]);
      export const first = createServerFn().middleware([group]).handler(({ context }) => { globalThis.__forgeSharedValue = false; return context.selected + ${cyclic ? '":" + marker(first)' : '""'} + ":first"; });
      export const second = createServerFn().middleware([group]).handler(({ context }) => context.selected + ":second");
    `,
      );
      await Bun.write(
        join(root, "src/routes/index.tsx"),
        `
      import { useEffect, useState } from "react";
      import { createFileRoute } from "@tanstack/react-router";
      import { first, second } from "../actions";
      export const Route = createFileRoute("/")({ loader: async () => ({ first: await first(), second: await second() }), component: Page });
      function Page() {
        const data = Route.useLoaderData();
        const [result, setResult] = useState("waiting");
        useEffect(() => { document.body.dataset.ready = "true"; }, []);
        return <><p id="ssr">{data.first}|{data.second}</p><button id="run" onClick={async () => { const one = await first(); globalThis.__forgeSharedValue = false; const two = await second(); setResult(one + "|" + two); }}>Run</button><output>{result}</output></>;
      }
    `,
      );
      if (cyclic) {
        const compiler = Bun.spawn([rustCompiler, "lower-many-v1", "ts", "src/actions.ts"], {
          stdin: new Blob([await Bun.file(join(root, "src/actions.ts")).text()]),
          stdout: "pipe",
          stderr: "pipe",
        });
        const [code, stdout, stderr] = await Promise.all([
          compiler.exited,
          new Response(compiler.stdout).text(),
          new Response(compiler.stderr).text(),
        ]);
        expect(code).toBe(6);
        expect(stdout).toBe("");
        expect(stderr).toContain("shared dynamic middleware cannot use runtime imports");
        expect(reads).toEqual([]);
        expect(events).toEqual([]);
      }
      const build = buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler,
        serverFunctionModules: ["src/actions.ts"],
      });
      if (cyclic) {
        await expect(build).rejects.toThrow(
          /Unsupported middleware path|Middleware graph re-enters action module/,
        );
        expect(reads).toEqual([]);
        expect(events).toEqual([]);
        return;
      }
      const result = await build;
      for await (const asset of new Bun.Glob("**/*.js").scan({ cwd: join(root, "dist/public") })) {
        expect(await Bun.file(join(root, "dist/public", asset)).text()).not.toContain("private-");
      }
      expect(reads).toEqual([]);
      expect(events).toEqual([]);
      const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
      const response = await handler.fetch(new Request("http://localhost/"));
      if (response.status !== 200) throw new Error(await response.text());
      expect(response.status).toBe(200);
      const html = await response.text();
      expect(html).toContain("private-selected:first");
      expect(html).toContain("private-selected:second");
      expect(reads).toEqual([false, true]);
      expect(events).toEqual(["selector:false", "selector:true"]);
      const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: handler.fetch });
      try {
        await using browser = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
        await browser.navigate(server.url.href);
        await browser.evaluate(
          `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.body.dataset.ready === "true") return resolve(true); if (performance.now() > deadline) return reject(new Error("Browser did not hydrate")); requestAnimationFrame(check); } check(); })`,
        );
        expect(await browser.evaluate("globalThis.__forgeSharedReads")).toEqual([true]);
        await browser.click("#run");
        await browser.evaluate(
          `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.querySelector("output").textContent !== "waiting") return resolve(true); if (performance.now() > deadline) return reject(new Error("Actions did not finish")); requestAnimationFrame(check); } check(); })`,
        );
        expect(await browser.evaluate("document.querySelector('output').textContent")).toBe(
          "private-selected:first|private-selected:second",
        );
        expect(await browser.evaluate("globalThis.__forgeSharedReads")).toEqual([true]);
        expect(reads).toEqual([false, true]);
      } finally {
        await server.stop(true);
      }
    } finally {
      names.forEach((name, index) => {
        const descriptor = descriptors[index];
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else Reflect.deleteProperty(globalThis, name);
      });
      await rm(root, { recursive: true, force: true });
    }
  },
  30_000,
);

for (const shared of [false, true]) {
  test(`calls an action named options through ${shared ? "shared dynamic" : "non-shared"} providers in SSR and browser RPC`, async () => {
    const root = await mkdtemp(join(import.meta.dir, ".native-options-middleware-"));
    const name = "__forgeOptionsChoice";
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    try {
      Object.defineProperty(globalThis, name, { configurable: true, value: true });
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
        export const Route = createRootRoute({ component: () => <html><head><script dangerouslySetInnerHTML={{ __html: "globalThis.__forgeOptionsChoice = true" }}/></head><body><Outlet/><Scripts/></body></html> });
      `,
      );
      await Bun.write(
        join(root, "src/actions.ts"),
        `
        import { createServerFn, createMiddleware } from "@tanstack/react-start";
        const client = createMiddleware({ type: "function" }).client(({ next }) => next());
        const server = createMiddleware({ type: "function" }).server(({ next }) => next({ context: { value: "private-options" } }));
        const group = createMiddleware({ type: "function" }).middleware(${shared ? "globalThis.__forgeOptionsChoice ? [client, server] : [server]" : "[client, server]"});
        export const options = createServerFn().middleware([group]).handler(({ context }) => context.value);
        export const other = createServerFn().middleware([group]).handler(() => "private-other");
      `,
      );
      await Bun.write(
        join(root, "src/routes/index.tsx"),
        `
        import { useEffect, useState } from "react";
        import { createFileRoute } from "@tanstack/react-router";
        import { options } from "../actions";
        export const Route = createFileRoute("/")({ loader: () => options(), component: Page });
        function Page() {
          const data = Route.useLoaderData();
          const [result, setResult] = useState("waiting");
          useEffect(() => { document.body.dataset.ready = "true"; }, []);
          return <><p id="ssr">{data}</p><button id="run" onClick={async () => setResult(await options())}>Run</button><output>{result}</output></>;
        }
      `,
      );
      const result = await buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler,
        serverFunctionModules: ["src/actions.ts"],
      });
      const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
      const response = await handler.fetch(new Request("http://localhost/"));
      expect(response.status).toBe(200);
      expect(await response.text()).toContain('<p id="ssr">private-options</p>');
      const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: handler.fetch });
      try {
        await using browser = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
        await browser.navigate(server.url.href);
        await browser.evaluate(
          `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.body.dataset.ready === "true") return resolve(true); if (performance.now() > deadline) return reject(new Error("Browser did not hydrate")); requestAnimationFrame(check); } check(); })`,
        );
        await browser.click("#run");
        await browser.evaluate(
          `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.querySelector("output").textContent === "private-options") return resolve(true); if (performance.now() > deadline) return reject(new Error("Browser action did not finish")); requestAnimationFrame(check); } check(); })`,
        );
        expect(await browser.evaluate("document.querySelector('output').textContent")).toBe(
          "private-options",
        );
      } finally {
        await server.stop(true);
      }
    } finally {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
      await rm(root, { recursive: true, force: true });
    }
  }, 30_000);
}

test("defers shared throwing middleware selectors until provider initialization", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-shared-selector-"));
  const sentinel = join(root, "executed");
  const name = "__forgeSharedThrowingSelector";
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
  let reads = 0;
  try {
    Object.defineProperty(globalThis, name, {
      configurable: true,
      get() {
        reads++;
        writeFileSync(sentinel, "executed");
        throw new Error("selector must not run during compilation");
      },
    });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(join(root, "src/router.ts"), "export const getRouter = () => null;");
    await Bun.write(join(root, "src/routes/__root.tsx"), "export const Route = null;");
    await Bun.write(join(root, "src/routes/index.tsx"), "export const Route = null;");
    await Bun.write(
      join(root, "src/sentinel.server.ts"),
      `import { writeFileSync } from "node:fs"; writeFileSync(${JSON.stringify(sentinel)}, "executed"); export function marker() { return true; }`,
    );
    const source = `
      import { createServerFn, createMiddleware } from "@tanstack/react-start";
      import { marker } from "./sentinel.server";
      const client = createMiddleware({ type: "function" }).client(({ next }) => next());
      const server = createMiddleware({ type: "function" }).server(({ next }) => next());
      const group = createMiddleware({ type: "function" }).middleware(globalThis.__forgeSharedThrowingSelector ? [client, server] : [server]);
      export const first = createServerFn().middleware([group]).handler(() => marker() ? "private-first" : "private-other");
      export const second = createServerFn().middleware([group]).handler(() => "private-second");
    `;
    await Bun.write(
      join(root, "src/actions.ts"),
      source
        .replace('import { marker } from "./sentinel.server";', "")
        .replace('marker() ? "private-first" : "private-other"', '"private-first"'),
    );
    await lowerRustStartFunctions(
      rustCompiler,
      "src/actions.ts",
      source.replace("globalThis.__forgeSharedThrowingSelector ?", "true ?"),
    );
    expect(await Bun.file(sentinel).exists()).toBe(false);
    await expect(lowerRustStartFunctions(rustCompiler, "src/actions.ts", source)).rejects.toThrow(
      "shared dynamic middleware cannot use runtime imports",
    );
    const lowered = await lowerRustStartFunctions(
      rustCompiler,
      "src/actions.ts",
      source
        .replace('import { marker } from "./sentinel.server";', "")
        .replace('marker() ? "private-first" : "private-other"', '"private-first"'),
    );
    expect(reads).toBe(0);
    expect(await Bun.file(sentinel).exists()).toBe(false);
    const provider = join(root, "src/provider.ts");
    await Bun.write(provider, lowered.providers[0]!.code);
    await expect(import(pathToFileURL(provider).href)).rejects.toThrow(
      "selector must not run during compilation",
    );
    expect(await Bun.file(sentinel).text()).toBe("executed");
    expect(reads).toBe(1);
    const probe = join(root, "src/probe.ts");
    await Bun.write(probe, source);
    await expect(import(pathToFileURL(probe).href)).rejects.toThrow(
      "selector must not run during compilation",
    );
    expect(await Bun.file(sentinel).text()).toBe("executed");
    expect(reads).toBe(2);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
    await rm(root, { recursive: true, force: true });
  }
}, 15_000);

test("preserves logical predicate short-circuiting across SSR and browser callers", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-logical-middleware-"));
  const names = [
    "__forgeLogicalFalse",
    "__forgeLogicalNull",
    "__forgeLogicalTrue",
    "__forgeLogicalSkipped",
    "__forgeLogicalSlot",
  ] as const;
  const descriptors = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
  const reads: string[] = [];
  const values = [false, null, true, true, false];
  const setup = `
    globalThis.__forgeLogicalReads = [];
    for (const [name, value] of ${JSON.stringify(names.map((name, index) => [name, values[index]]))}) {
      Object.defineProperty(globalThis, name, { configurable: true, get() { globalThis.__forgeLogicalReads.push(name); return value; } });
    }
  `;
  try {
    names.forEach((name, index) =>
      Object.defineProperty(globalThis, name, {
        configurable: true,
        get() {
          reads.push(name);
          return values[index];
        },
      }),
    );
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
      export const Route = createRootRoute({ component: () => <html><head><script dangerouslySetInnerHTML={{ __html: ${JSON.stringify(setup)} }}/></head><body><Outlet/><Scripts/></body></html> });
    `,
    );
    await Bun.write(
      join(root, "src/actions.ts"),
      `
      import { createServerFn as action, createMiddleware as middleware } from "@tanstack/react-start";
      const client = middleware({ type: "function" }).client(({ next }) => next({ sendContext: { prefix: "logical-client:" } }));
      const alternate = middleware({ type: "function" }).client(({ next }) => next({ sendContext: { prefix: "alternate-client:" } }));
      const server = middleware({ type: "function" }).server(({ context, next }) => next({ context: { trace: context.prefix + "private-logical:" } }));
      const flag = globalThis.__forgeLogicalFalse;
      const choice = (flag && globalThis.__forgeLogicalSkipped) || (globalThis.__forgeLogicalNull ?? globalThis.__forgeLogicalTrue);
      export const first = action().middleware(choice ? [globalThis.__forgeLogicalSlot ? client : alternate, server] : [server]).handler(({ context }) => context.trace + "private-first");
      export const second = action().middleware(((globalThis.__forgeLogicalTrue || globalThis.__forgeLogicalSkipped) && !(false ?? globalThis.__forgeLogicalSkipped)) ? [client, server] : [server]).handler(({ context }) => context.trace + "private-second");
    `,
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      `
      import { useEffect, useState } from "react";
      import { createFileRoute } from "@tanstack/react-router";
      import { first, second } from "../actions";
      export const Route = createFileRoute("/")({ loader: async () => ({ first: await first(), second: await second() }), component: Page });
      function Page() {
        const data = Route.useLoaderData();
        const [result, setResult] = useState("waiting");
        useEffect(() => { document.body.dataset.ready = "true"; }, []);
        return <><p>{data.first}</p><p>{data.second}</p><button id="run-first" onClick={async () => setResult(await first())}>First</button><button id="run" onClick={async () => setResult(await second())}>Second</button><output>{result}</output></>;
      }
    `,
    );
    const actionsPath = join(root, "src/actions.ts");
    const unstableActions = await Bun.file(actionsPath).text();
    let stableActions = unstableActions;
    for (const [index, name] of names.entries()) {
      if (name === "__forgeLogicalSkipped") continue;
      stableActions = stableActions.replaceAll(`globalThis.${name}`, JSON.stringify(values[index]));
    }
    stableActions = stableActions.replace("null ?? true", "true ?? false");
    await Bun.write(actionsPath, stableActions);
    const result = await buildTanStackStart({
      root,
      outdir: "dist",
      rustCompiler,
      serverFunctionModules: ["src/actions.ts"],
    });
    let publicCode = "";
    for await (const asset of new Bun.Glob("**/*.js").scan({
      cwd: join(root, "dist/public"),
    })) {
      publicCode += await Bun.file(join(root, "dist/public", asset)).text();
    }
    expect(publicCode).toContain("logical-client:");
    expect(publicCode).toContain("alternate-client:");
    expect(publicCode).not.toMatch(/private-(logical|first|second)/);
    const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
    const response = await handler.fetch(new Request("http://localhost/"));
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("alternate-client:private-logical:private-first");
    expect(html).toContain("logical-client:private-logical:private-second");
    expect(reads).toEqual([]);
    expect(reads).not.toContain(names[3]);
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: handler.fetch,
    });
    try {
      await using browser = new Bun.WebView({
        backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false },
      });
      await browser.navigate(server.url.href);
      await browser.evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 5000;
        function check() { if (document.body.dataset.ready === 'true') return resolve(true); if (performance.now() > deadline) return reject(new Error('Browser did not hydrate')); requestAnimationFrame(check); }
        check();
      })`);
      expect(await browser.evaluate("globalThis.__forgeLogicalReads")).toEqual([]);
      await browser.click("#run-first");
      await browser.evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 5000;
        function check() { if (document.querySelector('output').textContent !== 'waiting') return resolve(true); if (performance.now() > deadline) return reject(new Error('First browser action did not finish')); requestAnimationFrame(check); }
        check();
      })`);
      expect(await browser.evaluate("document.querySelector('output').textContent")).toBe(
        "alternate-client:private-logical:private-first",
      );
      await browser.click("#run");
      await browser.evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 5000;
        function check() { if (document.querySelector('output').textContent === 'logical-client:private-logical:private-second') return resolve(true); if (performance.now() > deadline) return reject(new Error('Browser action did not finish')); requestAnimationFrame(check); }
        check();
      })`);
      expect(await browser.evaluate("document.querySelector('output').textContent")).toBe(
        "logical-client:private-logical:private-second",
      );
      expect(await browser.evaluate("globalThis.__forgeLogicalReads")).toEqual([]);
    } finally {
      await server.stop(true);
    }
    await Bun.write(
      actionsPath,
      unstableActions.replace(
        "((globalThis.__forgeLogicalTrue || globalThis.__forgeLogicalSkipped) && !(false ?? globalThis.__forgeLogicalSkipped)) ? [client, server] : [server]",
        "choice ? [client, server] : [server]",
      ),
    );
    await expect(
      buildTanStackStart({
        root,
        outdir: "dist-rejected",
        rustCompiler,
        serverFunctionModules: ["src/actions.ts"],
      }),
    ).rejects.toThrow("Forge Rust compiler could not lower src/actions.ts");
  } finally {
    names.forEach((name, index) => {
      const descriptor = descriptors[index];
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    });
    await rm(root, { recursive: true, force: true });
  }
}, 30_000);
