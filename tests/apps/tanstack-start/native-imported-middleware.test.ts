import { expect, spyOn, test } from "bun:test";
import { mkdir, mkdtemp, realpath, rename, rm, symlink } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build.ts";
import { createMiddlewareGraphResolver } from "../../../src/plugins/tanstack-start-middleware.ts";
import {
  lowerRustStartSelector,
  parseRustStartSelectorFrame,
} from "../../../src/plugins/tanstack-start-rust.ts";

test("selector lowering sends source snapshots using the byte-framed compiler contract", async () => {
  const source = "// café\nexport const first = 1;";
  const browser = "export const choose = true;";
  const file = "src/actions.ts";
  const id = Buffer.from(file).toString("base64url");
  const originalSpawn = Bun.spawn.bind(Bun);
  const spawn = spyOn(Bun, "spawn").mockImplementation(
    new Proxy(originalSpawn, {
      apply(_target, _thisArg, args) {
        const [command, options] = args;
        expect(command).toEqual([
          "fake-compiler",
          "lower-selector-v1",
          "ts",
          file,
          "--framework",
          "react",
        ]);
        const script = `const input = await Bun.stdin.text(); if (input !== ${JSON.stringify(`FORGE_START_SELECTOR_LOWER_INPUT 1\n${Buffer.byteLength(source)} ${Buffer.byteLength(browser)}\n${source}${browser}`)}) process.exit(9); const body = "browser" + "ssr"; const fields = ["first", ${JSON.stringify(id)}, "provider", "code"]; process.stdout.write("FORGE_START_LOWER_MANY 1\\n7 3 1\\n" + body + fields.map((field) => Buffer.byteLength(field)).join(" ") + "\\n" + fields.join(""));`;
        return originalSpawn([process.execPath, "--no-env-file", "-e", script], options);
      },
    }),
  );
  try {
    expect(await lowerRustStartSelector("fake-compiler", file, source, browser, "react")).toEqual({
      browser: "browser",
      ssr: "ssr",
      providers: [{ binding: "first", id, exportName: "provider", code: "code" }],
    });
  } finally {
    spawn.mockRestore();
  }
});

test("selector proof frame validates byte spans and exact source slices", () => {
  const source =
    "// café\nimport { enabled as choice } from './selector';\nconst selected = choice;";
  const span = (text: string, start = 0) => {
    const index = source.indexOf(text, start);
    const first = Buffer.byteLength(source.slice(0, index));
    return `${first} ${first + Buffer.byteLength(text)}\n`;
  };
  const frame = `FORGE_START_SELECTOR 1\n10 7 6 1\n${span("import { enabled as choice } from './selector';")}${span("'./selector'")}${span("enabled")}${span("enabled as choice")}${span("choice")}${span("choice", source.indexOf("const selected"))}./selectorenabledchoice`;
  expect(parseRustStartSelectorFrame("src/actions.ts", source, frame)).toMatchObject({
    specifier: "./selector",
    importedName: "enabled",
    binding: "choice",
  });
  for (const invalid of [
    frame.replace("10 7 6 1", "11 7 6 1"),
    frame.replace("./selectorenabledchoice", "./selectorenabledchoicz"),
    frame + "x",
    frame.replace("10 7 6 1", "10 7 6 999999999999999999"),
    frame.replace(span("enabled"), "1 2\n"),
    frame.replace(span("choice", source.indexOf("const selected")), span("choice")),
  ])
    expect(() => parseRustStartSelectorFrame("src/actions.ts", source, invalid)).toThrow();
});

function compilerPath(targetDir: string | null | undefined = process.env.CARGO_TARGET_DIR) {
  return resolve(
    targetDir ?? join(import.meta.dir, "../../../crates/forge-start-compiler/target"),
    "debug",
    `forge-start-compiler${process.platform === "win32" ? ".exe" : ""}`,
  );
}

test("imported middleware compiler selection does not bypass CARGO_TARGET_DIR", async () => {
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

test("browser middleware boolean selector proof accepts only a solitary literal export", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".middleware-selector-proof-"));
  const importer = join(root, "src", "layers.ts");
  const browser = join(root, "src", "browser.ts");
  try {
    await Promise.all([
      Bun.write(
        join(root, "package.json"),
        '{"type":"module","browser":{"./src/selector.ts":"./src/browser.ts"}}',
      ),
      Bun.write(importer, "export {};"),
      Bun.write(join(root, "src", "selector.ts"), 'export const secret = "server";'),
    ]);
    const graph = createMiddlewareGraphResolver({
      root: await realpath(root),
      runtime: "react",
      development: true,
      watched: new Set(),
    });
    for (const value of [true, false]) {
      const source = `export const publicSelector = ${value};`;
      await Bun.write(browser, source);
      expect(await graph.validateBooleanSelector(importer, "./selector.ts")).toMatchObject({
        status: "supported",
        identity: await realpath(browser),
        exportName: "publicSelector",
        value,
        source,
        serverValue: value,
        serverSource: source,
      });
    }
    for (const source of [
      "globalThis.sideEffect(); export const publicSelector = true;",
      'const secret = "private"; export const publicSelector = true;',
      'export const publicSelector = true; export const secret = "private";',
      "const local = true; export { local as publicSelector };",
      'import "./effect"; export const publicSelector = true;',
      'export { publicSelector } from "./other";',
      "export const publicSelector = Boolean(1);",
      "export const publicSelector = true as boolean;",
      "export const publicSelector = true, other = false;",
      "export const publicSelector = true; export default false;",
      "export let publicSelector = true;",
      "export const { [sideEffect()]: publicSelector } = {};",
      '"use client"; export const publicSelector = true;',
      "export const publicSelector = ;",
    ]) {
      await Bun.write(browser, source);
      const result = await graph.validateBooleanSelector(importer, "./selector.ts");
      expect(result.status).toBe("unsupported");
      expect(result).toHaveProperty("diagnostic", expect.stringContaining("Unsupported"));
      expect(result).not.toHaveProperty("resolutionError");
      expect(result).not.toHaveProperty("source");
    }
    await Bun.write(browser, new Uint8Array([0xff]));
    expect((await graph.validateBooleanSelector(importer, "./selector.ts")).status).toBe(
      "unsupported",
    );
    const missing = await graph.validateBooleanSelector(importer, "./missing.ts");
    expect(missing.status).toBe("unsupported");
    expect(missing).toHaveProperty("diagnostic", expect.stringContaining("Unsupported"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("browser selector proof preserves a resolution error without retrying", async () => {
  const graph = createMiddlewareGraphResolver({
    root: import.meta.dir,
    runtime: "react",
    development: false,
    watched: new Set(),
  });
  const resolutionError = new Error("Unsupported middleware path /fixture/server.js");
  const resolver = spyOn(graph, "resolve").mockRejectedValue(resolutionError);
  try {
    expect(await graph.validateBooleanSelector("/fixture/actions.ts", "selector-fixture")).toEqual({
      status: "unsupported",
      diagnostic: "Unsupported browser middleware boolean selector",
      resolutionError,
    });
    expect(resolver).toHaveBeenCalledTimes(1);
  } finally {
    resolver.mockRestore();
  }
});

test.each(["react", "vue", "solid"] as const)(
  "browser selector proof uses the selected %s runtime parser",
  async (runtime) => {
    const root = await mkdtemp(join(tmpdir(), "forge-selector-runtime-"));
    const importer = join(root, "src", "layers.ts");
    const source = "export const selected = true;";
    try {
      const example = runtime === "react" ? "tanstack-start" : `tanstack-start-${runtime}`;
      const exampleRequire = createRequire(join(import.meta.dir, "..", example, "package.json"));
      const runtimeManifest = exampleRequire.resolve(`@tanstack/${runtime}-start/package.json`);
      await Promise.all([
        Bun.write(join(root, "package.json"), '{"type":"module"}'),
        Bun.write(importer, "export {};"),
        Bun.write(join(root, "src", "selector.ts"), source),
        mkdir(join(root, "node_modules", "@tanstack"), { recursive: true }),
      ]);
      await symlink(
        resolve(runtimeManifest, ".."),
        join(root, "node_modules", "@tanstack", `${runtime}-start`),
        "junction",
      );
      if (runtime !== "react") {
        const app = createRequire(join(root, "package.json"));
        expect(() => app.resolve("@tanstack/react-start/package.json")).toThrow();
      }
      const graph = createMiddlewareGraphResolver({
        root: await realpath(root),
        runtime,
        development: true,
        watched: new Set(),
      });
      expect(await graph.validateBooleanSelector(importer, "./selector.ts")).toMatchObject({
        status: "supported",
        identity: await realpath(join(root, "src", "selector.ts")),
        exportName: "selected",
        value: true,
        source,
        serverValue: true,
        serverSource: source,
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

test("browser selector proof watches mapped targets and recovers after invalidation", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".middleware-selector-watch-"));
  const manifest = join(root, "package.json");
  const importer = join(root, "src", "layers.ts");
  const first = join(root, "src", "first.ts");
  const second = join(root, "src", "second.ts");
  const provisional = new Set<string>();
  const watched = new Set<string>();
  try {
    await Promise.all([
      Bun.write(manifest, '{"type":"module","browser":{"./src/selector.ts":"./src/first.ts"}}'),
      Bun.write(importer, "export {};"),
      Bun.write(join(root, "src", "selector.ts"), "export const selected = false;"),
      Bun.write(first, "export const selected = ;"),
      Bun.write(second, "export const selected = false;"),
    ]);
    const graph = createMiddlewareGraphResolver({
      root: await realpath(root),
      runtime: "react",
      development: true,
      provisional,
      watched,
    });
    const canonicalManifest = await realpath(manifest);
    const canonicalFirst = await realpath(first);
    const canonicalSecond = await realpath(second);
    expect((await graph.validateBooleanSelector(importer, "./selector.ts")).status).toBe(
      "unsupported",
    );
    expect(provisional.has(canonicalManifest)).toBe(true);
    expect(provisional.has(canonicalFirst)).toBe(true);
    await Bun.write(first, "export const selected = true;");
    const initial = await graph.validateBooleanSelector(importer, "./selector.ts");
    expect(initial).toMatchObject({
      status: "supported",
      identity: canonicalFirst,
      exportName: "selected",
      value: true,
      source: "export const selected = true;",
      serverValue: false,
      serverSource: "export const selected = false;",
    });
    expect(watched.has(canonicalManifest)).toBe(true);
    expect(watched.has(canonicalFirst)).toBe(true);
    await Bun.write(
      manifest,
      '{"type":"module","browser":{"./src/selector.ts":"./src/second.ts"}}',
    );
    expect(await graph.validateBooleanSelector(importer, "./selector.ts")).toMatchObject({
      status: "supported",
      identity: canonicalSecond,
      exportName: "selected",
      value: false,
      source: "export const selected = false;",
      serverValue: false,
      serverSource: "export const selected = false;",
    });
    expect(watched.has(canonicalSecond)).toBe(true);
    expect(provisional.has(canonicalSecond)).toBe(true);
    await Bun.write(first, "export const selected = false;");
    expect(initial).toHaveProperty("source", "export const selected = true;");
    expect((await graph.validateBooleanSelector(importer, "./missing.ts")).status).toBe(
      "unsupported",
    );
    expect(provisional.has(canonicalManifest)).toBe(true);
    expect(provisional.has(join(await realpath(root), "src", "missing.ts"))).toBe(true);
    await Bun.write(join(root, "src", "missing.ts"), "export const selected = true;");
    expect((await graph.validateBooleanSelector(importer, "./missing.ts")).status).toBe(
      "supported",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("bare browser selector watches its importer manifest and recovers after remapping", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".middleware-bare-selector-watch-"));
  const manifest = join(root, "package.json");
  const importer = join(root, "src", "layers.ts");
  const provisional = new Set<string>();
  const watched = new Set<string>();
  const mapping = (target: string) =>
    JSON.stringify({ type: "module", browser: { "selector-watch-fixture": target } });
  try {
    await Promise.all([
      Bun.write(manifest, mapping("./node_modules/selector-first-fixture/index.ts")),
      Bun.write(importer, "export {};"),
      Bun.write(
        join(root, "node_modules", "selector-watch-fixture", "package.json"),
        '{"main":"./index.js"}',
      ),
      Bun.write(
        join(root, "node_modules", "selector-watch-fixture", "index.js"),
        "export const selected = false;",
      ),
      Bun.write(
        join(root, "node_modules", "selector-first-fixture", "package.json"),
        '{"main":"./index.ts"}',
      ),
      Bun.write(
        join(root, "node_modules", "selector-first-fixture", "index.ts"),
        "export const selected = true;",
      ),
      Bun.write(
        join(root, "node_modules", "selector-second-fixture", "package.json"),
        '{"main":"./index.ts"}',
      ),
      Bun.write(
        join(root, "node_modules", "selector-second-fixture", "index.ts"),
        "export const selected = false;",
      ),
    ]);
    const graph = createMiddlewareGraphResolver({
      root: await realpath(root),
      runtime: "react",
      development: true,
      provisional,
      watched,
    });
    const canonicalManifest = await realpath(manifest);
    expect((await graph.resolve(importer, "selector-watch-fixture", true)).resolved).toBe(
      await realpath(join(root, "node_modules", "selector-first-fixture", "index.ts")),
    );
    expect(await graph.validateBooleanSelector(importer, "selector-watch-fixture")).toMatchObject({
      status: "supported",
      identity: await realpath(join(root, "node_modules", "selector-first-fixture", "index.ts")),
      value: true,
    });
    expect(watched.has(canonicalManifest)).toBe(true);
    expect(provisional.has(canonicalManifest)).toBe(true);
    await Bun.write(manifest, mapping("./node_modules/selector-missing-fixture/index.ts"));
    const failedProvisional = new Set<string>();
    const failed = createMiddlewareGraphResolver({
      root: await realpath(root),
      runtime: "react",
      development: true,
      provisional: failedProvisional,
      watched: new Set(),
    });
    expect((await failed.validateBooleanSelector(importer, "selector-watch-fixture")).status).toBe(
      "unsupported",
    );
    expect(failedProvisional.has(canonicalManifest)).toBe(true);
    await Bun.write(manifest, mapping("./node_modules/selector-second-fixture/index.ts"));
    expect(await graph.validateBooleanSelector(importer, "selector-watch-fixture")).toMatchObject({
      status: "supported",
      identity: await realpath(join(root, "node_modules", "selector-second-fixture", "index.ts")),
      value: false,
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("bare browser selector manifest watches stay within the canonical boundary", async () => {
  const workspace = await mkdtemp(join(import.meta.dir, ".middleware-bare-selector-boundary-"));
  const root = join(workspace, "app");
  const outside = join(workspace, "outside");
  const provisional = new Set<string>();
  const watched = new Set<string>();
  try {
    await Promise.all([
      Bun.write(join(root, "package.json"), '{"type":"module"}'),
      Bun.write(join(outside, "package.json"), '{"type":"module"}'),
      Bun.write(join(outside, "layers.ts"), "export {};"),
    ]);
    await symlink(outside, join(root, "escape"), "junction");
    const graph = createMiddlewareGraphResolver({
      root: await realpath(root),
      runtime: "react",
      development: true,
      provisional,
      watched,
    });
    await expect(
      graph.resolve(join(root, "escape", "layers.ts"), "missing-selector", true),
    ).rejects.toThrow();
    expect(provisional.has(await realpath(join(outside, "package.json")))).toBe(false);
    expect(watched.has(await realpath(join(outside, "package.json")))).toBe(false);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test("dev rebuilds bare browser selector mappings and recovers from a failed build", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".middleware-bare-selector-dev-"));
  const plugin = join(import.meta.dir, "../../../src/plugins/tanstack-start.ts").replaceAll(
    "\\",
    "/",
  );
  const manifest = join(root, "package.json");
  const mapping = (target: string) =>
    JSON.stringify({
      type: "module",
      browser: { "selector-dev-fixture": `./node_modules/${target}/index.ts` },
    });
  let child: ReturnType<typeof Bun.spawn<"ignore", "pipe", "inherit">> | undefined;
  let socket: WebSocket | undefined;
  try {
    await Promise.all(
      Object.entries({
        [manifest]: mapping("selector-first-fixture"),
        [join(root, "forge.config.ts")]:
          `import { tanstackStartPlugin } from ${JSON.stringify(plugin)}; export default { plugins: [tanstackStartPlugin], server: { port: 0 }, tanstackStart: { rustCompiler: ${JSON.stringify(compilerPath())}, serverFunctionModules: ["src/actions.ts"] } };`,
        [join(root, "src/router.ts")]:
          'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
        [join(root, "src/routes/__root.tsx")]:
          'import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <html><head/><body><Outlet/><Scripts/></body></html> });',
        [join(root, "src/routes/index.tsx")]:
          'import { createFileRoute } from "@tanstack/react-router"; import { first, second } from "../actions"; export const Route = createFileRoute("/")({ loader: async () => [await first(), await second()], component: () => <p>{Route.useLoaderData().join("|")}</p> });',
        [join(root, "src/actions.ts")]:
          'import { createServerFn, createMiddleware } from "@tanstack/react-start"; import { choose } from "selector-dev-fixture"; const client = createMiddleware({ type: "function" }).client(({ next }) => next({ sendContext: { trace: "client:" } })).server(({ context, next }) => next({ context: { trace: context.trace ?? "" } })); const group = createMiddleware({ type: "function" }).middleware(choose ? [client] : []); export const first = createServerFn().middleware([group]).handler(({ context }) => (context.trace ?? "") + "first"); export const second = createServerFn().middleware([group]).handler(({ context }) => (context.trace ?? "") + "second");',
        [join(root, "node_modules/selector-dev-fixture/package.json")]: '{"main":"./index.ts"}',
        [join(root, "node_modules/selector-dev-fixture/index.ts")]: "export const choose = true;",
        [join(root, "node_modules/selector-first-fixture/package.json")]: '{"main":"./index.ts"}',
        [join(root, "node_modules/selector-first-fixture/index.ts")]: "export const choose = true;",
        [join(root, "node_modules/selector-second-fixture/package.json")]: '{"main":"./index.ts"}',
        [join(root, "node_modules/selector-second-fixture/index.ts")]:
          "export const choose = false;",
      }).map(([file, source]) => Bun.write(file, source)),
    );
    child = Bun.spawn(
      [process.execPath, "--no-install", join(import.meta.dir, "../../../bin/forge.ts"), "dev"],
      {
        cwd: root,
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
    const client = async () => {
      const response = await fetch(url);
      expect(response.status).toBe(200);
      const html = await response.text();
      const path = html.match(/src="(\/_forge\/start\/client-[\w-]+\.js)"/)?.[1];
      expect(path).toBeDefined();
      return await (await fetch(new URL(path!, url))).text();
    };
    const before = await client();
    const endpoint = new URL("/_hmr", url);
    endpoint.protocol = "ws:";
    const connection = (socket = new WebSocket(endpoint));
    await new Promise<void>((resolve, reject) => {
      connection.addEventListener("open", () => resolve(), { once: true, signal: deadline });
      deadline.addEventListener("abort", () => reject(deadline.reason), { once: true });
    });
    const change = async (target: string, type: "error" | "update") => {
      const event = new Promise<MessageEvent>((resolve) =>
        connection.addEventListener("message", resolve, { once: true, signal: deadline }),
      );
      await Bun.write(manifest, mapping(target));
      const message = await Promise.race([
        event,
        Bun.sleep(5000).then(() => {
          throw new Error(`Timed out waiting for selector ${type}`);
        }),
      ]);
      expect(JSON.parse(message.data).type).toBe(type);
    };
    await change("selector-missing-fixture", "error");
    expect(await client()).toBe(before);
    await change("selector-second-fixture", "update");
    expect(await client()).not.toBe(before);
  } finally {
    socket?.close();
    child?.kill();
    await child?.exited;
    await rm(root, { recursive: true, force: true });
  }
}, 100_000);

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
  "keeps unprovable dynamic import %s in imported server middleware out of the browser",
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
      await buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler: compilerPath(),
        serverFunctionModules: ["src/actions.ts"],
      });
      let client = "";
      for await (const asset of new Bun.Glob("**/*.js").scan(join(root, "dist/public")))
        client += await Bun.file(join(root, "dist/public", asset)).text();
      expect(client).not.toBe("");
      expect(client).not.toContain("private-action");
      expect(client).not.toContain(expression);
    } finally {
      await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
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
      const rustCompiler = compilerPath();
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
        await using browser = new Bun.WebView({
          backend:
            process.platform === "linux"
              ? {
                  type: "chrome",
                  path: "/usr/bin/chromium",
                  argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
                }
              : "chrome",
        });
        await browser.navigate(server.url.href);
        for (let attempt = 0; attempt < 30; attempt++) {
          if (await browser.evaluate("Array.isArray(globalThis.middlewareOrder)")) break;
          await Bun.sleep(50);
        }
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
      console.log(`PRESERVED_FIXTURE=${root}`);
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
  const rustCompiler = compilerPath();
  const plugin = join(import.meta.dir, "../../../src/plugins/tanstack-start.ts").replaceAll(
    "\\",
    "/",
  );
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
      [process.execPath, "--no-install", join(import.meta.dir, "../../../bin/forge.ts"), "dev"],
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
    browser = new Bun.WebView({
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
      try {
        await waitFor(`document.querySelector("output")?.textContent === ${JSON.stringify(value)}`);
      } catch (cause) {
        const actual = await view.evaluate('document.querySelector("output")?.textContent');
        throw new Error(
          `Expected middleware result ${JSON.stringify(value)}, got ${JSON.stringify(actual)}`,
          { cause },
        );
      }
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
          rustCompiler: compilerPath(),
          serverFunctionModules: ["src/actions.ts"],
          provisionalMiddlewareFiles,
        }),
      ).rejects.toThrow("imports a source file outside the app");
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
        rustCompiler: compilerPath(),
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
      await using browser = new Bun.WebView({
        backend:
          process.platform === "linux"
            ? {
                type: "chrome",
                path: "/usr/bin/chromium",
                argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
              }
            : "chrome",
      });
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
    error: "Detected cycle while resolving",
  },
  {
    name: "mutable middleware",
    layers: `export { guard as layer } from "./middleware";`,
    middleware: `import { createMiddleware } from "@tanstack/react-start";
      export let guard = createMiddleware({ type: "function" }).client(({ next }) => next());
      guard = createMiddleware({ type: "function" }).client(({ next }) => next());`,
    error: undefined,
  },
  {
    name: "opaque middleware factory",
    layers: `export { guard as layer } from "./middleware";`,
    middleware: `import { createMiddleware } from "@tanstack/react-start";
      const makeGuard = () => createMiddleware({ type: "function" }).client(({ next }) => next());
      export const guard = makeGuard();`,
    error: undefined,
  },
  {
    name: "reentrant opaque middleware graph",
    layers: `export { guard as layer } from "./middleware";`,
    middleware: `import { createMiddleware } from "@tanstack/react-start";
      export const guard = createMiddleware({ type: "function" }).middleware([guard]).client(({ next }) => next());`,
    error: undefined,
  },
  {
    name: "server-only opaque private import graph without browser mapping",
    layers: `export { guard as layer } from "./middleware";`,
    middleware: `import { createMiddleware } from "@tanstack/react-start";
      import { privateValue } from "./private.server";
      export const guard = createMiddleware({ type: "function" })
        .server(({ next }) => next({ context: { value: privateValue() } }));`,
    error: undefined,
  },
  {
    name: "dynamic ambiguous opaque barrel reexports",
    layers: `export * from "./middleware"; export * from "./other";`,
    middleware: `import { createMiddleware } from "@tanstack/react-start";
      export const layer = createMiddleware({ type: "function" }).client(({ next }) => next());`,
    error: "Ambiguous import",
  },
  {
    name: "duplicate middleware references",
    layers: `export { guard as layer } from "./middleware";`,
    middleware: `import { createMiddleware } from "@tanstack/react-start";
      export const guard = createMiddleware({ type: "function" }).client(({ next }) => next());`,
    actionLayers: "layer, layer",
    error: undefined,
  },
])(
  "handles imported middleware with $name safely",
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
      let rejection: unknown;
      try {
        await buildTanStackStart({
          root,
          outdir: "dist",
          rustCompiler: compilerPath(),
          serverFunctionModules: ["src/actions.ts"],
        });
      } catch (caught) {
        rejection = caught;
      }
      if (error === undefined) {
        expect(rejection).toBeUndefined();
        let client = "";
        for await (const asset of new Bun.Glob("**/*.js").scan(join(root, "dist/public")))
          client += await Bun.file(join(root, "dist/public", asset)).text();
        expect(client).not.toContain("private-action");
        expect(client).not.toContain("private-server-import-graph");
        return;
      }
      expect(rejection).toBeInstanceOf(Error);
      expect((rejection as Error).message).toContain(error);
      expect((rejection as Error).message).not.toContain("private.server");
      expect((rejection as Error).message).not.toContain("private-leaf.server");
      expect(await Bun.file(join(root, "dist/server.mjs")).exists()).toBe(false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  15_000,
);
