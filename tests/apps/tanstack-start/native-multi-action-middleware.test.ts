import { expect, spyOn, test } from "bun:test";
import { existsSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { inspect } from "node:util";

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

async function buildPrivately(root: string, secrets: readonly string[]) {
  const result = await buildTanStackStart({
    root,
    outdir: "dist",
    rustCompiler,
    serverFunctionModules: ["src/actions.ts"],
  });
  let client = "";
  for await (const asset of new Bun.Glob("**/*.js").scan(join(root, "dist/public")))
    client += await Bun.file(join(root, "dist/public", asset)).text();
  expect(client).not.toBe("");
  for (const secret of secrets) expect(client).not.toContain(secret);
  return result;
}

test.each([
  ["raw", "createServerFn", 'factory().handler(() => "PRIVATE_QUERY_MARKER")'],
  ["url", "createServerFn", 'factory().handler(() => "PRIVATE_QUERY_MARKER")'],
  ["raw", "createServerFn", 'factory()[globalThis.method](() => "PRIVATE_QUERY_MARKER")'],
  ["url", "createServerFn", 'factory()[globalThis.method](() => "PRIVATE_QUERY_MARKER")'],
  ["raw", "createMiddleware", 'factory().server(() => "PRIVATE_QUERY_MARKER")'],
  ["url", "createMiddleware", 'factory().server(() => "PRIVATE_QUERY_MARKER")'],
  ["raw", "createMiddleware", 'factory()[globalThis.method](() => "PRIVATE_QUERY_MARKER")'],
  ["url", "createMiddleware", 'factory()[globalThis.method](() => "PRIVATE_QUERY_MARKER")'],
])(
  "rejects browser ?%s imports of reexported %s source without disclosure",
  async (query, factory, expression) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-query-private-"));
    const marker = "PRIVATE_QUERY_MARKER";
    try {
      await Promise.all(
        Object.entries({
          [join(root, "package.json")]: '{"type":"module"}',
          [join(root, "src/router.ts")]:
            'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
          [join(root, "src/routes/__root.tsx")]:
            'import { createRootRoute, Outlet } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <Outlet/> });',
          [join(root, "src/routes/index.tsx")]:
            `import { createFileRoute } from "@tanstack/react-router"; import source from "../note.ts?${query}"; export const Route = createFileRoute("/")({ component: () => <p>{source}</p> });`,
          [join(root, "src/factory.ts")]:
            `export { ${factory} as factory } from "@tanstack/react-start";`,
          [join(root, "src/note.ts")]:
            `import { factory } from "./factory"; export const secret = ${expression};`,
        }).map(([file, contents]) => Bun.write(file, contents)),
      );
      let failure: unknown;
      try {
        await buildTanStackStart({ root, outdir: "dist", rustCompiler });
      } catch (error) {
        failure = error;
      }
      const diagnostics = inspect(failure, { depth: null });
      expect(diagnostics).not.toContain(marker);
      if (existsSync(join(root, "dist"))) {
        for await (const file of new Bun.Glob("**/*").scan({
          cwd: join(root, "dist"),
          onlyFiles: true,
        })) {
          expect(file).not.toContain(marker);
          expect(await Bun.file(join(root, "dist", file)).text()).not.toContain(marker);
        }
      }
      expect(diagnostics).toContain(`?${query} would expose server code`);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  30_000,
);

test.each([
  [
    "reexported server factory",
    'export { createServerFn as factory } from "@tanstack/react-start";',
    'import { factory } from "./factory"; export const secret = factory().handler(() => "PRIVATE_MARKER");',
    "text",
  ],
  [
    "reexported middleware factory",
    'export { createMiddleware as factory } from "@tanstack/react-start";',
    'import { factory } from "./factory"; export const secret = factory().server(() => "PRIVATE_MARKER");',
    "text",
  ],
  [
    "computed builder method",
    'export { createServerFn as factory } from "@tanstack/react-start";',
    'import { factory } from "./factory"; export const secret = factory()[globalThis.method](() => "PRIVATE_MARKER");',
    "text",
  ],
  [
    "unknown factory",
    "export const factory = globalThis.factory;",
    'import { factory } from "./factory"; export const secret = factory()(() => "PRIVATE_MARKER");',
    "text",
  ],
  ["malformed source", "", 'export const secret = (() => "PRIVATE_MARKER"', "text"],
  [
    "code embedded in JSON",
    "",
    JSON.stringify({ source: 'factory().handler(() => "PRIVATE_MARKER")' }),
    "json",
  ],
])(
  "rejects browser attributed imports containing %s without disclosure",
  async (_case, factory, source, type) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-text-private-"));
    const marker = "PRIVATE_MARKER";
    try {
      await Promise.all(
        Object.entries({
          [join(root, "package.json")]: '{"type":"module"}',
          [join(root, "src/router.ts")]:
            'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
          [join(root, "src/routes/__root.tsx")]:
            'import { createRootRoute, Outlet } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <Outlet/> });',
          [join(root, "src/routes/index.tsx")]:
            `import { createFileRoute } from "@tanstack/react-router"; import source from "../note.ts" with { type: "${type}" }; export const Route = createFileRoute("/")({ component: () => <p>{JSON.stringify(source)}</p> });`,
          [join(root, "src/factory.ts")]: factory,
          [join(root, "src/note.ts")]: source,
        }).map(([file, contents]) => Bun.write(file, contents)),
      );
      let failure: unknown;
      try {
        await buildTanStackStart({ root, outdir: "dist", rustCompiler });
      } catch (error) {
        failure = error;
      }
      const diagnostics = inspect(failure, { depth: null });
      expect(diagnostics.includes(marker)).toBe(false);
      expect(diagnostics).toContain(`${type} import would expose server code`);
      if (existsSync(join(root, "dist"))) {
        for await (const file of new Bun.Glob("**/*").scan({
          cwd: join(root, "dist"),
          onlyFiles: true,
        })) {
          expect((await Bun.file(join(root, "dist", file)).text()).includes(marker)).toBe(false);
        }
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  30_000,
);

test("preserves plain browser text imports", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-text-public-"));
  try {
    await Promise.all(
      Object.entries({
        [join(root, "package.json")]: '{"type":"module"}',
        [join(root, "src/router.ts")]:
          'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
        [join(root, "src/routes/__root.tsx")]:
          'import { createRootRoute, Outlet } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <Outlet/> });',
        [join(root, "src/routes/index.tsx")]:
          'import { createFileRoute } from "@tanstack/react-router"; import source from "../note.ts" with { type: "text" }; export const Route = createFileRoute("/")({ component: () => <p>{source}</p> });',
        [join(root, "src/note.ts")]: "plain text, not TypeScript!",
      }).map(([file, contents]) => Bun.write(file, contents)),
    );
    const result = await buildTanStackStart({ root, outdir: "dist", rustCompiler });
    expect(await Bun.file(result.clientEntry).text()).toContain("plain text, not TypeScript!");
    const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
    expect(await (await handler.fetch(new Request("http://localhost/"))).text()).toContain(
      "plain text, not TypeScript!",
    );
    await Bun.write(join(root, "src/note.ts"), "export const version = 42;");
    const dataModule = await buildTanStackStart({ root, outdir: "data-module", rustCompiler });
    expect(await Bun.file(dataModule.clientEntry).text()).toContain("export const version = 42;");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 30_000);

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
  "builds a %s graph privately without executing it",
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
      await buildPrivately(root, ["__forgeDiagnostic"]);
      expect(reads).toEqual([]);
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
      await using browser = new Bun.WebView({
        backend:
          process.platform === "linux"
            ? {
                type: "chrome",
                path: "/usr/bin/chromium",
                argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
                url: false,
              }
            : { type: "chrome", url: false },
      });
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
    expect(calls).toContain("compile-v1");
    expect(calls).not.toContain("lower-many-imported-v1");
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
      await using browser = new Bun.WebView({
        backend:
          process.platform === "linux"
            ? {
                type: "chrome",
                path: "/usr/bin/chromium",
                argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
                url: false,
              }
            : { type: "chrome", url: false },
      });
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
  const plugin = join(import.meta.dir, "../../../src/plugins/tanstack-start.ts").replaceAll(
    "\\",
    "/",
  );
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
  "keeps %s shared dynamic imported middleware private without executing it at build",
  async (_kind, serverLoad, _diagnostic, serverPrefix = "") => {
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
      await buildPrivately(root, [
        "private-first",
        "private-second",
        "private-server:",
        "private-browser-callback",
      ]);
      expect(reads).toEqual([]);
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
  "keeps %s reentrant shared dynamic imported middleware private across mapped targets",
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
      await buildPrivately(root, [
        "private-first",
        "private-second",
        "private-guard:",
        "private-browser-sentinel",
      ]);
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
        await using browser = new Bun.WebView({
          backend:
            process.platform === "linux"
              ? {
                  type: "chrome",
                  path: "/usr/bin/chromium",
                  argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
                  url: false,
                }
              : { type: "chrome", url: false },
        });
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
  const plugin = join(import.meta.dir, "../../../src/plugins/tanstack-start.ts").replaceAll(
    "\\",
    "/",
  );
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

test("general compiler keeps action source consistent across build targets", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-general-snapshot-"));
  const action = (generation: string) =>
    `import { createMiddleware, createServerFn } from "@tanstack/react-start"; const client = createMiddleware({ type: "function" }).client(({ next }) => next({ sendContext: { generation: "public-generation-${generation}" } })); export const first = createServerFn().middleware([client]).handler(() => "private-generation-${generation}");`;
  const originalSpawn = Bun.spawn.bind(Bun);
  let mutations = 0;
  let actionFile = "src/actions.ts";
  let mutationFile = actionFile;
  let operation: "change" | "delete" | "rename" = "change";
  let mutationStage: "inspect" | "client" = "client";
  const spawn = spyOn(Bun, "spawn").mockImplementation(
    new Proxy(originalSpawn, {
      apply(target, thisArg, args) {
        const [command, options] = args;
        if (
          Array.isArray(command) &&
          command[1] === "compile-v1" &&
          command[3] === mutationStage &&
          command[4] === actionFile &&
          mutations === 0
        ) {
          mutations++;
          const path = join(root, mutationFile);
          if (operation === "delete") unlinkSync(path);
          else if (operation === "rename") renameSync(path, `${path}.moved`);
          else writeFileSync(path, action("after"));
        }
        return Reflect.apply(target, thisArg, args);
      },
    }),
  );
  try {
    await Promise.all(
      Object.entries({
        "package.json": '{"type":"module"}',
        "src/router.ts":
          'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
        "src/routes/__root.tsx":
          'import { createRootRoute, Outlet } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <Outlet/> });',
        "src/routes/index.tsx":
          'import { createFileRoute } from "@tanstack/react-router"; import { first } from "../actions"; export const Route = createFileRoute("/")({ loader: () => first(), component: () => <p>{Route.useLoaderData()}</p> });',
        "src/actions.ts": action("before"),
      }).map(([file, contents]) => Bun.write(join(root, file), contents)),
    );
    const result = await buildTanStackStart({
      root,
      outdir: "dist",
      rustCompiler,
      serverFunctionModules: ["src/actions.ts"],
    });
    expect(mutations).toBe(1);
    const client = await Bun.file(result.clientEntry).text();
    expect(client).toContain("public-generation-before");
    expect(client).not.toContain("public-generation-after");
    for await (const asset of new Bun.Glob("**/*").scan({
      cwd: join(root, "dist/public"),
      onlyFiles: true,
    })) {
      expect(await Bun.file(join(root, "dist/public", asset)).text()).not.toMatch(
        /private-generation-(before|after)/,
      );
    }
    const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
    expect(await (await handler.fetch(new Request("http://localhost/"))).text()).toContain(
      "private-generation-before",
    );
    const providerUrl = (file: string) =>
      `http://localhost/_serverFn/${Buffer.from(file).toString("base64url")}`;
    const providerRequest = (file: string) =>
      new Request(providerUrl(file), {
        headers: { "x-tsr-serverFn": "true", origin: "http://localhost" },
      });
    const provider = await handler.fetch(providerRequest(actionFile));
    expect(await provider.text()).toContain("private-generation-before");

    const rebuilt = await buildTanStackStart({
      root,
      outdir: "rebuilt",
      rustCompiler,
      serverFunctionModules: [actionFile],
    });
    expect(await Bun.file(rebuilt.clientEntry).text()).toContain("public-generation-after");
    const { default: rebuiltHandler } = await import(pathToFileURL(rebuilt.serverEntry).href);
    expect(await (await rebuiltHandler.fetch(new Request("http://localhost/"))).text()).toContain(
      "private-generation-after",
    );
    expect(await (await rebuiltHandler.fetch(providerRequest(actionFile))).text()).toContain(
      "private-generation-after",
    );

    await Bun.write(join(root, actionFile), action("before"));
    await Bun.write(join(root, "src/shared.ts"), 'export { generation } from "./ordinary";');
    await Bun.write(join(root, "src/ordinary.ts"), 'export const generation = "ordinary-before";');
    await Bun.write(
      join(root, "node_modules/snapshot-fixture/package.json"),
      '{"name":"snapshot-fixture","type":"module","exports":"./index.js"}',
    );
    await Bun.write(
      join(root, "node_modules/snapshot-fixture/index.js"),
      'export const packageGeneration = "package-before";',
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      'import { createFileRoute } from "@tanstack/react-router"; import { first } from "../actions"; import { generation } from "../shared"; import { packageGeneration } from "snapshot-fixture"; export const Route = createFileRoute("/")({ loader: async () => [await first(), generation, packageGeneration], component: () => <p>{Route.useLoaderData().join("|")}</p> });',
    );
    mutations = 1;
    const originalBuild = Bun.build.bind(Bun);
    let ordinaryMutations = 0;
    let replacements: Record<string, string> = {
      "src/ordinary.ts":
        'import { createServerFn } from "@tanstack/react-start"; export const generation = "ordinary-after"; export const secret = createServerFn().handler(() => "ordinary-private-after");',
      "node_modules/snapshot-fixture/index.js": 'export const packageGeneration = "package-after";',
    };
    const build = spyOn(Bun, "build").mockImplementation(
      new Proxy(originalBuild, {
        apply(target, thisArg, args) {
          const result: ReturnType<typeof Bun.build> = Reflect.apply(target, thisArg, args);
          if (args[0].target !== "browser" || ordinaryMutations) return result;
          return result.then((output) => {
            ordinaryMutations++;
            for (const [file, contents] of Object.entries(replacements))
              writeFileSync(join(root, file), contents);
            return output;
          });
        },
      }),
    );
    try {
      const ordinary = await buildTanStackStart({
        root,
        outdir: "ordinary",
        rustCompiler,
        serverFunctionModules: [actionFile],
      });
      expect(ordinaryMutations).toBe(1);
      const ordinaryClient = await Bun.file(ordinary.clientEntry).text();
      expect(ordinaryClient).toContain("ordinary-before");
      expect(ordinaryClient).not.toContain("ordinary-after");
      expect(ordinaryClient).not.toContain("ordinary-private-after");
      expect(ordinaryClient).toContain("package-before");
      expect(ordinaryClient).not.toContain("package-after");
      const { default: ordinaryHandler } = await import(pathToFileURL(ordinary.serverEntry).href);
      expect(
        await (await ordinaryHandler.fetch(new Request("http://localhost/"))).text(),
      ).toContain("private-generation-before|ordinary-before|package-before");
      const ordinaryRebuilt = await buildTanStackStart({
        root,
        outdir: "ordinary-rebuilt",
        rustCompiler,
        serverFunctionModules: [actionFile],
      });
      expect(await Bun.file(ordinaryRebuilt.clientEntry).text()).toContain("ordinary-after");
      expect(await Bun.file(ordinaryRebuilt.clientEntry).text()).toContain("package-after");
      const { default: ordinaryRebuiltHandler } = await import(
        pathToFileURL(ordinaryRebuilt.serverEntry).href
      );
      expect(
        await (await ordinaryRebuiltHandler.fetch(new Request("http://localhost/"))).text(),
      ).toContain("private-generation-before|ordinary-after|package-after");
      await Bun.write(join(root, "src/ordinary.ts"), '{"generation":"attribute-before"}');
      await Bun.write(
        join(root, "node_modules/snapshot-fixture/index.js"),
        '{"generation":"package-attribute-before"}',
      );
      await Bun.write(
        join(root, "src/routes/index.tsx"),
        'import { createFileRoute } from "@tanstack/react-router"; import data from "../ordinary.ts" with { type: "json" }; import packageData from "snapshot-fixture" with { type: "json" }; export const Route = createFileRoute("/")({ component: () => <p>{data.generation}|{packageData.generation}</p> });',
      );
      replacements = {
        "src/ordinary.ts": '{"generation":"attribute-after"}',
        "node_modules/snapshot-fixture/index.js": '{"generation":"package-attribute-after"}',
      };
      ordinaryMutations = 0;
      const attributed = await buildTanStackStart({ root, outdir: "attributed", rustCompiler });
      expect(ordinaryMutations).toBe(1);
      const attributedClient = await Bun.file(attributed.clientEntry).text();
      expect(attributedClient).toContain("attribute-before");
      expect(attributedClient).toContain("package-attribute-before");
      const { default: attributedHandler } = await import(
        pathToFileURL(attributed.serverEntry).href
      );
      const attributedHtml = await (
        await attributedHandler.fetch(new Request("http://localhost/"))
      ).text();
      expect(attributedHtml).toContain("attribute-before");
      expect(attributedHtml).toContain("package-attribute-before");
      expect(attributedHtml).not.toContain("attribute-after");
      const attributedRebuilt = await buildTanStackStart({
        root,
        outdir: "attributed-rebuilt",
        rustCompiler,
      });
      const rebuiltAttributedClient = await Bun.file(attributedRebuilt.clientEntry).text();
      expect(rebuiltAttributedClient).toContain("attribute-after");
      expect(rebuiltAttributedClient).toContain("package-attribute-after");
      const { default: rebuiltAttributedHandler } = await import(
        pathToFileURL(attributedRebuilt.serverEntry).href
      );
      const rebuiltAttributedHtml = await (
        await rebuiltAttributedHandler.fetch(new Request("http://localhost/"))
      ).text();
      expect(rebuiltAttributedHtml).toContain("attribute-after");
      expect(rebuiltAttributedHtml).toContain("package-attribute-after");
      await Bun.write(join(root, "src/ordinary.ts"), "export const generation = 1;");
      await Bun.write(join(root, "src/raw-snapshot.ts"), "export const generation = 1;");
      await Bun.write(
        join(root, "src/routes/index.tsx"),
        'import { createFileRoute } from "@tanstack/react-router"; import raw from "../raw-snapshot.ts?raw"; import url from "../ordinary.ts?url"; export const Route = createFileRoute("/")({ component: () => <p>{raw}|{url}</p> });',
      );
      replacements = {
        "src/ordinary.ts":
          'import { createServerFn } from "@tanstack/react-start"; export const secret = createServerFn().handler(() => "private-query-snapshot");',
        "src/raw-snapshot.ts":
          'import { createServerFn } from "@tanstack/react-start"; export const secret = createServerFn().handler(() => "private-query-snapshot");',
      };
      ordinaryMutations = 0;
      const querySnapshot = await buildTanStackStart({
        root,
        outdir: "query-snapshot",
        rustCompiler,
      });
      expect(ordinaryMutations).toBe(1);
      const { default: queryHandler } = await import(pathToFileURL(querySnapshot.serverEntry).href);
      const queryHtml = await (await queryHandler.fetch(new Request("http://localhost/"))).text();
      expect(queryHtml).toContain("export const generation = 1;");
      expect(queryHtml).not.toContain("private-query-snapshot");
      for await (const asset of new Bun.Glob("**/*").scan({
        cwd: join(root, "query-snapshot/public"),
        onlyFiles: true,
      })) {
        expect(asset).not.toContain("private-query-snapshot");
        expect(await Bun.file(join(root, "query-snapshot/public", asset)).text()).not.toContain(
          "private-query-snapshot",
        );
      }
      await expect(
        buildTanStackStart({ root, outdir: "query-private", rustCompiler }),
      ).rejects.toThrow(/would expose server code/i);
      await Bun.write(join(root, "src/ordinary.ts"), JSON.stringify({ source: action("private") }));
      await Bun.write(
        join(root, "src/routes/index.tsx"),
        'import { createFileRoute } from "@tanstack/react-router"; import data from "../ordinary.ts" with { type: "json" }; export const Route = createFileRoute("/")({ component: () => <p>{data.generation}</p> });',
      );
      await expect(
        buildTanStackStart({ root, outdir: "json-private", rustCompiler }),
      ).rejects.toThrow(/json import would expose server code/i);
      await Bun.write(join(root, "src/ordinary.ts"), "plain data");
      await Bun.write(
        join(root, "src/routes/index.tsx"),
        'import { createFileRoute } from "@tanstack/react-router"; import data from "../ordinary.ts" with { type: "bytes" }; export const Route = createFileRoute("/")({ component: () => <p>{data.length}</p> });',
      );
      await expect(
        buildTanStackStart({ root, outdir: "bytes-override", rustCompiler }),
      ).rejects.toThrow(/unsupported script loader override "bytes".*ordinary\.ts/i);
      await Bun.write(
        join(root, "src/routes/index.tsx"),
        'import { createFileRoute } from "@tanstack/react-router"; import data from "snapshot-fixture" with { type: "bytes" }; export const Route = createFileRoute("/")({ component: () => <p>{data.length}</p> });',
      );
      await expect(
        buildTanStackStart({ root, outdir: "package-bytes-override", rustCompiler }),
      ).rejects.toThrow(/unsupported script loader override "bytes".*snapshot-fixture/i);
      await Bun.write(join(root, "src/ordinary.ts"), 'export default "plain javascript";');
      await Bun.write(
        join(root, "src/routes/index.tsx"),
        'import { createFileRoute } from "@tanstack/react-router"; import data from "../ordinary.ts" with { type: "js" }; export const Route = createFileRoute("/")({ component: () => <p>{data}</p> });',
      );
      const scriptAttribute = await buildTanStackStart({
        root,
        outdir: "js-override",
        rustCompiler,
      });
      const { default: scriptHandler } = await import(
        pathToFileURL(scriptAttribute.serverEntry).href
      );
      expect(await (await scriptHandler.fetch(new Request("http://localhost/"))).text()).toContain(
        "plain javascript",
      );
      await Bun.write(join(root, "src/data.server.ts"), '"private"');
      await Bun.write(
        join(root, "src/routes/index.tsx"),
        'import { createFileRoute } from "@tanstack/react-router"; import data from "../data.server.ts" with { type: "json" }; export const Route = createFileRoute("/")({ component: () => <p>{data.generation}</p> });',
      );
      await expect(
        buildTanStackStart({ root, outdir: "server-json-override", rustCompiler }),
      ).rejects.toThrow(/server-only file in the browser graph/i);
      await Bun.write(join(root, "src/data.json"), '{"generation":"ordinary-json"}');
      await Bun.write(join(root, "src/sample.css"), ".snapshot-check { color: red; }");
      await Bun.write(
        join(root, "src/routes/index.tsx"),
        'import { createFileRoute } from "@tanstack/react-router"; import data from "../data.json" with { type: "json" }; import "../sample.css"; export const Route = createFileRoute("/")({ component: () => <p>{data.generation}</p> });',
      );
      const ordinaryAssets = await buildTanStackStart({
        root,
        outdir: "ordinary-assets",
        rustCompiler,
      });
      const { default: assetHandler } = await import(
        pathToFileURL(ordinaryAssets.serverEntry).href
      );
      expect(await (await assetHandler.fetch(new Request("http://localhost/"))).text()).toContain(
        "ordinary-json",
      );
      expect(
        [...new Bun.Glob("**/*.css").scanSync({ cwd: join(root, "ordinary-assets/public") })]
          .length,
      ).toBeGreaterThan(0);
      await Bun.write(join(root, "src/note.ts"), "plain text, not TypeScript");
      await Bun.write(
        join(root, "src/routes/index.tsx"),
        'import { createFileRoute } from "@tanstack/react-router"; import note from "../note.ts" with { type: "text" }; export const Route = createFileRoute("/")({ component: () => <p>{note}</p> });',
      );
      const textImport = await buildTanStackStart({ root, outdir: "text-import", rustCompiler });
      const { default: textHandler } = await import(pathToFileURL(textImport.serverEntry).href);
      expect(await (await textHandler.fetch(new Request("http://localhost/"))).text()).toContain(
        "plain text, not TypeScript",
      );
      await Bun.write(join(root, "src/note.ts"), action("text-private"));
      await expect(
        buildTanStackStart({ root, outdir: "text-private", rustCompiler }),
      ).rejects.toThrow(/expose server code/i);
    } finally {
      build.mockRestore();
    }
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      'import { createFileRoute } from "@tanstack/react-router"; import { first } from "../actions"; export const Route = createFileRoute("/")({ loader: () => first(), component: () => <p>{Route.useLoaderData()}</p> });',
    );
    await Bun.write(join(root, actionFile), action("before"));
    mutations = 0;
    mutationStage = "inspect";
    const inspected = await buildTanStackStart({
      root,
      outdir: "inspected",
      rustCompiler,
      serverFunctionModules: [actionFile],
    });
    expect(mutations).toBe(1);
    expect(await Bun.file(inspected.clientEntry).text()).toContain("public-generation-before");
    const { default: inspectedHandler } = await import(pathToFileURL(inspected.serverEntry).href);
    expect(await (await inspectedHandler.fetch(new Request("http://localhost/"))).text()).toContain(
      "private-generation-before",
    );

    await Bun.write(join(root, actionFile), action("before"));
    const alias = join(root, "root-alias");
    await (await import("node:fs/promises")).symlink(root, alias, "junction");
    const { startSourceIdentity } = await import("../../../src/plugins/tanstack-start-compiler.ts");
    await expect(startSourceIdentity(join(root, "src/missing.ts"))).rejects.toThrow();
    const { writeFile } = await import("node:fs/promises");
    const lowerCaseFile = join(root, "src/case-probe.ts");
    const upperCaseFile = join(root, "src/CASE-PROBE.ts");
    await writeFile(lowerCaseFile, action("lower"), { flag: "wx" });
    let caseDistinct = true;
    try {
      await writeFile(upperCaseFile, action("upper"), { flag: "wx" });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      caseDistinct = false;
    }
    if (caseDistinct) {
      expect(await startSourceIdentity(lowerCaseFile)).not.toBe(
        await startSourceIdentity(upperCaseFile),
      );
      await Bun.write(
        join(root, "src/routes/index.tsx"),
        'import { createFileRoute } from "@tanstack/react-router"; import { first as upper } from "../CASE-PROBE"; import { first as lower } from "../case-probe"; export const Route = createFileRoute("/")({ loader: async () => [await upper(), await lower()], component: () => <p>{Route.useLoaderData().join("|")}</p> });',
      );
      const reversed = await buildTanStackStart({
        root,
        outdir: "case-distinct-reversed",
        rustCompiler,
        serverFunctionModules: ["src/case-probe.ts", "src/CASE-PROBE.ts"],
      });
      const reversedClient = await Bun.file(reversed.clientEntry).text();
      expect(reversedClient).toContain("public-generation-upper");
      expect(reversedClient).toContain("public-generation-lower");
      expect(reversedClient).not.toMatch(/private-generation-(lower|upper)/);
      const { default: reversedHandler } = await import(pathToFileURL(reversed.serverEntry).href);
      expect(
        await (await reversedHandler.fetch(new Request("http://localhost/"))).text(),
      ).toContain("private-generation-upper|private-generation-lower");
      await Bun.write(
        join(root, "src/routes/index.tsx"),
        'import { createFileRoute } from "@tanstack/react-router"; import { first as lower } from "../case-probe"; import { first as upper } from "../CASE-PROBE"; export const Route = createFileRoute("/")({ loader: async () => [await lower(), await upper()], component: () => <p>{Route.useLoaderData().join("|")}</p> });',
      );
      const distinct = await buildTanStackStart({
        root,
        outdir: "case-distinct",
        rustCompiler,
        serverFunctionModules: ["src/case-probe.ts", "src/CASE-PROBE.ts"],
      });
      const distinctClient = await Bun.file(distinct.clientEntry).text();
      expect(distinctClient).toContain("public-generation-lower");
      expect(distinctClient).toContain("public-generation-upper");
      expect(distinctClient).not.toMatch(/private-generation-(lower|upper)/);
      const { default: distinctHandler } = await import(pathToFileURL(distinct.serverEntry).href);
      expect(
        await (await distinctHandler.fetch(new Request("http://localhost/"))).text(),
      ).toContain("private-generation-lower|private-generation-upper");
      await Bun.write(
        join(root, "src/routes/index.tsx"),
        'import { createFileRoute } from "@tanstack/react-router"; import { first } from "../actions"; export const Route = createFileRoute("/")({ loader: () => first(), component: () => <p>{Route.useLoaderData()}</p> });',
      );
    }
    const identity = await startSourceIdentity(join(root, actionFile));
    expect(await startSourceIdentity(join(alias, actionFile))).toBe(identity);
    expect(await startSourceIdentity(join(root, "src/routes/index.tsx"))).not.toBe(identity);
    if (process.platform === "win32")
      expect(await startSourceIdentity(join(root, actionFile).toUpperCase())).toBe(identity);
    mutations = 0;
    const aliased = await buildTanStackStart({
      root: alias,
      outdir: "aliased",
      rustCompiler,
      serverFunctionModules: [actionFile],
    });
    expect(mutations).toBe(1);
    expect(await Bun.file(aliased.clientEntry).text()).toContain("public-generation-before");
    const { default: aliasedHandler } = await import(pathToFileURL(aliased.serverEntry).href);
    expect(await (await aliasedHandler.fetch(providerRequest(actionFile))).text()).toContain(
      "private-generation-before",
    );

    await Bun.write(join(root, actionFile), action("before"));
    mutationFile = "src/second.ts";
    await Bun.write(join(root, mutationFile), action("before"));
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      'import { createFileRoute } from "@tanstack/react-router"; import { first } from "../actions"; import { first as second } from "../second"; export const Route = createFileRoute("/")({ loader: async () => [await first(), await second()], component: () => <p>{Route.useLoaderData().join("|")}</p> });',
    );
    mutations = 0;
    const multiple = await buildTanStackStart({
      root,
      outdir: "multiple",
      rustCompiler,
      serverFunctionModules: [actionFile, mutationFile],
    });
    expect(mutations).toBe(1);
    const { default: multipleHandler } = await import(pathToFileURL(multiple.serverEntry).href);
    expect(await (await multipleHandler.fetch(new Request("http://localhost/"))).text()).toContain(
      "private-generation-before|private-generation-before",
    );
    expect(await (await multipleHandler.fetch(providerRequest(mutationFile))).text()).toContain(
      "private-generation-before",
    );
    mutationStage = "client";

    for (const mode of ["automatic", "directory"] as const) {
      actionFile = mode === "directory" ? "src/functions/actions.functions.ts" : "src/actions.ts";
      mutationFile = actionFile;
      await Bun.write(join(root, actionFile), action("before"));
      await Bun.write(
        join(root, "src/routes/index.tsx"),
        `import { createFileRoute } from "@tanstack/react-router"; import { first } from ${JSON.stringify(`../${actionFile.slice(4, -3)}`)}; export const Route = createFileRoute("/")({ loader: () => first(), component: () => <p>{Route.useLoaderData()}</p> });`,
      );
      mutations = 0;
      const discovered = await buildTanStackStart({
        root,
        outdir: mode,
        rustCompiler,
        ...(mode === "directory" && { serverFunctionDirectory: "src/functions" }),
      });
      expect(mutations).toBe(1);
      const discoveredClient = await Bun.file(discovered.clientEntry).text();
      expect(discoveredClient).toContain("public-generation-before");
      expect(discoveredClient).not.toContain("public-generation-after");
      expect(discoveredClient).not.toMatch(/private-generation-(before|after)/);
      const { default: discoveredHandler } = await import(
        pathToFileURL(discovered.serverEntry).href
      );
      expect(
        await (await discoveredHandler.fetch(new Request("http://localhost/"))).text(),
      ).toContain("private-generation-before");
      expect(await (await discoveredHandler.fetch(providerRequest(actionFile))).text()).toContain(
        "private-generation-before",
      );
    }

    actionFile = "src/actions.ts";
    mutationFile = actionFile;
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      'import { createFileRoute } from "@tanstack/react-router"; import { first } from "../actions"; export const Route = createFileRoute("/")({ loader: () => first(), component: () => <p>{Route.useLoaderData()}</p> });',
    );
    for (operation of ["delete", "rename"] as const) {
      await Bun.write(join(root, actionFile), action("before"));
      mutations = 0;
      const outcome = await buildTanStackStart({
        root,
        outdir: operation,
        rustCompiler,
        serverFunctionModules: [actionFile],
      }).then(
        (result) => ({ result }),
        (error: unknown) => ({ error }),
      );
      expect(mutations).toBe(1);
      if ("result" in outcome) {
        const removed = outcome.result;
        expect(await Bun.file(removed.clientEntry).text()).toContain("public-generation-before");
        const { default: removedHandler } = await import(pathToFileURL(removed.serverEntry).href);
        expect(
          await (await removedHandler.fetch(new Request("http://localhost/"))).text(),
        ).toContain("private-generation-before");
        expect(await (await removedHandler.fetch(providerRequest(actionFile))).text()).toContain(
          "private-generation-before",
        );
      } else {
        expect(String(outcome.error)).toMatch(
          /could not resolve|cannot find|ENOENT|outside the app/i,
        );
      }
    }
  } finally {
    spawn.mockRestore();
    await rm(root, { recursive: true, force: true });
  }
}, 30_000);

test("pins target-specific transitive selector inputs across real compiler builds", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-real-selector-snapshot-"));
  const originalBuild = Bun.build.bind(Bun);
  let mutations = 0;
  const build = spyOn(Bun, "build").mockImplementation(
    new Proxy(originalBuild, {
      apply(target, thisArg, args) {
        const result: ReturnType<typeof Bun.build> = Reflect.apply(target, thisArg, args);
        if (args[0].target !== "browser" || mutations) return result;
        return result.then((output) => {
          mutations++;
          writeFileSync(join(root, "src/server-value.ts"), 'export const choose = "server-after";');
          writeFileSync(
            join(root, "src/browser-value.ts"),
            'export const choose = "browser-after";',
          );
          return output;
        });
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
          'import { createFileRoute } from "@tanstack/react-router"; import { first } from "../actions"; export const Route = createFileRoute("/")({ loader: () => first(), component: () => <p>{Route.useLoaderData()}</p> });',
        "src/actions.ts":
          'import { createMiddleware, createServerFn } from "@tanstack/react-start"; import { choose } from "./selector"; const client = createMiddleware({ type: "function" }).client(({ next }) => next({ sendContext: { choice: choose } })); export const first = createServerFn().middleware([client]).handler(({ context }) => "private-result:" + choose + ":" + context.choice);',
        "src/selector.ts": 'export { choose } from "./server-value";',
        "src/selector.client.ts": 'export { choose } from "./browser-value";',
        "src/server-value.ts": 'export const choose = "private-server-before";',
        "src/browser-value.ts": 'export const choose = "browser-before";',
      }).map(([file, contents]) => Bun.write(join(root, file), contents)),
    );
    const result = await buildTanStackStart({
      root,
      outdir: "dist",
      rustCompiler,
      serverFunctionModules: ["src/actions.ts"],
    });
    expect(mutations).toBe(1);
    let client = "";
    for await (const asset of new Bun.Glob("**/*").scan({
      cwd: join(root, "dist/public"),
      onlyFiles: true,
    }))
      client += await Bun.file(join(root, "dist/public", asset)).text();
    expect(client).toContain("browser-before");
    expect(client).not.toMatch(/browser-after|server-after|private-server-before|private-result/);
    const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
    const response = await handler.fetch(new Request("http://localhost/"));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain(
      "private-result:private-server-before:private-server-before",
    );
    const provider = await handler.fetch(
      new Request(
        `http://localhost/_serverFn/${Buffer.from("src/actions.ts").toString("base64url")}`,
        {
          headers: { "x-tsr-serverFn": "true", origin: "http://localhost" },
        },
      ),
    );
    expect(provider.status).toBe(200);
    expect(await provider.text()).toContain("private-result:private-server-before");
  } finally {
    build.mockRestore();
    await rm(root, { recursive: true, force: true });
  }
}, 30_000);

test.each(["change", "delete", "rename"])(
  "selector host bundles pinned browser and server snapshots after files %s",
  async (operation) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-selector-snapshot-"));
    const source =
      'import { createServerFn, createMiddleware } from "@tanstack/react-start"; import { choose } from "./selector"; const client = createMiddleware({ type: "function" }).client(({ next }) => next({ sendContext: { marker: "browser:" + choose } })); const group = createMiddleware({ type: "function" }).middleware(choose ? [client] : []); export const first = createServerFn().middleware([group]).handler(() => "server:" + choose); export const second = createServerFn().middleware([group]).handler(() => "server:" + choose);';
    const originalBuild = Bun.build.bind(Bun);
    let mutations = 0;
    const build = spyOn(Bun, "build").mockImplementation(
      new Proxy(originalBuild, {
        apply(target, thisArg, args) {
          const result: ReturnType<typeof Bun.build> = Reflect.apply(target, thisArg, args);
          if (args[0].target !== "browser" || mutations) return result;
          return result.then((output) => {
            mutations++;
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
            return output;
          });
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
      expect(mutations).toBe(1);
      expect([...provisional].some((file) => file.endsWith("selector.ts"))).toBe(true);
      expect([...provisional].some((file) => file.endsWith("selector.client.ts"))).toBe(true);
      const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
      expect(await (await handler.fetch(new Request("http://localhost/"))).text()).toContain(
        "server:false|server:false",
      );
      for (const binding of ["first", "second"]) {
        const id = Buffer.from(`src/actions.ts\0${binding}`).toString("base64url");
        const response = await handler.fetch(
          new Request(`http://localhost/_serverFn/${id}`, {
            headers: { "x-tsr-serverFn": "true", origin: "http://localhost" },
          }),
        );
        expect(response.status).toBe(200);
        expect(await response.text()).toContain("server:false");
      }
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
      expect(mutations).toBe(1);
    } finally {
      build.mockRestore();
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
  "selector host keeps %s out of the browser",
  async (_kind, browserSource, serverSource, _diagnostic) => {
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
      await buildPrivately(root, ["node:module", "globalThis.path", "return import("]);
      expect(proofs).toBe(0);
      expect(lowerings).toBe(0);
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
    await buildPrivately(root, ["private-first", "private-second", "server-private-selector"]);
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
    await buildPrivately(root, [
      "private-first",
      "private-second",
      "private-middleware",
      "server-private-selector",
    ]);
    expect(writes).toEqual([]);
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

test.each(["dynamic", "static", "logical", "cyclic"] as const)(
  "executes imported actions with a shared getter and %s server leaf privately",
  async (kind) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-real-dynamic-leaf-"));
    const name = "__forgeRealDynamicEvents";
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    const events: string[] = [];
    const reads = kind === "logical" ? ["disabled", "null", "predicate"] : ["predicate"];
    const serverEvents = kind === "cyclic" ? [...reads, "leaf", ...reads] : [...reads, ...reads];
    const suffix = kind === "cyclic" ? ":false" : "";
    const leafImport = kind === "dynamic" ? "" : 'import { secret } from "./leaf.server";';
    const invokeLeaf = kind === "dynamic" ? '(await import("./leaf.server")).secret' : "secret";
    const predicate =
      kind === "logical"
        ? "predicate.disabled && predicate.skipped || (predicate.nullValue ?? predicate.enabled)"
        : "predicate.enabled";
    try {
      Object.defineProperty(globalThis, name, { configurable: true, value: events });
      await Promise.all(
        Object.entries({
          "package.json": '{"type":"module"}',
          "src/router.ts":
            'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
          "src/routes/__root.tsx":
            'import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <html><head><script dangerouslySetInnerHTML={{ __html: "globalThis.__forgeRealDynamicEvents = []" }}/></head><body><Outlet/><Scripts/></body></html> });',
          "src/routes/index.tsx":
            'import { useEffect, useState } from "react"; import { createFileRoute } from "@tanstack/react-router"; import { first, second } from "../actions"; export const Route = createFileRoute("/")({ loader: async () => [await first(), await second()], component: Page }); function Page() { const data = Route.useLoaderData(); const [result, setResult] = useState("waiting"); useEffect(() => { document.body.dataset.ready = "true"; }, []); return <><p>{data.join("|")}</p><button id="run" onClick={async () => setResult(await first())}>Run</button><output>{result}</output></>; }',
          "src/actions.ts": `import { createServerFn, createMiddleware } from "@tanstack/react-start"; ${leafImport} const predicate = { get enabled() { globalThis.__forgeRealDynamicEvents.push("predicate"); return true; }, get disabled() { globalThis.__forgeRealDynamicEvents.push("disabled"); return false; }, get nullValue() { globalThis.__forgeRealDynamicEvents.push("null"); return null; }, get skipped() { globalThis.__forgeRealDynamicEvents.push("skipped"); return true; } }; const client = createMiddleware({ type: "function" }).client(({ next }) => next({ sendContext: { prefix: "client:" } })); const server = createMiddleware({ type: "function" }).server(({ next }) => next()); const group = createMiddleware({ type: "function" }).middleware(${predicate} ? [client, server] : [server]); export const first = createServerFn().middleware([group]).handler(async ({ context }) => ${invokeLeaf}(context.prefix + "first", first)); export const second = createServerFn().middleware([group]).handler(async ({ context }) => ${invokeLeaf}(context.prefix + "second", first));`,
          "src/leaf.server.ts":
            kind === "cyclic"
              ? 'import { first } from "./actions"; globalThis.__forgeRealDynamicEvents.push("leaf"); export const secret = (value, action) => "private-dynamic-leaf:" + value + ":" + (action === first);'
              : 'export const secret = (value) => "private-dynamic-leaf:" + value;',
        }).map(([file, contents]) => Bun.write(join(root, file), contents)),
      );
      const result = await buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler,
        serverFunctionModules: ["src/actions.ts"],
      });
      expect(events).toEqual([]);
      for await (const asset of new Bun.Glob("**/*").scan({
        cwd: join(root, "dist/public"),
        onlyFiles: true,
      }))
        expect(await Bun.file(join(root, "dist/public", asset)).text()).not.toContain(
          "private-dynamic-leaf",
        );
      const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
      const response = await handler.fetch(new Request("http://localhost/"));
      expect(response.status).toBe(200);
      expect(await response.text()).toContain(
        `private-dynamic-leaf:client:first${suffix}|private-dynamic-leaf:client:second${suffix}`,
      );
      expect(events).toEqual(serverEvents);
      const id = Buffer.from("src/actions.ts\0first").toString("base64url");
      const provider = await handler.fetch(
        new Request(`http://localhost/_serverFn/${id}`, {
          headers: { "x-tsr-serverFn": "true", origin: "http://localhost" },
        }),
      );
      expect(provider.status).toBe(200);
      expect(await provider.text()).toContain(`private-dynamic-leaf:undefinedfirst${suffix}`);
      expect(events).toEqual(serverEvents);
      const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: handler.fetch });
      try {
        await using browser = new Bun.WebView({
          backend:
            process.platform === "linux"
              ? {
                  type: "chrome",
                  path: "/usr/bin/chromium",
                  argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
                  url: false,
                }
              : { type: "chrome", url: false },
        });
        await browser.navigate(server.url.href);
        await browser.evaluate(
          `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.body.dataset.ready === "true") return resolve(true); if (performance.now() > deadline) return reject(new Error("Browser did not hydrate")); requestAnimationFrame(check); } check(); })`,
        );
        expect(await browser.evaluate("globalThis.__forgeRealDynamicEvents")).toEqual(reads);
        await browser.click("#run");
        await browser.evaluate(
          `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.querySelector("output").textContent !== "waiting") return resolve(true); if (performance.now() > deadline) return reject(new Error("Action did not finish")); requestAnimationFrame(check); } check(); })`,
        );
        expect(await browser.evaluate("document.querySelector('output').textContent")).toBe(
          `private-dynamic-leaf:client:first${suffix}`,
        );
        expect(await browser.evaluate("globalThis.__forgeRealDynamicEvents")).toEqual(reads);
        expect(events).toEqual(serverEvents);
      } finally {
        await server.stop(true);
      }
    } finally {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
      await rm(root, { recursive: true, force: true });
    }
  },
  30_000,
);

test.each([
  ["getter", true, true, false, false],
  ["getter", false, false, false, false],
  ["getter", true, true, true, false],
  ["getter", false, false, true, false],
  ["getter", true, false, false, false],
  ["getter", false, true, true, false],
  ["logical", true, true, false, false],
  ["logical", true, true, false, true],
  ["logical", false, false, false, false],
  ["logical", true, true, true, false],
  ["logical", true, true, true, true],
  ["logical", false, false, true, false],
  ["logical", true, false, true, false],
  ["logical", false, true, true, true],
])(
  "compares inline %s middleware SSR with upstream for %s, provider %s, multiple %s, slot %s",
  async (kind, choice, providerChoice, multiple, slot) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-inline-upstream-"));
    const names = [
      "__forgeInlineEvents",
      "__forgeInlineChoice",
      "__forgeInlineIds",
      "__forgeInlineAuthorized",
      "__forgeInlineFalse",
      "__forgeInlineNull",
      "__forgeInlineSkipped",
      "__forgeInlineSlot",
    ] as const;
    const descriptors = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
    const events: string[] = [];
    const sentinel = join(root, "application-executed");
    let selectorReads = 0;
    const browserSetup = `globalThis.__forgeInlineErrors = []; addEventListener("error", (event) => globalThis.__forgeInlineErrors.push(event.message)); addEventListener("unhandledrejection", (event) => globalThis.__forgeInlineErrors.push(String(event.reason))); globalThis.__forgeInlineEvents = []; for (const [name, value, event] of ${JSON.stringify(
      [
        [names[1], choice, "selector"],
        [names[4], false, "false"],
        [names[5], null, "null"],
        [names[6], true, "skipped"],
        [names[7], slot, "slot"],
      ],
    )}) Object.defineProperty(globalThis, name, { configurable: true, get() { globalThis.__forgeInlineEvents.push(event); return value; } });`;
    try {
      Object.defineProperty(globalThis, names[0], { configurable: true, value: events });
      Object.defineProperty(globalThis, names[1], {
        configurable: true,
        get() {
          events.push("selector");
          return selectorReads++ % 2 === 0 ? choice : providerChoice;
        },
      });
      Object.defineProperty(globalThis, names[3], {
        configurable: true,
        writable: true,
        value: true,
      });
      for (const [name, value, event] of [
        [names[4], false, "false"],
        [names[5], null, "null"],
        [names[6], true, "skipped"],
        [names[7], slot, "slot"],
      ] as const) {
        Object.defineProperty(globalThis, name, {
          configurable: true,
          get() {
            events.push(event);
            return value;
          },
        });
      }
      const source = `import { createServerFn, createMiddleware } from "@tanstack/react-start"; import { secret } from "./leaf.server";
      const client = createMiddleware({ type: "function" }).client((args) => { globalThis.__forgeInlineEvents.push("client:" + args.middleware.includes(client)); return args.next(); });
      const alternate = createMiddleware({ type: "function" }).client((args) => { globalThis.__forgeInlineEvents.push("alternate:" + args.middleware.includes(alternate)); return args.next(); });
      const server = createMiddleware({ type: "function" }).server(({ next }) => { globalThis.__forgeInlineEvents.push("server"); if (!globalThis.__forgeInlineAuthorized) throw new Error("forbidden"); return next(); });
      ${kind === "logical" ? "const flag = globalThis.__forgeInlineFalse; const selected = (flag && globalThis.__forgeInlineSkipped) || (globalThis.__forgeInlineNull ?? globalThis.__forgeInlineChoice);" : "const selected = globalThis.__forgeInlineChoice && true;"}
      export const first = createServerFn().middleware(selected ? [${kind === "logical" ? "globalThis.__forgeInlineSlot ? client : alternate" : "client"}, server] : [server]).handler(() => { globalThis.__forgeInlineEvents.push("first"); return secret("first"); });
      ${multiple ? 'export const second = createServerFn().middleware(selected ? [client, server] : [server]).handler(() => { globalThis.__forgeInlineEvents.push("second"); return secret("second"); });' : ""}
      server.options.server = ((original) => (args) => { globalThis.__forgeInlineEvents.push("server:identity"); return original(args); })(server.options.server);
      globalThis.__forgeInlineEvents.push("configured");`;
      await Promise.all(
        Object.entries({
          "package.json": '{"type":"module"}',
          "src/router.ts":
            'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
          "src/routes/__root.tsx": `import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <html><head><script dangerouslySetInnerHTML={{ __html: ${JSON.stringify(browserSetup)} }}/></head><body><Outlet/><Scripts/></body></html> });`,
          "src/routes/index.tsx": `import { useEffect, useState } from "react"; import { createFileRoute } from "@tanstack/react-router"; import { first${multiple ? ", second" : ""} } from "../actions"; export const Route = createFileRoute("/")({ loader: async () => [await first()${multiple ? ", await second()" : ""}], component: Page }); function Page() { const values = Route.useLoaderData(); const [result, setResult] = useState("waiting"); useEffect(() => { document.body.dataset.ready = "true"; }, []); async function run(action, name) { try { setResult(await action()); } catch { setResult("denied:" + name); } } return <><p>{values.join("|")}</p><button id="first" onClick={() => run(first, "first")}>First</button>${multiple ? '<button id="second" onClick={() => run(second, "second")}>Second</button>' : ""}<output>{result}</output></>; }`,
          "src/leaf.server.ts": `import { writeFileSync } from "node:fs"; writeFileSync(${JSON.stringify(sentinel)}, "executed"); export function secret(value) { const marker = "private-inline-leaf-marker"; if (value === marker) throw new Error("unexpected"); return "private-inline-" + value; }`,
          "src/actions.ts": source,
        }).map(([file, contents]) => Bun.write(join(root, file), contents)),
      );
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
      const caller = await compiler.compile({ code: source, id });
      const provider = await compiler.compile({ code: source, id: `${id}?tss-serverfn-split` });
      const clientCompiler = new StartCompiler({
        env: "client",
        envName: "client",
        root: root.replaceAll("\\", "/"),
        lookupConfigurations: getLookupConfigurationsForEnv("client", "react"),
        lookupKinds: getLookupKindsForEnv("client"),
        loadModule: async () => {},
        resolveId: async () => null,
        framework: "react",
        providerEnvName: "server",
        mode: "build",
        getKnownServerFns: () => ({}),
      });
      const client = await clientCompiler.compile({ code: source, id });
      expect(caller).not.toBeNull();
      expect(provider).not.toBeNull();
      expect(client).not.toBeNull();
      expect(client.code).not.toMatch(/private-inline-(first|second|leaf)/);
      const callerFile = join(root, "src/upstream-caller.mjs");
      const resolverFile = join(root, "src/upstream-resolver.mjs");
      await Bun.write(callerFile, caller.code);
      await Bun.write(join(root, "src/upstream-provider.mjs"), provider.code);
      await Bun.write(join(root, "src/upstream-client.mjs"), client.code);
      await Bun.write(
        join(root, "src/upstream-browser.mjs"),
        `import { first${multiple ? ", second" : ""} } from "./upstream-client.mjs"; for (const [name, action] of [["first", first]${multiple ? ', ["second", second]' : ""}]) document.getElementById(name).onclick = async () => { try { document.querySelector("output").textContent = await action(); } catch { document.querySelector("output").textContent = "denied:" + name; } }; document.body.dataset.ready = "true";`,
      );
      await Bun.write(
        resolverFile,
        'export async function getServerFnById(id) { const provider = await import("./upstream-provider.mjs"); if (id === globalThis.__forgeInlineIds[0]) return provider.first_createServerFn_handler; if (id === globalThis.__forgeInlineIds[1]) return provider.second_createServerFn_handler; throw new Error("unknown server function"); }',
      );
      const upstreamBuild = await Bun.build({
        entrypoints: [callerFile],
        outdir: join(root, "upstream"),
        target: "bun",
        splitting: true,
        plugins: [
          {
            name: "inline-resolver",
            setup(builder) {
              builder.onResolve({ filter: /^#tanstack-start-server-fn-resolver$/ }, () => ({
                path: resolverFile,
              }));
            },
          },
        ],
      });
      expect(upstreamBuild.success).toBe(true);
      const browserBuild = await Bun.build({
        entrypoints: [join(root, "src/upstream-browser.mjs")],
        outdir: join(root, "upstream-browser"),
        target: "browser",
        define: {
          "process.env.NODE_ENV": '"production"',
          "process.env.TSS_SERVER_FN_BASE": '"/_serverFn/"',
        },
        plugins: [
          {
            name: "browser-server-context",
            setup(builder) {
              builder.onResolve(
                { filter: /(?:getStartContextServerOnly|getStartOptions)\.js$/ },
                ({ path }) => ({ path, namespace: "inline-browser" }),
              );
              builder.onLoad({ filter: /.*/, namespace: "inline-browser" }, ({ path }) => ({
                contents: path.includes("getStartOptions")
                  ? "export const getStartOptions = () => window.__TSS_START_OPTIONS__;"
                  : 'export function getStartContextServerOnly() { throw new Error("TanStack Start context is server-only"); }',
                loader: "js",
              }));
            },
          },
        ],
      });
      expect(browserBuild.success).toBe(true);
      const upstreamBrowser = await Bun.file(
        join(root, "upstream-browser/upstream-browser.js"),
      ).text();
      expect(upstreamBrowser).not.toContain("AsyncLocalStorage");
      expect(upstreamBrowser).not.toMatch(/private-inline-(first|second|leaf)/);
      const result = await buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler,
        serverFunctionModules: ["src/actions.ts"],
      });
      expect(events).toEqual([]);
      expect(await Bun.file(sentinel).exists()).toBe(false);
      expect(await Bun.file(result.serverEntry).text()).toContain("private-inline-leaf-marker");
      const upstream = await import(pathToFileURL(join(root, "upstream/upstream-caller.js")).href);
      if (multiple) {
        expect(upstream.first).not.toBe(upstream.second);
        expect(upstream.first.serverFnMeta.id).not.toBe(upstream.second.serverFnMeta.id);
      } else {
        expect(upstream.second).toBeUndefined();
      }
      Object.defineProperty(globalThis, names[2], {
        configurable: true,
        value: [
          upstream.first.serverFnMeta.id,
          ...(multiple ? [upstream.second.serverFnMeta.id] : []),
        ],
      });
      const storage = Reflect.get(globalThis, Symbol.for("tanstack-start:start-storage-context"));
      const context = {
        startOptions: {},
        contextAfterGlobalMiddlewares: {},
        request: new Request("http://localhost/"),
      };
      const upstreamResults = await storage.run(context, async () => [
        await upstream.first(),
        ...(multiple ? [await upstream.second()] : []),
      ]);
      const upstreamEvents = events.splice(0);
      expect(upstreamResults).toEqual([
        "private-inline-first",
        ...(multiple ? ["private-inline-second"] : []),
      ]);
      expect(await Bun.file(sentinel).text()).toBe("executed");
      const initialize = (selected: boolean) =>
        kind === "logical"
          ? ["false", "null", "selector", ...(selected ? ["slot"] : []), "configured"]
          : ["selector", "configured"];
      const initialization = initialize(choice);
      const firstClient = choice
        ? [kind === "logical" && !slot ? "alternate:true" : "client:true"]
        : [];
      const secondClient = choice ? ["client:true"] : [];
      expect(upstreamEvents).toEqual([
        ...initialization,
        ...firstClient,
        ...initialize(providerChoice),
        "server:identity",
        "server",
        "first",
        ...(multiple ? [...secondClient, "server:identity", "server", "second"] : []),
      ]);
      Reflect.set(globalThis, names[3], false);
      await storage.run(context, async () => {
        await expect(upstream.first()).rejects.toThrow("forbidden");
        if (multiple) await expect(upstream.second()).rejects.toThrow("forbidden");
      });
      const upstreamDeniedEvents = events.splice(0);
      expect(upstreamDeniedEvents).toEqual([
        ...firstClient,
        "server:identity",
        "server",
        ...(multiple ? [...secondClient, "server:identity", "server"] : []),
      ]);
      Reflect.set(globalThis, names[3], true);
      selectorReads = 0;
      expect(events).toEqual([]);
      const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
      const response = await handler.fetch(new Request("http://localhost/"));
      expect(response.status).toBe(200);
      expect(await response.text()).toContain(upstreamResults.join("|"));
      expect(events).toEqual(upstreamEvents);
      const scripts: string[] = [];
      for await (const asset of new Bun.Glob("**/*").scan({
        cwd: join(root, "dist/public"),
        onlyFiles: true,
      })) {
        expect(await Bun.file(join(root, "dist/public", asset)).text()).not.toMatch(
          /private-inline-(first|second|leaf)/,
        );
        expect(asset).not.toMatch(/\.map$/i);
        if (asset.endsWith(".js")) scripts.push(asset);
      }
      expect(scripts.length).toBeGreaterThan(0);
      const requests: { path: string; status: number }[] = [];
      const upstreamIds: string[] = Reflect.get(globalThis, names[2]);
      const server = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        async fetch(request) {
          const url = new URL(request.url);
          if (url.pathname === "/upstream")
            return new Response(
              `<html><head><script>${browserSetup}</script></head><body><button id="first">First</button>${multiple ? '<button id="second">Second</button>' : ""}<output>waiting</output><script type="module" src="/upstream-browser.js"></script></body></html>`,
              { headers: { "content-type": "text/html" } },
            );
          if (url.pathname === "/upstream-browser.js")
            return new Response(upstreamBrowser, {
              headers: { "content-type": "text/javascript" },
            });
          const index = upstreamIds.findIndex((upstreamId) =>
            url.pathname.endsWith(`/${upstreamId}`),
          );
          if (index >= 0)
            url.pathname = `/_serverFn/${Buffer.from(multiple ? `src/actions.ts\0${index === 0 ? "first" : "second"}` : "src/actions.ts").toString("base64url")}`;
          const response = await handler.fetch(index >= 0 ? new Request(url, request) : request);
          if (url.pathname.includes("_serverFn"))
            requests.push({ path: url.pathname, status: response.status });
          return response;
        },
      });
      try {
        for (const asset of scripts)
          await expectPrivateClientAsset(
            new URL(`/${asset.replaceAll("\\", "/")}`, server.url),
            await Bun.file(join(root, "dist/public", asset)).text(),
            /private-inline-(first|second|leaf)/,
          );
        await using browser = new Bun.WebView({
          backend:
            process.platform === "linux"
              ? {
                  type: "chrome",
                  path: "/usr/bin/chromium",
                  argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
                  url: false,
                }
              : { type: "chrome", url: false },
        });
        const browserRuns: unknown[] = [];
        for (const path of ["/upstream", "/"]) {
          Reflect.set(globalThis, names[3], true);
          await browser.navigate(new URL(path, server.url).href);
          await browser.evaluate(
            `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.body.dataset.ready === "true") return resolve(true); if (performance.now() > deadline) return reject(new Error("Browser did not initialize: " + JSON.stringify(globalThis.__forgeInlineErrors))); requestAnimationFrame(check); } check(); })`,
          );
          const browserServerEvents = events.length;
          for (const action of multiple ? ["first", "second"] : ["first"]) {
            await browser.click(`#${action}`);
            await browser.evaluate(
              `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.querySelector("output").textContent === "private-inline-${action}") return resolve(true); if (performance.now() > deadline) return reject(new Error("Action did not finish")); requestAnimationFrame(check); } check(); })`,
            );
          }
          expect(events.slice(browserServerEvents)).toEqual(
            multiple
              ? ["server:identity", "server", "first", "server:identity", "server", "second"]
              : ["server:identity", "server", "first"],
          );
          const deniedStart = events.length;
          Reflect.set(globalThis, names[3], false);
          for (const action of multiple ? ["first", "second"] : ["first"]) {
            await browser.click(`#${action}`);
            await browser.evaluate(
              `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.querySelector("output").textContent === "denied:${action}") return resolve(true); if (performance.now() > deadline) return reject(new Error("Unauthorized action was not denied")); requestAnimationFrame(check); } check(); })`,
            );
          }
          expect(events.slice(deniedStart)).toEqual(
            multiple
              ? ["server:identity", "server", "server:identity", "server"]
              : ["server:identity", "server"],
          );
          browserRuns.push(await browser.evaluate("globalThis.__forgeInlineEvents"));
        }
        expect(browserRuns[0]).toEqual([
          ...initialization,
          ...firstClient,
          ...(multiple ? secondClient : []),
          ...firstClient,
          ...(multiple ? secondClient : []),
        ]);
        expect(browserRuns[1]).toEqual(browserRuns[0]);
        expect(requests).toHaveLength((multiple ? 2 : 1) * 4);
        expect(requests.every(({ status }) => status === 200)).toBe(true);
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

test.each([
  "literal self-import",
  "computed local import",
  "missing computed local import",
  "static node:path import",
  "computed require",
  "missing computed require",
  "computed global call",
  "literal require",
  "destructured global require",
  "eval",
  "Function constructor",
  "function constructor property",
  "concatenated createRequire",
  "computed createRequire",
  "destructured computed createRequire",
  "computed import identity",
  "nested import",
  "destructured createRequire relative resolution",
  "literal computed createRequire relative resolution",
  "global module createRequire relative resolution",
])(
  "preserves shared provider behavior through a %s",
  async (kind) => {
    const globalExpressions: Record<string, string> = {
      "destructured global require":
        '(() => { const { require: loader } = globalThis; return loader("./actions"); })()',
      eval: "globalThis.eval(\"require(\\'./actions\\')\")",
      "Function constructor": "new Function(\"return require(\\'./actions\\')\")()",
      "function constructor property":
        "(() => {}).constructor(\"return require(\\'./actions\\')\")()",
    };
    const createRequireExpressions: Record<string, string> = {
      "concatenated createRequire":
        'process.getBuiltinModule("module")["create" + "Require"](import.meta.url)("node:path")',
      "computed createRequire":
        'process.getBuiltinModule("module")[globalThis.__forgeDynamicName](import.meta.url)("node:path")',
      "destructured computed createRequire":
        '(() => { const { [globalThis.__forgeDynamicName]: load } = process.getBuiltinModule("module"); return load(import.meta.url)("node:path"); })()',
      "destructured createRequire relative resolution":
        '(() => { const { createRequire: load } = process.getBuiltinModule("module"); return load(import.meta.url)("./actions.ts").first === first; })()',
      "literal computed createRequire relative resolution":
        '(() => { const { ["createRequire"]: load } = process.getBuiltinModule("module"); return load(import.meta.url)("./actions.ts"); })()',
      "global module createRequire relative resolution":
        'globalThis.module.createRequire("/tmp/actions")("./actions")',
    };
    const root = await mkdtemp(join(import.meta.dir, ".native-shared-self-import-"));
    const name = "__forgeSelfImportEvents";
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    const probeName = "__forgeSelfImportBuildProbe";
    const probeDescriptor = Object.getOwnPropertyDescriptor(globalThis, probeName);
    const globalRequire = kind in globalExpressions;
    const createRequireCase = kind in createRequireExpressions;
    const relativeCreateRequire = kind.endsWith("createRequire relative resolution");
    const extended =
      [
        "computed require",
        "missing computed require",
        "computed global call",
        "literal require",
        "computed import identity",
        "nested import",
      ].includes(kind) ||
      globalRequire ||
      createRequireCase;
    const requireCase = kind === "computed require" || kind === "missing computed require";
    const pathName =
      requireCase || kind === "computed import identity"
        ? "__forgeDynamicPath"
        : "__forgeSelfImportPath";
    const pathDescriptor = Object.getOwnPropertyDescriptor(globalThis, pathName);
    const idsName = "__forgeSelfImportIds";
    const idsDescriptor = Object.getOwnPropertyDescriptor(globalThis, idsName);
    const dynamicNameDescriptor = Object.getOwnPropertyDescriptor(globalThis, "__forgeDynamicName");
    const loaderDescriptor = Object.getOwnPropertyDescriptor(globalThis, "__forgeSelfImportLoader");
    const requireDescriptor = Object.getOwnPropertyDescriptor(globalThis, "require");
    const moduleDescriptor = Object.getOwnPropertyDescriptor(globalThis, "module");
    const computed =
      kind === "computed local import" || kind === "missing computed local import" || extended;
    const missing = kind === "missing computed local import" || kind === "missing computed require";
    const staticImport = kind === "static node:path import";
    const target = join(root, missing ? "src/missing-probe.mjs" : "src/dynamic-probe.mjs");
    const forgeTarget = requireCase && !missing ? join(root, "src/forge-probe.mjs") : target;
    const events: string[] = [];
    const reads: string[] = [];
    const handlerBodies: Record<string, string> = {
      "computed require":
        'return "identity:" + (require(globalThis.__forgeDynamicPath).first === first);',
      "missing computed require":
        'return "identity:" + (require(globalThis.__forgeDynamicPath).first === first);',
      "literal require": 'return "identity:" + (require("./actions").first === first);',
      "computed import identity":
        'return "identity:" + ((await import(globalThis.__forgeDynamicPath)).first === first);',
      "nested import":
        'const value = ({ nested: () => import("./actions") }); return "identity:" + ((await value.nested()).first === first);',
      "computed global call": 'return globalThis[globalThis.__forgeDynamicName]("./actions");',
      ...Object.fromEntries(
        Object.entries(globalExpressions).map(([key, value]) => [key, `return ${value};`]),
      ),
      ...Object.fromEntries(
        Object.entries(createRequireExpressions).map(([key, value]) => [
          key,
          `const loaded = ${value}; ${relativeCreateRequire ? 'return "loaded:" + typeof loaded;' : 'return loaded.join("private-create-require-marker", "value").replaceAll("\\\\", "/");'}`,
        ]),
      ),
    };
    const handlerBody =
      handlerBodies[kind] ??
      "const loaded = await import(globalThis.__forgeSelfImportPath); return loaded.value;";
    try {
      Object.defineProperty(globalThis, name, { configurable: true, value: events });
      const loader = (path: string) => {
        events.push("loaded:" + path);
        return "dynamic:probe";
      };
      if (kind === "computed global call") {
        Object.defineProperty(globalThis, "__forgeDynamicName", {
          configurable: true,
          value: "__forgeSelfImportLoader",
        });
        Object.defineProperty(globalThis, "__forgeSelfImportLoader", {
          configurable: true,
          value: loader,
        });
      }
      if (createRequireCase)
        Object.defineProperty(globalThis, "__forgeDynamicName", {
          configurable: true,
          value: "createRequire",
        });
      if (kind === "global module createRequire relative resolution")
        Object.defineProperty(globalThis, "module", {
          configurable: true,
          value: { createRequire },
        });
      if (globalRequire)
        Object.defineProperty(globalThis, "require", { configurable: true, value: loader });
      Object.defineProperty(globalThis, probeName, {
        configurable: true,
        get() {
          reads.push(probeName);
        },
      });
      await Promise.all(
        Object.entries({
          "package.json": '{"type":"module"}',
          "src/router.ts":
            'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
          "src/routes/__root.tsx":
            'import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router"; globalThis.__forgeSelfImportBuildProbe; export const Route = createRootRoute({ component: () => <html><head><script dangerouslySetInnerHTML={{ __html: "globalThis.__forgeSelfImportEvents = [];" }}/></head><body><Outlet/><Scripts/></body></html> });',
          "src/routes/index.tsx": `import { useEffect, useState } from "react"; import { createFileRoute } from "@tanstack/react-router"; import { first${extended ? ", second" : ""} } from "../actions"; export const Route = createFileRoute("/")({ loader: async () => ${extended ? "[await first(), await second()].join('|')" : "first()"}, component: Page }); function Page() { const value = Route.useLoaderData(); const [result, setResult] = useState("waiting"); useEffect(() => { document.body.dataset.ready = "true"; }, []); return <><p>{value}</p><button id="run" onClick={async () => setResult(await first())}>Run</button><output>{result}</output></>; }`,
          "src/dynamic-probe.mjs":
            'globalThis.__forgeSelfImportEvents.push("loaded"); export const value = "dynamic:probe";',
          "src/forge-probe.mjs":
            'globalThis.__forgeSelfImportEvents.push("loaded"); export const value = "dynamic:probe";',
          "src/actions.ts": `import { createServerFn, createMiddleware } from "@tanstack/react-start";
        ${staticImport ? 'import { join as serverJoin } from "node:path";' : ""}
        globalThis.__forgeSelfImportBuildProbe;
        globalThis.__forgeSelfImportEvents.push("initialize");
        const client = createMiddleware({ type: "function" }).client((args) => { globalThis.__forgeSelfImportEvents.push(${extended ? '"client:" + args.middleware.includes(client)' : '"client"'}); return args.next(); });
        const group = createMiddleware({ type: "function" }).middleware(${extended ? '(globalThis.__forgeSelfImportEvents.push("selector"), globalThis.__forgeSelfImportEvents)' : "globalThis.__forgeSelfImportEvents"} ? [client] : []);
        export const first = createServerFn().middleware([group]).handler(${staticImport ? "" : "async "}() => {
          globalThis.__forgeSelfImportEvents.push("handler");
          if (globalThis.__forgeSelfImportEvents.includes("return-private-marker")) return "private-first-handler-marker";
          ${staticImport ? 'return serverJoin("private-node-path-marker", "value").replaceAll("\\\\", "/");' : computed ? `try { ${handlerBody} } catch (error) { const result = "error:" + error.name${requireCase || createRequireCase ? ' + ":" + (error.code ?? "")' : ""}; globalThis.__forgeSelfImportEvents.push(result); return result; }` : 'const loaded = await import("./actions"); return loaded.first === first ? "identity:true" : "identity:false";'}
        });
        export const second = createServerFn().middleware([group]).handler(() => { ${extended ? 'globalThis.__forgeSelfImportEvents.push("second");' : ""} return ${staticImport ? 'serverJoin("private-second-path-marker", "value")' : '"private-self-import-marker"'}; });`,
        }).map(([file, contents]) => Bun.write(join(root, file), contents)),
      );
      const source = await Bun.file(join(root, "src/actions.ts")).text();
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
      const caller = await compiler.compile({ code: source, id });
      const provider = await compiler.compile({ code: source, id: `${id}?tss-serverfn-split` });
      const clientCompiler = new StartCompiler({
        env: "client",
        envName: "client",
        root: root.replaceAll("\\", "/"),
        lookupConfigurations: getLookupConfigurationsForEnv("client", "react"),
        lookupKinds: getLookupKindsForEnv("client"),
        loadModule: async () => {},
        resolveId: async () => null,
        framework: "react",
        providerEnvName: "server",
        mode: "build",
        getKnownServerFns: () => ({}),
      });
      const client = await clientCompiler.compile({ code: source, id });
      expect(caller).not.toBeNull();
      expect(provider).not.toBeNull();
      expect(client).not.toBeNull();
      const callerFile = join(root, "src/upstream-caller.mjs");
      const resolverFile = join(root, "src/upstream-resolver.mjs");
      await Bun.write(callerFile, caller.code);
      await Bun.write(join(root, "src/upstream-provider.mjs"), provider.code);
      await Bun.write(join(root, "src/upstream-client.mjs"), client.code);
      await Bun.write(
        join(root, "src/upstream-browser.mjs"),
        'import { first } from "./upstream-client.mjs"; document.getElementById("run").onclick = async () => { document.querySelector("output").textContent = await first(); }; document.body.dataset.ready = "true";',
      );
      await Bun.write(
        resolverFile,
        'export async function getServerFnById(id) { const provider = await import("./upstream-provider.mjs"); return id === globalThis.__forgeSelfImportIds?.[1] ? provider.second_createServerFn_handler : provider.first_createServerFn_handler; }',
      );
      const upstreamBuild = await Bun.build({
        entrypoints: [callerFile],
        outdir: join(root, "upstream"),
        target: "bun",
        splitting: true,
        plugins: [
          {
            name: "self-import-resolver",
            setup(builder) {
              builder.onResolve({ filter: /^#tanstack-start-server-fn-resolver$/ }, () => ({
                path: resolverFile,
              }));
              builder.onResolve({ filter: /^\.\/actions$/ }, () => ({ path: callerFile }));
            },
          },
        ],
      });
      expect(upstreamBuild.success).toBe(true);
      const browserBuild = await Bun.build({
        entrypoints: [join(root, "src/upstream-browser.mjs")],
        outdir: join(root, "upstream-browser"),
        target: "browser",
        define: {
          "process.env.NODE_ENV": '"production"',
          "process.env.TSS_SERVER_FN_BASE": '"/_serverFn/"',
        },
        plugins: [
          {
            name: "browser-server-context",
            setup(builder) {
              builder.onResolve(
                { filter: /(?:getStartContextServerOnly|getStartOptions)\.js$/ },
                ({ path }) => ({ path, namespace: "self-import-browser" }),
              );
              builder.onLoad({ filter: /.*/, namespace: "self-import-browser" }, ({ path }) => ({
                contents: path.includes("getStartOptions")
                  ? "export const getStartOptions = () => window.__TSS_START_OPTIONS__;"
                  : 'export function getStartContextServerOnly() { throw new Error("server-only"); }',
                loader: "js",
              }));
            },
          },
        ],
      });
      expect(browserBuild.success).toBe(true);
      const upstreamBrowser = await Bun.file(
        join(root, "upstream-browser/upstream-browser.js"),
      ).text();
      for await (const asset of new Bun.Glob("**/*").scan({
        cwd: join(root, "upstream-browser"),
        onlyFiles: true,
      })) {
        expect(await Bun.file(join(root, "upstream-browser", asset)).text()).not.toMatch(
          /private-(self-import|node-path|second-path|create-require|first-handler)-marker/,
        );
        expect(asset).not.toMatch(/\.map$/i);
      }
      expect(events).toEqual([]);
      expect(reads).toEqual([]);
      Reflect.set(
        globalThis,
        pathName,
        requireCase ? target : `${pathToFileURL(target).href}?upstream`,
      );
      const upstream = await import(pathToFileURL(join(root, "upstream/upstream-caller.js")).href);
      Object.defineProperty(globalThis, idsName, {
        configurable: true,
        value: [upstream.first.serverFnMeta.id, upstream.second.serverFnMeta.id],
      });
      const storage = Reflect.get(globalThis, Symbol.for("tanstack-start:start-storage-context"));
      const upstreamResults = await storage.run(
        {
          startOptions: {},
          contextAfterGlobalMiddlewares: {},
          request: new Request("http://localhost/"),
        },
        async () => [await upstream.first(), ...(extended ? [await upstream.second()] : [])],
      );
      const upstreamResult = upstreamResults[0];
      const upstreamEvents = events.splice(0);
      const repeatedLoadEvents =
        missing || relativeCreateRequire
          ? [upstreamResult]
          : kind === "computed global call" || globalRequire
            ? ["loaded:./actions"]
            : [];
      const initialLoadEvents = repeatedLoadEvents.length
        ? repeatedLoadEvents
        : kind === "literal require" || kind === "nested import" || createRequireCase
          ? []
          : computed
            ? ["loaded"]
            : [];
      if (missing || relativeCreateRequire) expect(upstreamResult).toMatch(/^error:/);
      else
        expect(upstreamResult).toBe(
          staticImport
            ? "private-node-path-marker/value"
            : createRequireCase
              ? "private-create-require-marker/value"
              : requireCase ||
                  kind === "literal require" ||
                  kind === "computed import identity" ||
                  kind === "nested import"
                ? "identity:false"
                : computed
                  ? "dynamic:probe"
                  : "identity:false",
        );
      expect(upstreamEvents).toEqual([
        "initialize",
        ...(extended ? ["selector", "client:false"] : ["client"]),
        "initialize",
        ...(extended ? ["selector"] : []),
        "handler",
        ...initialLoadEvents,
        ...(extended ? ["client:false", "second"] : []),
      ]);
      if (extended) expect(upstreamResults[1]).toBe("private-self-import-marker");
      reads.length = 0;
      Reflect.set(
        globalThis,
        pathName,
        requireCase ? forgeTarget : `${pathToFileURL(target).href}?forge`,
      );
      const result = await buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler,
        serverFunctionModules: ["src/actions.ts"],
      });
      expect(events).toEqual([]);
      expect(reads).toEqual([]);
      const scripts: string[] = [];
      for await (const asset of new Bun.Glob("**/*").scan({
        cwd: join(root, "dist/public"),
        onlyFiles: true,
      })) {
        expect(await Bun.file(join(root, "dist/public", asset)).text()).not.toMatch(
          /private-(self-import|node-path|second-path|create-require|first-handler)-marker/,
        );
        expect(asset).not.toMatch(/\.map$/i);
        if (asset.endsWith(".js")) scripts.push(asset);
      }
      expect(scripts.length).toBeGreaterThan(0);
      const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
      const response = await handler.fetch(new Request("http://localhost/"));
      expect(response.status).toBe(200);
      expect(await response.text()).toContain(upstreamResults.join("|"));
      expect(events).toEqual(upstreamEvents);
      events.length = 0;
      const server = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        async fetch(request) {
          const url = new URL(request.url);
          if (url.pathname === "/upstream")
            return new Response(
              '<html><head><script>globalThis.__forgeSelfImportEvents = [];</script></head><body><button id="run">Run</button><output>waiting</output><script type="module" src="/upstream-browser.js"></script></body></html>',
              { headers: { "content-type": "text/html" } },
            );
          if (url.pathname === "/upstream-browser.js")
            return new Response(upstreamBrowser, {
              headers: { "content-type": "text/javascript" },
            });
          if (url.pathname.endsWith(`/${upstream.first.serverFnMeta.id}`))
            url.pathname = `/_serverFn/${Buffer.from("src/actions.ts\0first").toString("base64url")}`;
          return handler.fetch(new Request(url, request));
        },
      });
      try {
        await expectPrivateClientAsset(
          new URL("/upstream-browser.js", server.url),
          upstreamBrowser,
          /private-(self-import|node-path|second-path|create-require|first-handler)-marker/,
        );
        for (const asset of scripts)
          await expectPrivateClientAsset(
            new URL(`/${asset.replaceAll("\\", "/")}`, server.url),
            await Bun.file(join(root, "dist/public", asset)).text(),
            /private-(self-import|node-path|second-path|create-require|first-handler)-marker/,
          );
        await using browser = new Bun.WebView({
          backend:
            process.platform === "linux"
              ? {
                  type: "chrome",
                  path: "/usr/bin/chromium",
                  argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
                  url: false,
                }
              : { type: "chrome", url: false },
        });
        const browserEvents: unknown[] = [];
        for (const path of ["/upstream", "/"]) {
          Reflect.set(
            globalThis,
            pathName,
            requireCase
              ? path === "/upstream"
                ? target
                : forgeTarget
              : `${pathToFileURL(target).href}?${path === "/upstream" ? "upstream" : "forge"}`,
          );
          await browser.navigate(new URL(path, server.url).href);
          await browser.evaluate(
            'new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.body.dataset.ready === "true") return resolve(true); if (performance.now() > deadline) return reject(new Error("Browser did not initialize")); requestAnimationFrame(check); } check(); })',
          );
          expect(events.splice(0)).toEqual(
            path === "/"
              ? [
                  extended ? "client:false" : "client",
                  "handler",
                  ...repeatedLoadEvents,
                  ...(extended ? ["client:false", "second"] : []),
                ]
              : [],
          );
          await browser.click("#run");
          await browser.evaluate(
            `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.querySelector("output").textContent === ${JSON.stringify(upstreamResult)}) return resolve(true); if (performance.now() > deadline) return reject(new Error("Action did not finish")); requestAnimationFrame(check); } check(); })`,
          );
          expect(events.splice(0)).toEqual(["handler", ...repeatedLoadEvents]);
          browserEvents.push(await browser.evaluate("globalThis.__forgeSelfImportEvents"));
        }
        const browserExpected = extended
          ? ["initialize", "selector", "client:false"]
          : ["initialize", "client"];
        expect(browserEvents).toEqual([browserExpected, browserExpected]);
      } finally {
        await server.stop(true);
      }
    } finally {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
      if (probeDescriptor) Object.defineProperty(globalThis, probeName, probeDescriptor);
      else Reflect.deleteProperty(globalThis, probeName);
      if (pathDescriptor) Object.defineProperty(globalThis, pathName, pathDescriptor);
      else Reflect.deleteProperty(globalThis, pathName);
      if (idsDescriptor) Object.defineProperty(globalThis, idsName, idsDescriptor);
      else Reflect.deleteProperty(globalThis, idsName);
      if (dynamicNameDescriptor)
        Object.defineProperty(globalThis, "__forgeDynamicName", dynamicNameDescriptor);
      else Reflect.deleteProperty(globalThis, "__forgeDynamicName");
      if (loaderDescriptor)
        Object.defineProperty(globalThis, "__forgeSelfImportLoader", loaderDescriptor);
      else Reflect.deleteProperty(globalThis, "__forgeSelfImportLoader");
      if (requireDescriptor) Object.defineProperty(globalThis, "require", requireDescriptor);
      else Reflect.deleteProperty(globalThis, "require");
      if (moduleDescriptor) Object.defineProperty(globalThis, "module", moduleDescriptor);
      else Reflect.deleteProperty(globalThis, "module");
      await rm(root, { recursive: true, force: true });
    }
  },
  30_000,
);

test.each([
  [
    "destructured createRequire",
    `(() => { const { createRequire: load } = process.getBuiltinModule("module"); return load(import.meta.url)("./actions.ts").first === first; })()`,
  ],
  [
    "literal computed createRequire",
    `(() => { const { ["createRequire"]: load } = process.getBuiltinModule("module"); return load(import.meta.url)("./actions.ts"); })()`,
  ],
  [
    "concatenated createRequire",
    `process.getBuiltinModule("module")["create" + "Require"](import.meta.url)("node:path")`,
  ],
  [
    "computed createRequire",
    `process.getBuiltinModule("module")[globalThis.__forgeDynamicName](import.meta.url)("node:path")`,
  ],
  [
    "computed createRequire (unset)",
    `process.getBuiltinModule("module")[globalThis.__forgeDynamicName](import.meta.url)("node:path")`,
  ],
  [
    "destructured computed createRequire",
    `(() => { const { [globalThis.__forgeDynamicName]: load } = process.getBuiltinModule("module"); return load(import.meta.url)("node:path"); })()`,
  ],
  [
    "destructured computed createRequire (unset)",
    `(() => { const { [globalThis.__forgeDynamicName]: load } = process.getBuiltinModule("module"); return load(import.meta.url)("node:path"); })()`,
  ],
  ["global module createRequire", `globalThis.module.createRequire("/tmp/actions")("./actions")`],
  [
    "global module createRequire (unset)",
    `globalThis.module.createRequire("/tmp/actions")("./actions")`,
  ],
  ["nested import", `({ nested: () => import("./actions") })`],
])(
  "compares exact shared dynamic provider SSR: %s",
  async (kind, expression) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-exact-dynamic-"));
    const names = [
      "__forgeExactEvents",
      "__forgeExactProbe",
      "__forgeExactIds",
      "__forgeDynamicName",
      "module",
      "__forgeExactRootProbe",
    ] as const;
    const descriptors = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
    const events: string[] = [];
    const reads: string[] = [];
    try {
      Object.defineProperty(globalThis, names[0], { configurable: true, value: events });
      Object.defineProperty(globalThis, names[1], {
        configurable: true,
        get() {
          reads.push("build");
          events.push("selector");
          return true;
        },
      });
      Object.defineProperty(globalThis, names[5], {
        configurable: true,
        get() {
          reads.push("root");
        },
      });
      Object.defineProperty(globalThis, names[3], {
        configurable: true,
        value: kind.endsWith("(unset)") ? undefined : "createRequire",
      });
      Object.defineProperty(globalThis, names[4], {
        configurable: true,
        value: kind.endsWith("(unset)") ? undefined : { createRequire },
      });
      await Promise.all(
        Object.entries({
          "package.json": '{"type":"module"}',
          "src/router.ts":
            'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
          "src/routes/__root.tsx":
            'import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router"; globalThis.__forgeExactRootProbe; export const Route = createRootRoute({ component: () => <html><head><script dangerouslySetInnerHTML={{ __html: \'globalThis.__forgeExactEvents = []; Object.defineProperty(globalThis, "__forgeExactProbe", { get() { globalThis.__forgeExactEvents.push("selector"); return true; } });\' }}/></head><body><Outlet/><Scripts/></body></html> });',
          "src/routes/index.tsx":
            'import { useEffect } from "react"; import { createFileRoute } from "@tanstack/react-router"; import { first, second } from "../actions"; import { observe } from "../observe"; export const Route = createFileRoute("/")({ loader: async () => observe(first, second), component: Page }); function Page() { const data = Route.useLoaderData(); useEffect(() => { document.body.dataset.ready = "true"; }, []); return <><pre>{btoa(JSON.stringify(data))}</pre><button id="run" onClick={async () => { globalThis.__forgeExactResult = await observe(first, second); document.body.dataset.done = "true"; }}>Run</button></>; }',
          "src/observe.ts":
            'export async function observe(first, second) { if (first === second) throw new Error("Actions must be distinct"); const result = []; for (const action of [first, second]) { let value; try { value = await action(); } catch (error) { result.push({ name: error.name, code: error.code, digest: error.digest }); continue; } const observation = {}; try { observation.serialized = JSON.stringify(value); } catch (error) { observation.serializationError = { name: error.name, code: error.code, digest: error.digest }; } if (typeof value?.join === "function") observation.module = { join: value.join("one", "two").replaceAll("\\\\", "/"), keys: Object.keys(value).sort(), identity: value === process.getBuiltinModule("node:path") }; if (typeof value?.nested === "function") { try { const module = await value.nested(); observation.nested = { first: module.first === first, second: module.second === second, serialized: JSON.stringify(module) }; } catch (error) { observation.nested = { name: error.name, code: error.code, digest: error.digest }; } } result.push(observation); } return JSON.parse(JSON.stringify(result)); }',
          "src/actions.ts": `import { createServerFn, createMiddleware } from "@tanstack/react-start"; globalThis.__forgeExactEvents.push("initialize"); const client = createMiddleware({ type: "function" }).client(({ next }) => { globalThis.__forgeExactEvents.push("client"); return next(); }); const group = createMiddleware({ type: "function" }).middleware(globalThis.__forgeExactProbe ? [client] : []); export const first = createServerFn().middleware([group]).handler(async () => { globalThis.__forgeExactEvents.push("private-exact-first-handler"); return ${expression}; }); export const second = createServerFn().middleware([group]).handler(() => { globalThis.__forgeExactEvents.push("private-exact-second-handler"); return 2; });`,
        }).map(([file, contents]) => Bun.write(join(root, file), contents)),
      );
      const runtimeManifestPath = createRequire(join(import.meta.dir, "package.json")).resolve(
        "@tanstack/react-start/package.json",
      );
      const compilerManifestPath = createRequire(runtimeManifestPath).resolve(
        "@tanstack/start-plugin-core/package.json",
      );
      const compilerManifest = await Bun.file(compilerManifestPath).json();
      expect((await Bun.file(runtimeManifestPath).json()).version).toBe("1.170.1");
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
      const source = await Bun.file(join(root, "src/actions.ts")).text();
      const id = join(root, "src/actions.ts").replaceAll("\\", "/");
      const caller = await compiler.compile({ code: source, id });
      const provider = await compiler.compile({ code: source, id: `${id}?tss-serverfn-split` });
      const clientCompiler = new StartCompiler({
        env: "client",
        envName: "client",
        root: root.replaceAll("\\", "/"),
        lookupConfigurations: getLookupConfigurationsForEnv("client", "react"),
        lookupKinds: getLookupKindsForEnv("client"),
        loadModule: async () => {},
        resolveId: async () => null,
        framework: "react",
        providerEnvName: "server",
        mode: "build",
        getKnownServerFns: () => ({}),
      });
      const client = await clientCompiler.compile({ code: source, id });
      const callerFile = join(root, "src/upstream-caller.mjs");
      const resolverFile = join(root, "src/upstream-resolver.mjs");
      await Bun.write(callerFile, caller.code);
      await Bun.write(join(root, "src/upstream-provider.mjs"), provider.code);
      await Bun.write(join(root, "src/upstream-client.mjs"), client.code);
      await Bun.write(
        join(root, "src/upstream-browser.mjs"),
        'import { first, second } from "./upstream-client.mjs"; import { observe } from "./observe.ts"; document.getElementById("run").onclick = async () => { globalThis.__forgeExactResult = await observe(first, second); document.body.dataset.done = "true"; }; document.body.dataset.ready = "true";',
      );
      const serverManifestPath = createRequire(runtimeManifestPath).resolve(
        "@tanstack/start-server-core/package.json",
      );
      await Bun.write(
        join(root, "src/upstream-rpc.mjs"),
        `export { handleServerAction } from ${JSON.stringify(pathToFileURL(join(dirname(serverManifestPath), "dist/esm/server-functions-handler.js")).href)};`,
      );
      await Bun.write(
        resolverFile,
        'export async function getServerFnById(id) { const provider = await import("./upstream-provider.mjs"); return id === globalThis.__forgeExactIds[0] ? provider.first_createServerFn_handler : provider.second_createServerFn_handler; }',
      );
      const upstreamBuild = await Bun.build({
        entrypoints: [callerFile, join(root, "src/upstream-rpc.mjs")],
        outdir: join(root, "upstream"),
        target: "bun",
        splitting: true,
        plugins: [
          {
            name: "exact-resolver",
            setup(builder) {
              builder.onResolve({ filter: /^#tanstack-start-server-fn-resolver$/ }, () => ({
                path: resolverFile,
              }));
              builder.onResolve({ filter: /^\.\/actions$/ }, () => ({ path: callerFile }));
            },
          },
        ],
      });
      expect(upstreamBuild.success).toBe(true);
      const browserBuild = await Bun.build({
        entrypoints: [join(root, "src/upstream-browser.mjs")],
        outdir: join(root, "upstream-browser"),
        target: "browser",
        splitting: true,
        define: {
          "process.env.NODE_ENV": '"production"',
          "process.env.TSS_SERVER_FN_BASE": '"/upstream-rpc/"',
        },
        plugins: [
          {
            name: "exact-browser-context",
            setup(builder) {
              builder.onResolve(
                { filter: /(?:getStartContextServerOnly|getStartOptions)\.js$/ },
                ({ path }) => ({ path, namespace: "exact-browser" }),
              );
              builder.onLoad({ filter: /.*/, namespace: "exact-browser" }, ({ path }) => ({
                contents: path.includes("getStartOptions")
                  ? "export const getStartOptions = () => window.__TSS_START_OPTIONS__;"
                  : 'export function getStartContextServerOnly() { throw new Error("server-only"); }',
                loader: "js",
              }));
            },
          },
        ],
      });
      expect(browserBuild.success).toBe(true);
      const forgeBuild = await buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler,
        serverFunctionModules: ["src/actions.ts"],
      });
      expect(reads).toEqual([]);
      expect(events).toEqual([]);
      const upstream = await import(pathToFileURL(join(root, "upstream/upstream-caller.js")).href);
      Object.defineProperty(globalThis, names[2], {
        configurable: true,
        value: [upstream.first.serverFnMeta.id, upstream.second.serverFnMeta.id],
      });
      const { observe } = await import(pathToFileURL(join(root, "src/observe.ts")).href);
      const storage = Reflect.get(globalThis, Symbol.for("tanstack-start:start-storage-context"));
      const upstreamResult = await storage.run(
        {
          startOptions: {},
          contextAfterGlobalMiddlewares: {},
          request: new Request("http://localhost/"),
        },
        () => observe(upstream.first, upstream.second),
      );
      const upstreamEvents = events.splice(0);
      reads.length = 0;
      const { default: handler } = await import(pathToFileURL(forgeBuild.serverEntry).href);
      const response = await handler.fetch(new Request("http://localhost/"));
      expect(response.status).toBe(200);
      const html = await response.text();
      const match = html.match(/<pre>([^<]+)<\/pre>/);
      const forgeResult = match
        ? JSON.parse(Buffer.from(match[1]!, "base64").toString())
        : { status: response.status, html };
      expect(forgeResult).toEqual(upstreamResult);
      expect(upstreamResult[1]).toEqual({ serialized: "2" });
      if (kind === "nested import") {
        expect(upstreamResult[0]).toEqual({
          serialized: "{}",
          nested: { first: true, second: true, serialized: "{}" },
        });
      } else if (kind.endsWith("(unset)")) {
        expect(upstreamResult[0]).toEqual({ name: "TypeError" });
      } else if (
        (kind.includes("computed createRequire") && kind !== "literal computed createRequire") ||
        kind === "concatenated createRequire"
      ) {
        expect(upstreamResult[0].serializationError).toEqual({ name: "TypeError" });
        expect(upstreamResult[0].module).toMatchObject({ join: "one/two", identity: true });
        expect(upstreamResult[0].module.keys).toContain("join");
      } else {
        expect(upstreamResult[0]).toEqual({ name: "ResolveMessage", code: "MODULE_NOT_FOUND" });
      }
      expect(upstreamEvents).toEqual([
        "initialize",
        "selector",
        "client",
        "initialize",
        "selector",
        "private-exact-first-handler",
        "client",
        "private-exact-second-handler",
      ]);
      expect(events).toEqual(upstreamEvents);
      const privateCode = /private-exact-(first|second)-handler/;
      const assets: string[] = [];
      const upstreamAssets: string[] = [];
      for (const directory of ["upstream-browser", "dist/public"]) {
        for await (const asset of new Bun.Glob("**/*").scan({
          cwd: join(root, directory),
          onlyFiles: true,
        })) {
          const contents = await Bun.file(join(root, directory, asset)).text();
          expect(asset).not.toMatch(privateCode);
          expect(contents).not.toMatch(privateCode);
          expect(asset).not.toMatch(/\.map$/i);
          if (directory === "dist/public" && asset.endsWith(".js")) assets.push(asset);
          if (directory === "upstream-browser" && asset.endsWith(".js")) upstreamAssets.push(asset);
        }
      }
      expect(assets.length).toBeGreaterThan(0);
      expect(upstreamAssets).toContain("upstream-browser.js");
      const upstreamRpc = await import(pathToFileURL(join(root, "upstream/upstream-rpc.js")).href);
      const requests: { path: string; status: number; body: string }[] = [];
      const server = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        async fetch(request) {
          const url = new URL(request.url);
          if (url.pathname === "/upstream")
            return new Response(
              '<html><head><script>globalThis.__forgeExactEvents = []; Object.defineProperty(globalThis, "__forgeExactProbe", { get() { globalThis.__forgeExactEvents.push("selector"); return true; } });</script></head><body><button id="run">Run</button><script type="module" src="/upstream-browser.js"></script></body></html>',
              { headers: { "content-type": "text/html" } },
            );
          const upstreamAsset = upstreamAssets.find(
            (asset) => `/${asset.replaceAll("\\", "/")}` === url.pathname,
          );
          if (upstreamAsset)
            return new Response(
              await Bun.file(join(root, "upstream-browser", upstreamAsset)).text(),
              {
                headers: { "content-type": "text/javascript" },
              },
            );
          const result = url.pathname.startsWith("/upstream-rpc/")
            ? await storage.run(
                { startOptions: {}, contextAfterGlobalMiddlewares: {}, request },
                () =>
                  upstreamRpc.handleServerAction({
                    request,
                    serverFnId: url.pathname.slice("/upstream-rpc/".length),
                  }),
              )
            : await handler.fetch(request);
          const response = result instanceof Response ? result : result.createResponse({ request });
          if (url.pathname.startsWith("/upstream-rpc/") || url.pathname.startsWith("/_serverFn/"))
            requests.push({
              path: url.pathname,
              status: response.status,
              body: await response.clone().text(),
            });
          return response;
        },
      });
      try {
        for (const asset of upstreamAssets)
          await expectPrivateClientAsset(
            new URL(`/${asset.replaceAll("\\", "/")}`, server.url),
            await Bun.file(join(root, "upstream-browser", asset)).text(),
            privateCode,
          );
        for (const asset of assets)
          await expectPrivateClientAsset(
            new URL(`/${asset.replaceAll("\\", "/")}`, server.url),
            await Bun.file(join(root, "dist/public", asset)).text(),
            privateCode,
          );
        await using browser = new Bun.WebView({
          backend:
            process.platform === "linux"
              ? {
                  type: "chrome",
                  path: "/usr/bin/chromium",
                  argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
                  url: false,
                }
              : { type: "chrome", url: false },
        });
        const browserRuns: unknown[] = [];
        const serverRuns: unknown[] = [];
        for (const path of ["/upstream", "/"]) {
          events.length = 0;
          await browser.navigate(new URL(path, server.url).href);
          await browser.evaluate(
            'new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.body.dataset.ready === "true") return resolve(true); if (performance.now() > deadline) return reject(new Error("Browser did not initialize")); requestAnimationFrame(check); } check(); })',
          );
          events.length = 0;
          await browser.click("#run");
          await browser.evaluate(
            'new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.body.dataset.done === "true") return resolve(true); if (performance.now() > deadline) return reject(new Error("Actions did not finish")); requestAnimationFrame(check); } check(); })',
          );
          browserRuns.push({
            result: await browser.evaluate("globalThis.__forgeExactResult"),
            events: await browser.evaluate("globalThis.__forgeExactEvents"),
          });
          serverRuns.push(events.splice(0));
        }
        expect(browserRuns[0]).toEqual({
          result: [{ name: "Error" }, { serialized: "2" }],
          events: ["initialize", "selector", "client", "client"],
        });
        expect(browserRuns[1]).toEqual(browserRuns[0]);
        expect(serverRuns[0]).toEqual([
          "private-exact-first-handler",
          "private-exact-second-handler",
        ]);
        expect(serverRuns[1]).toEqual(serverRuns[0]);
        expect(requests).toHaveLength(4);
        expect(requests[0]!.path).toBe(`/upstream-rpc/${upstream.first.serverFnMeta.id}`);
        expect(requests[1]!.path).toBe(`/upstream-rpc/${upstream.second.serverFnMeta.id}`);
        expect(requests[2]!.path).toBe(
          `/_serverFn/${Buffer.from("src/actions.ts\0first").toString("base64url")}`,
        );
        expect(requests[3]!.path).toBe(
          `/_serverFn/${Buffer.from("src/actions.ts\0second").toString("base64url")}`,
        );
        expect(requests[1]!.status).toBe(200);
        expect(requests[0]!.status).toBe(
          kind === "nested import" ||
            kind === "concatenated createRequire" ||
            (kind.includes("computed createRequire") &&
              kind !== "literal computed createRequire" &&
              !kind.endsWith("(unset)"))
            ? 500
            : 200,
        );
        if (requests[0]!.status === 500) {
          expect(JSON.parse(requests[0]!.body).p.v[0].s.message.s).toBe(
            "Seroval SRV001: https://seroval.pages.dev/docs/errors/SRV001",
          );
        }
        if (kind === "destructured createRequire" || kind === "literal computed createRequire") {
          expect(requests[0]!.status).toBe(requests[2]!.status);
          const upstreamError = JSON.parse(requests[0]!.body).p.v[0].s.message.s;
          const forgeError = JSON.parse(requests[2]!.body).p.v[0].s.message.s;
          expect(upstreamError).toContain("Cannot find module './actions.ts'");
          expect(forgeError).toContain("Cannot find module './actions.ts'");
          expect(upstreamError).not.toBe(forgeError);
          expect(requests[3]!.body).toBe(requests[1]!.body);
          expect(requests[3]!.status).toBe(requests[1]!.status);
        } else {
          expect(requests.slice(2).map(({ status, body }) => ({ status, body }))).toEqual(
            requests.slice(0, 2).map(({ status, body }) => ({ status, body })),
          );
        }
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

// Relative loader errors differ, and raw module/function SSR hydration remains unproven.
test.each([
  [
    "destructured createRequire",
    `(() => { const { createRequire: load } = process.getBuiltinModule("module"); return load(import.meta.url)("./actions.ts").first === first; })()`,
  ],
  [
    "literal computed createRequire",
    `(() => { const { ["createRequire"]: load } = process.getBuiltinModule("module"); return load(import.meta.url)("./actions.ts"); })()`,
  ],
  [
    "concatenated createRequire",
    `process.getBuiltinModule("module")["create" + "Require"](import.meta.url)("node:path")`,
  ],
  [
    "computed createRequire",
    `process.getBuiltinModule("module")[globalThis.__forgeDynamicName](import.meta.url)("node:path")`,
  ],
  [
    "destructured computed createRequire",
    `(() => { const { [globalThis.__forgeDynamicName]: load } = process.getBuiltinModule("module"); return load(import.meta.url)("node:path"); })()`,
  ],
  ["nested import", `({ nested: () => import("./actions") })`],
])(
  "rejects shared provider dynamic module loads during build before executing app code: %s",
  async (_kind, expression) => {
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
    } finally {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
      await rm(root, { recursive: true, force: true });
      expect(reads).toEqual([]);
    }
  },
  30_000,
);

// The client projection now excludes a direct server-only leaf, so shared dynamic
// middleware is supported when its runtime behavior and privacy remain intact.
test.each([
  [true, true, true],
  [false, false, true],
  [true, false, true],
  [false, true, true],
  [true, true, false],
  [false, false, false],
  [true, false, false],
  [false, true, false],
])(
  "matches direct-leaf upstream SSR and browser RPC with choices %s, %s and guard %s",
  async (choice, providerChoice, guarded) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-shared-leaf-ssr-"));
    const names = [
      "__forgeLeafChoice",
      "__forgeLeafEvents",
      "__forgeLeafIds",
      "__forgeLeafAuthorized",
    ] as const;
    const descriptors = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
    const events: string[] = [];
    let selectorReads = 0;
    try {
      Object.defineProperty(globalThis, names[0], {
        configurable: true,
        get() {
          events.push("selector");
          return selectorReads++ % 2 === 0 ? choice : providerChoice;
        },
      });
      Object.defineProperty(globalThis, names[1], { configurable: true, value: events });
      Object.defineProperty(globalThis, names[3], {
        configurable: true,
        writable: true,
        value: true,
      });
      const guardSource = guarded
        ? 'const guard = createMiddleware({ type: "function" }).server((args) => { globalThis.__forgeLeafEvents.push("guard:" + group.options.middleware.includes(guard)); if (!globalThis.__forgeLeafAuthorized) throw new Error("forbidden"); return args.next(); });'
        : "";
      await Promise.all(
        Object.entries({
          "package.json": '{"type":"module"}',
          "src/router.ts":
            'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
          "src/routes/__root.tsx": `import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <html><head><script dangerouslySetInnerHTML={{ __html: 'globalThis.__forgeLeafEvents = []; Object.defineProperty(globalThis, "__forgeLeafChoice", { get() { globalThis.__forgeLeafEvents.push("selector"); return ${choice}; } });' }}/></head><body><Outlet/><Scripts/></body></html> });`,
          "src/routes/index.tsx":
            'import { useEffect, useState } from "react"; import { createFileRoute } from "@tanstack/react-router"; import { first, second } from "../actions"; export const Route = createFileRoute("/")({ loader: async () => [await first(), await second()], component: Page }); function Page() { const values = Route.useLoaderData(); const [result, setResult] = useState("waiting"); useEffect(() => { document.body.dataset.ready = "true"; }, []); async function run(action, name) { try { setResult(await action()); } catch { setResult("denied:" + name); } } return <><p>{values.join("|")}</p><button id="first" onClick={() => run(first, "first")}>First</button><button id="second" onClick={() => run(second, "second")}>Second</button><output>{result}</output></>; }',
          "src/leaf.server.ts":
            'export function secret(value: string) { const marker = "private-leaf-ssr-marker-829d"; if (value === marker) throw new Error("unexpected"); globalThis.__forgeLeafEvents.push("leaf:" + value); return "result:" + value; }',
          "src/actions.ts": `import { createServerFn, createMiddleware } from "@tanstack/react-start"; import { secret } from "./leaf.server"; const client = createMiddleware({ type: "function" }).client((args) => { globalThis.__forgeLeafEvents.push("client:" + (args.middleware[0] === group && group.options.middleware[0] === client)); return args.next(); }); ${guardSource} const group = createMiddleware({ type: "function" }).middleware(globalThis.__forgeLeafChoice ? [client${guarded ? ", guard" : ""}] : [${guarded ? "guard" : ""}]); export const first = createServerFn().middleware([group]).handler(() => secret("first")); export const second = createServerFn().middleware([group]).handler(() => secret("second"));`,
        }).map(([file, contents]) => Bun.write(join(root, file), contents)),
      );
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
      const source = await Bun.file(join(root, "src/actions.ts")).text();
      const id = join(root, "src/actions.ts").replaceAll("\\", "/");
      const upstreamCaller = await compiler.compile({ code: source, id });
      const upstreamProvider = await compiler.compile({
        code: source,
        id: `${id}?tss-serverfn-split`,
      });
      expect(upstreamCaller).not.toBeNull();
      expect(upstreamProvider).not.toBeNull();
      const callerFile = join(root, "src/upstream-caller.mjs");
      const providerFile = join(root, "src/upstream-provider.mjs");
      const resolverFile = join(root, "src/upstream-resolver.mjs");
      await Bun.write(callerFile, upstreamCaller.code);
      await Bun.write(providerFile, upstreamProvider.code);
      await Bun.write(
        resolverFile,
        'export async function getServerFnById(id) { const provider = await import("./upstream-provider.mjs"); if (id === globalThis.__forgeLeafIds[0]) return provider.first_createServerFn_handler; if (id === globalThis.__forgeLeafIds[1]) return provider.second_createServerFn_handler; throw new Error("unknown server function"); }',
      );
      const upstreamBuild = await Bun.build({
        entrypoints: [callerFile],
        outdir: join(root, "upstream"),
        target: "bun",
        splitting: true,
        plugins: [
          {
            name: "leaf-resolver",
            setup(builder) {
              builder.onResolve({ filter: /^#tanstack-start-server-fn-resolver$/ }, () => ({
                path: resolverFile,
              }));
            },
          },
        ],
      });
      expect(upstreamBuild.success).toBe(true);
      expect(events).toEqual([]);
      const upstream = await import(pathToFileURL(join(root, "upstream/upstream-caller.js")).href);
      Object.defineProperty(globalThis, names[2], {
        configurable: true,
        value: [upstream.first.serverFnMeta.id, upstream.second.serverFnMeta.id],
      });
      const storage = Reflect.get(globalThis, Symbol.for("tanstack-start:start-storage-context"));
      const context = {
        startOptions: {},
        contextAfterGlobalMiddlewares: {},
        request: new Request("http://localhost/"),
      };
      const upstreamResults = await storage.run(context, async () => [
        await upstream.first(),
        await upstream.second(),
      ]);
      const upstreamEvents = events.splice(0);
      expect(upstreamResults).toEqual(["result:first", "result:second"]);
      expect(upstreamEvents).toEqual([
        "selector",
        ...(choice ? ["client:true"] : []),
        "selector",
        ...(guarded ? ["guard:true"] : []),
        "leaf:first",
        ...(choice ? ["client:true"] : []),
        ...(guarded ? ["guard:true"] : []),
        "leaf:second",
      ]);
      if (guarded) {
        Reflect.set(globalThis, names[3], false);
        await storage.run(context, async () => {
          await expect(upstream.first()).rejects.toThrow("forbidden");
          await expect(upstream.second()).rejects.toThrow("forbidden");
        });
        expect(events.splice(0)).toEqual(
          choice
            ? ["client:true", "guard:true", "client:true", "guard:true"]
            : ["guard:true", "guard:true"],
        );
        Reflect.set(globalThis, names[3], true);
      }
      selectorReads = 0;
      const result = await buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler,
        serverFunctionModules: ["src/actions.ts"],
      });
      expect(await Bun.file(result.serverEntry).text()).toContain("private-leaf-ssr-marker-829d");
      expect(events).toEqual([]);
      const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
      const response = await handler.fetch(new Request("http://localhost/"));
      expect(response.status).toBe(200);
      expect(await response.text()).toContain("result:first|result:second");
      expect(events).toEqual(upstreamEvents);
      const scripts: string[] = [];
      for await (const asset of new Bun.Glob("**/*").scan({
        cwd: join(root, "dist/public"),
        onlyFiles: true,
      })) {
        expect(await Bun.file(join(root, "dist/public", asset)).text()).not.toContain(
          "private-leaf-ssr-marker-829d",
        );
        expect(asset).not.toMatch(/\.map$/i);
        if (asset.endsWith(".js")) scripts.push(asset);
      }
      expect(scripts.length).toBeGreaterThan(0);
      const requests: { path: string; method: string; status: number }[] = [];
      const server = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        async fetch(request) {
          const response = await handler.fetch(request);
          requests.push({
            path: new URL(request.url).pathname,
            method: request.method,
            status: response.status,
          });
          return response;
        },
      });
      try {
        for (const asset of scripts) {
          await expectPrivateClientAsset(
            new URL(`/${asset.replaceAll("\\", "/")}`, server.url),
            await Bun.file(join(root, "dist/public", asset)).text(),
            /private-leaf-ssr-marker-829d/,
          );
        }
        await using browser = new Bun.WebView({
          backend:
            process.platform === "linux"
              ? {
                  type: "chrome",
                  path: "/usr/bin/chromium",
                  argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
                  url: false,
                }
              : { type: "chrome", url: false },
        });
        await browser.navigate(server.url.href);
        await browser.evaluate(
          `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.body.dataset.ready === "true") return resolve(true); if (performance.now() > deadline) return reject(new Error("Browser did not hydrate")); requestAnimationFrame(check); } check(); })`,
        );
        for (const action of ["first", "second"]) {
          await browser.click(`#${action}`);
          await browser.evaluate(
            `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.querySelector("output").textContent === "result:${action}") return resolve(true); if (performance.now() > deadline) return reject(new Error("Action did not finish")); requestAnimationFrame(check); } check(); })`,
          );
        }
        expect(await browser.evaluate("globalThis.__forgeLeafEvents")).toEqual(
          choice ? ["selector", "client:true", "client:true"] : ["selector"],
        );
        if (guarded) {
          const beforeDenied = events.length;
          Reflect.set(globalThis, names[3], false);
          for (const action of ["first", "second"]) {
            await browser.click(`#${action}`);
            await browser.evaluate(
              `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.querySelector("output").textContent === "denied:${action}") return resolve(true); if (performance.now() > deadline) return reject(new Error("Unauthorized action was not denied")); requestAnimationFrame(check); } check(); })`,
            );
          }
          expect(events.slice(beforeDenied)).toEqual(["guard:true", "guard:true"]);
        }
        const rpc = requests.filter((request) => request.path.includes("_serverFn"));
        expect(rpc.map(({ method }) => method)).toEqual(
          guarded ? ["GET", "GET", "GET", "GET"] : ["GET", "GET"],
        );
        expect(rpc.map(({ status }) => status)).toEqual(
          guarded ? [200, 200, 200, 200] : [200, 200],
        );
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

test("does not expose a neutral-named server package used by shared middleware", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-shared-package-"));
  try {
    await Promise.all(
      Object.entries({
        "package.json": '{"type":"module"}',
        "node_modules/neutral-package/package.json":
          '{"name":"neutral-package","type":"module","exports":{".":{"node":"./entry.js"}}}',
        "node_modules/neutral-package/entry.js":
          'export const choose = globalThis.__forgePackageValue === "private-neutral-package-secret";',
        "src/router.ts":
          'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
        "src/routes/__root.tsx":
          'import { createRootRoute, Outlet } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <Outlet/> });',
        "src/routes/index.tsx":
          'import { createFileRoute } from "@tanstack/react-router"; import { first } from "../actions"; export const Route = createFileRoute("/")({ component: () => <button onClick={() => first()}>Run</button> });',
        "src/actions.ts":
          'import { createServerFn, createMiddleware } from "@tanstack/react-start"; import { choose } from "neutral-package"; const client = createMiddleware({ type: "function" }).client(({ next }) => next()); const group = createMiddleware({ type: "function" }).middleware(choose ? [client] : []); export const first = createServerFn().middleware([group]).handler(() => "first"); export const second = createServerFn().middleware([group]).handler(() => "second");',
      }).map(([file, contents]) => Bun.write(join(root, file), contents)),
    );
    const result = await buildTanStackStart({
      root,
      outdir: "dist",
      rustCompiler,
      serverFunctionModules: ["src/actions.ts"],
    }).catch((error: unknown) => {
      expect(String(error)).toMatch(
        /Unsupported middleware|Cannot prove middleware|Could not resolve: "neutral-package"/,
      );
      return undefined;
    });
    if (result) {
      for await (const asset of new Bun.Glob("**/*.js").scan({ cwd: join(root, "dist/public") }))
        expect(
          (await Bun.file(join(root, "dist/public", asset)).text()).includes(
            "private-neutral-package-secret",
          ),
        ).toBe(false);
    }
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
      await using browser = new Bun.WebView({
        backend:
          process.platform === "linux"
            ? {
                type: "chrome",
                path: "/usr/bin/chromium",
                argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
                url: false,
              }
            : { type: "chrome", url: false },
      });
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
      await using browser = new Bun.WebView({
        backend:
          process.platform === "linux"
            ? {
                type: "chrome",
                path: "/usr/bin/chromium",
                argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
                url: false,
              }
            : { type: "chrome", url: false },
      });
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

test.each([
  [false, false],
  [true, false],
  [true, true],
])(
  "shares dynamic middleware across provider calls in SSR and the browser (cyclic: %s, choice: %s)",
  async (cyclic, choice) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-shared-provider-"));
    const names = [
      "__forgeSharedChoice",
      "__forgeSharedReads",
      "__forgeSharedValue",
      "__forgeSharedEvents",
      "__forgeSharedIds",
      "__forgeSharedBuildProbe",
    ] as const;
    const descriptors = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
    const reads: boolean[] = [];
    const events: string[] = [];
    const executions: string[] = [];
    let value = cyclic ? choice : true;
    const setup = `
    globalThis.__forgeSharedReads = [];
    globalThis.__forgeSharedEvents = [];
    globalThis.__forgeSharedValue = ${cyclic ? choice : true};
    Object.defineProperty(globalThis, "__forgeSharedChoice", { configurable: true, get() { globalThis.__forgeSharedReads.push(globalThis.__forgeSharedValue); globalThis.__forgeSharedEvents.push("selector:" + globalThis.__forgeSharedValue); return globalThis.__forgeSharedValue; } });
  `;
    try {
      Object.defineProperty(globalThis, names[0], {
        configurable: true,
        get() {
          const selected = reads.length === 0 ? (cyclic ? choice : false) : value;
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
      Object.defineProperty(globalThis, names[5], {
        configurable: true,
        value: (name: string) => executions.push(name),
      });
      await Bun.write(join(root, "package.json"), '{"type":"module"}');
      await Bun.write(
        join(root, "src/router.ts"),
        `
      import { createRouter } from "@tanstack/react-router";
      import { routeTree } from "virtual:tanstack-route-tree";
      ${cyclic ? 'globalThis.__forgeSharedBuildProbe?.("router");' : ""}
      export const getRouter = () => createRouter({ routeTree });
    `,
      );
      await Bun.write(
        join(root, "src/routes/__root.tsx"),
        `
      import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router";
      ${cyclic ? 'globalThis.__forgeSharedBuildProbe?.("root");' : ""}
      export const Route = createRootRoute({ component: () => <html><head><script dangerouslySetInnerHTML={{ __html: ${JSON.stringify(setup)} }}/></head><body><Outlet/><Scripts/></body></html> });
    `,
      );
      await Bun.write(
        join(root, "src/sentinel.server.ts"),
        cyclic
          ? `import { first } from "./actions"; globalThis.__forgeSharedBuildProbe?.("sentinel"); globalThis.__forgeSharedEvents.push("import"); export const marker = (value) => { const privateSentinel = "private-cyclic-sentinel-marker-829d"; globalThis.__forgeSharedEvents.push("identity:" + (value === first)); return privateSentinel && String(value === first); };`
          : `globalThis.__forgeSharedEvents.push("import"); export const marker = () => "";`,
      );
      await Bun.write(
        join(root, "src/actions.ts"),
        `
      import { createServerFn, createMiddleware } from "@tanstack/react-start";
      ${cyclic ? 'import { marker } from "./sentinel.server";' : ""}
      const client = createMiddleware({ type: "function" }).client((args) => { ${cyclic ? 'globalThis.__forgeSharedEvents.push("client:" + (args.middleware[0] === group && group.options.middleware.includes(client)));' : ""} return args.next(); });
      const selected = createMiddleware({ type: "function" }).server((args) => { ${cyclic ? 'globalThis.__forgeSharedEvents.push("selected:" + group.options.middleware.includes(selected));' : ""} return args.next({ context: { selected: "private-selected" } }); });
      const alternate = createMiddleware({ type: "function" }).server((args) => { ${cyclic ? 'globalThis.__forgeSharedEvents.push("alternate:" + group.options.middleware.includes(alternate));' : ""} return args.next({ context: { selected: "private-alternate" } }); });
      const choice = globalThis.__forgeSharedChoice;
      const group = createMiddleware({ type: "function" }).middleware(choice ? [client, selected] : [alternate]);
      export const first = createServerFn().middleware([group]).handler(({ context }) => { ${cyclic ? 'globalThis.__forgeSharedEvents.push("first");' : ""} globalThis.__forgeSharedValue = false; return context.selected + ${cyclic ? '":" + marker(first)' : '""'} + ":first"; });
      export const second = createServerFn().middleware([group]).handler(({ context }) => { ${cyclic ? 'globalThis.__forgeSharedEvents.push("second");' : ""} return context.selected + ":second"; });
    `,
      );
      await Bun.write(
        join(root, "src/routes/index.tsx"),
        `
      import { useEffect, useState } from "react";
      import { createFileRoute } from "@tanstack/react-router";
      import { first, second } from "../actions";
      ${cyclic ? 'globalThis.__forgeSharedBuildProbe?.("index");' : ""}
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
        const isolatedSource = `
          import { createServerFn, createMiddleware } from "@tanstack/react-start";
          import { marker } from "./sentinel.server";
          const client = createMiddleware({ type: "function" }).client(({ next }) => next());
          const selected = createMiddleware({ type: "function" }).server(({ next }) => next({ context: { selected: "private-selected" } }));
          const alternate = createMiddleware({ type: "function" }).server(({ next }) => next({ context: { selected: "private-alternate" } }));
          const choice = globalThis.__forgeSharedChoice;
          const group = createMiddleware({ type: "function" }).middleware(choice ? [client, selected] : [alternate]);
          export const first = createServerFn().middleware([group]).handler(({ context }) => { globalThis.__forgeSharedValue = false; return context.selected + ":" + marker(first) + ":first"; });
          export const second = createServerFn().middleware([group]).handler(({ context }) => context.selected + ":second");
        `;
        const compiler = Bun.spawn([rustCompiler, "lower-many-v1", "ts", "src/actions.ts"], {
          stdin: new Blob([isolatedSource]),
          stdout: "pipe",
          stderr: "pipe",
        });
        const [code, stdout, stderr] = await Promise.all([
          compiler.exited,
          new Response(compiler.stdout).text(),
          new Response(compiler.stderr).text(),
        ]);
        if (code !== 6) throw new Error(`Unexpected compiler exit ${code}: ${stderr}`);
        expect(code).toBe(6);
        expect(stdout).toBe("");
        expect(stderr).toContain("shared dynamic middleware cannot use runtime imports");
        expect(reads).toEqual([]);
        expect(events).toEqual([]);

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
        const upstreamCompiler = new StartCompiler({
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
        const source = await Bun.file(join(root, "src/actions.ts")).text();
        const id = join(root, "src/actions.ts").replaceAll("\\", "/");
        const caller = await upstreamCompiler.compile({ code: source, id });
        const provider = await upstreamCompiler.compile({
          code: source,
          id: `${id}?tss-serverfn-split`,
        });
        const clientCompiler = new StartCompiler({
          env: "client",
          envName: "client",
          root: root.replaceAll("\\", "/"),
          lookupConfigurations: getLookupConfigurationsForEnv("client", "react"),
          lookupKinds: getLookupKindsForEnv("client"),
          loadModule: async () => {},
          resolveId: async () => null,
          framework: "react",
          providerEnvName: "server",
          mode: "build",
          getKnownServerFns: () => ({}),
        });
        const client = await clientCompiler.compile({ code: source, id });
        expect(caller).not.toBeNull();
        expect(provider).not.toBeNull();
        expect(client).not.toBeNull();
        const callerFile = join(root, "src/upstream-caller.mjs");
        const resolverFile = join(root, "src/upstream-resolver.mjs");
        await Bun.write(callerFile, caller.code);
        await Bun.write(join(root, "src/upstream-provider.mjs"), provider.code);
        await Bun.write(join(root, "src/upstream-client.mjs"), client.code);
        await Bun.write(
          join(root, "src/upstream-browser.mjs"),
          'import { first, second } from "./upstream-client.mjs"; document.getElementById("run").onclick = async () => { const one = await first(); globalThis.__forgeSharedValue = false; const two = await second(); document.querySelector("output").textContent = one + "|" + two; }; document.body.dataset.ready = "true";',
        );
        const serverManifestPath = createRequire(runtimeManifestPath).resolve(
          "@tanstack/start-server-core/package.json",
        );
        await Bun.write(
          join(root, "src/upstream-rpc.mjs"),
          `export { handleServerAction } from ${JSON.stringify(pathToFileURL(join(dirname(serverManifestPath), "dist/esm/server-functions-handler.js")).href)};`,
        );
        await Bun.write(
          resolverFile,
          'export async function getServerFnById(id) { const provider = await import("./upstream-provider.mjs"); if (id === globalThis.__forgeSharedIds[0]) return provider.first_createServerFn_handler; if (id === globalThis.__forgeSharedIds[1]) return provider.second_createServerFn_handler; throw new Error("unknown server function"); }',
        );
        const upstreamBuild = await Bun.build({
          entrypoints: [callerFile, join(root, "src/upstream-rpc.mjs")],
          outdir: join(root, "upstream"),
          target: "bun",
          splitting: true,
          plugins: [
            {
              name: "cyclic-resolver",
              setup(builder) {
                builder.onResolve({ filter: /^#tanstack-start-server-fn-resolver$/ }, () => ({
                  path: resolverFile,
                }));
                builder.onResolve({ filter: /^\.\/actions$/ }, () => ({ path: callerFile }));
              },
            },
          ],
        });
        expect(upstreamBuild.success).toBe(true);
        const browserBuild = await Bun.build({
          entrypoints: [join(root, "src/upstream-browser.mjs")],
          outdir: join(root, "upstream-browser"),
          target: "browser",
          define: {
            "process.env.NODE_ENV": '"production"',
            "process.env.TSS_SERVER_FN_BASE": '"/upstream-rpc/"',
          },
          plugins: [
            {
              name: "cyclic-browser-context",
              setup(builder) {
                builder.onResolve(
                  { filter: /(?:getStartContextServerOnly|getStartOptions)\.js$/ },
                  ({ path }) => ({ path, namespace: "cyclic-browser" }),
                );
                builder.onLoad({ filter: /.*/, namespace: "cyclic-browser" }, ({ path }) => ({
                  contents: path.includes("getStartOptions")
                    ? "export const getStartOptions = () => window.__TSS_START_OPTIONS__;"
                    : 'export function getStartContextServerOnly() { throw new Error("server-only"); }',
                  loader: "js",
                }));
              },
            },
          ],
        });
        expect(browserBuild.success).toBe(true);
        const forgeBuild = await buildTanStackStart({
          root,
          outdir: "dist",
          rustCompiler,
          serverFunctionModules: ["src/actions.ts"],
        });
        expect(reads).toEqual([]);
        expect(events).toEqual([]);
        expect(executions).toEqual([]);
        expect(await Bun.file(forgeBuild.serverEntry).text()).toContain(
          "private-cyclic-sentinel-marker-829d",
        );
        const upstream = await import(
          pathToFileURL(join(root, "upstream/upstream-caller.js")).href
        );
        Object.defineProperty(globalThis, names[4], {
          configurable: true,
          value: [upstream.first.serverFnMeta.id, upstream.second.serverFnMeta.id],
        });
        const storage = Reflect.get(globalThis, Symbol.for("tanstack-start:start-storage-context"));
        const upstreamResults = await storage.run(
          {
            startOptions: {},
            contextAfterGlobalMiddlewares: {},
            request: new Request("http://localhost/"),
          },
          async () => [await upstream.first(), await upstream.second()],
        );
        const upstreamEvents = events.splice(0);
        expect(upstreamResults).toEqual([
          `private-${choice ? "selected" : "alternate"}:false:first`,
          `private-${choice ? "selected" : "alternate"}:second`,
        ]);
        expect(upstreamEvents).toEqual([
          `selector:${choice}`,
          ...(choice ? ["client:true"] : []),
          "import",
          `selector:${choice}`,
          `${choice ? "selected" : "alternate"}:true`,
          "first",
          "identity:false",
          ...(choice ? ["client:true"] : []),
          `${choice ? "selected" : "alternate"}:true`,
          "second",
        ]);
        reads.length = 0;
        value = choice;
        const { default: handler } = await import(pathToFileURL(forgeBuild.serverEntry).href);
        const response = await handler.fetch(new Request("http://localhost/"));
        expect(response.status).toBe(200);
        expect((await response.text()).replaceAll(/<!--.*?-->/g, "")).toContain(
          upstreamResults.join("|"),
        );
        expect(events).toEqual(upstreamEvents);
        const scripts: string[] = [];
        const privateCode =
          /private-cyclic-sentinel-marker-829d|sentinel\.server|private-selected|private-alternate/;
        for await (const asset of new Bun.Glob("**/*").scan({
          cwd: join(root, "dist/public"),
          onlyFiles: true,
        })) {
          expect(asset).not.toMatch(privateCode);
          expect(await Bun.file(join(root, "dist/public", asset)).text()).not.toMatch(privateCode);
          expect(asset).not.toMatch(/\.map$/i);
          if (asset.endsWith(".js")) scripts.push(asset);
        }
        expect(scripts.length).toBeGreaterThan(0);
        const upstreamBrowser = await Bun.file(
          join(root, "upstream-browser/upstream-browser.js"),
        ).text();
        for await (const asset of new Bun.Glob("**/*").scan({
          cwd: join(root, "upstream-browser"),
          onlyFiles: true,
        })) {
          expect(asset).not.toMatch(privateCode);
          expect(await Bun.file(join(root, "upstream-browser", asset)).text()).not.toMatch(
            privateCode,
          );
          expect(asset).not.toMatch(/\.map$/i);
        }
        const upstreamRpc = await import(
          pathToFileURL(join(root, "upstream/upstream-rpc.js")).href
        );
        const requests: { path: string; method: string; status: number }[] = [];
        const server = Bun.serve({
          hostname: "127.0.0.1",
          port: 0,
          async fetch(request) {
            const url = new URL(request.url);
            if (url.pathname === "/upstream")
              return new Response(
                `<html><head><script>${setup}</script></head><body><button id="run">Run</button><output>waiting</output><script type="module" src="/upstream-browser.js"></script></body></html>`,
                { headers: { "content-type": "text/html" } },
              );
            if (url.pathname === "/upstream-browser.js")
              return new Response(upstreamBrowser, {
                headers: { "content-type": "text/javascript" },
              });
            const result = url.pathname.startsWith("/upstream-rpc/")
              ? await storage.run(
                  { startOptions: {}, contextAfterGlobalMiddlewares: {}, request },
                  () =>
                    upstreamRpc.handleServerAction({
                      request,
                      serverFnId: url.pathname.slice("/upstream-rpc/".length),
                    }),
                )
              : await handler.fetch(request);
            const response =
              result instanceof Response ? result : result.createResponse({ request });
            if (url.pathname.includes("rpc/") || url.pathname.includes("_serverFn"))
              requests.push({
                path: url.pathname,
                method: request.method,
                status: response.status,
              });
            return response;
          },
        });
        try {
          await expectPrivateClientAsset(
            new URL("/upstream-browser.js", server.url),
            upstreamBrowser,
            privateCode,
          );
          for (const asset of scripts)
            await expectPrivateClientAsset(
              new URL(`/${asset.replaceAll("\\", "/")}`, server.url),
              await Bun.file(join(root, "dist/public", asset)).text(),
              privateCode,
            );
          await using browser = new Bun.WebView({
            backend:
              process.platform === "linux"
                ? {
                    type: "chrome",
                    path: "/usr/bin/chromium",
                    argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
                    url: false,
                  }
                : { type: "chrome", url: false },
          });
          const browserRuns: unknown[] = [];
          const serverRuns: unknown[] = [];
          for (const path of ["/upstream", "/"]) {
            events.length = 0;
            await browser.navigate(new URL(path, server.url).href);
            await browser.evaluate(
              'new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.body.dataset.ready === "true") return resolve(true); if (performance.now() > deadline) return reject(new Error("Browser did not initialize")); requestAnimationFrame(check); } check(); })',
            );
            events.length = 0;
            await browser.click("#run");
            await browser.evaluate(
              `new Promise((resolve, reject) => { const deadline = performance.now() + 5000; function check() { if (document.querySelector("output").textContent === ${JSON.stringify(upstreamResults.join("|"))}) return resolve(true); if (performance.now() > deadline) return reject(new Error("Actions did not finish: " + document.querySelector("output").textContent)); requestAnimationFrame(check); } check(); })`,
            );
            browserRuns.push(await browser.evaluate("globalThis.__forgeSharedEvents"));
            serverRuns.push(events.splice(0));
          }
          expect(browserRuns[0]).toEqual([
            `selector:${choice}`,
            ...(choice ? ["client:true", "client:true"] : []),
          ]);
          expect(browserRuns[1]).toEqual(browserRuns[0]);
          expect(serverRuns[0]).toEqual([
            `${choice ? "selected" : "alternate"}:true`,
            "first",
            "identity:false",
            `${choice ? "selected" : "alternate"}:true`,
            "second",
          ]);
          expect(serverRuns[1]).toEqual(serverRuns[0]);
          expect(requests.map(({ path }) => path.startsWith("/upstream-rpc/"))).toEqual([
            true,
            true,
            false,
            false,
          ]);
          expect(requests.map(({ method }) => method)).toEqual(["GET", "GET", "GET", "GET"]);
          expect(requests.map(({ status }) => status)).toEqual([200, 200, 200, 200]);
        } finally {
          await server.stop(true);
        }
        return;
      }
      const result = await buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler,
        serverFunctionModules: ["src/actions.ts"],
      });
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
        await using browser = new Bun.WebView({
          backend:
            process.platform === "linux"
              ? {
                  type: "chrome",
                  path: "/usr/bin/chromium",
                  argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
                  url: false,
                }
              : { type: "chrome", url: false },
        });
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
        await using browser = new Bun.WebView({
          backend:
            process.platform === "linux"
              ? {
                  type: "chrome",
                  path: "/usr/bin/chromium",
                  argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
                  url: false,
                }
              : { type: "chrome", url: false },
        });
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
        backend:
          process.platform === "linux"
            ? {
                type: "chrome",
                path: "/usr/bin/chromium",
                argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
                url: false,
              }
            : { type: "chrome", url: false },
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
  } finally {
    names.forEach((name, index) => {
      const descriptor = descriptors[index];
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    });
    await rm(root, { recursive: true, force: true });
  }
}, 30_000);
