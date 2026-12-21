import type { BuildConfig, BuildOutput, BunPlugin } from "bun";
import { lstat, readdir, realpath } from "node:fs/promises";
import { dirname, isAbsolute, posix, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { ForgePluginHost } from "../core/plugin-host.ts";
import { loadReactCompiler } from "../build/react-compiler.ts";
import {
  createRustStartAnalyzer,
  invokeRustStartCompiler,
  lowerRustStartFunctions,
  type RustServerFunctionCall,
} from "./tanstack-start-rust.ts";
import { tanstackRouterPlugin } from "./tanstack-router.ts";

const namespace = "forge-start";
const clientEntryId = "forge-start:client";
const serverEntryId = "forge-start:server";
const routerId = "#tanstack-router-entry";
const startId = "#tanstack-start-entry";
const adaptersId = "#tanstack-start-plugin-adapters";
const resolverId = "#tanstack-start-server-fn-resolver";
const manifestId = "tanstack-start-manifest:v";
const routeTreeId = "virtual:tanstack-route-tree";
const clientPrefix = "/_forge/start/";
const scriptFile = /\.[cm]?[jt]sx?$/;
const serverModule = /(?:^|[/\\])(?:server(?:[/\\.]|$)|[^/\\]+\.server\.)/;
const unsupportedSource =
  /\b(?:createServerFn|createServerOnlyFn|createClientOnlyFn|createIsomorphicFn)\b|["'`]use server["'`]|(?:\bserver\b|["'`]server["'`]\s*\]?)(?:\s|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*)*:/;
const runtimeHelpers = new Map([
  ["getStartOptions", "() => window.__TSS_START_OPTIONS__"],
  ["getRouterInstance", "() => window.__TSR_ROUTER__"],
  ["getGlobalStartContext", "() => void 0"],
]);

async function selectStartRuntime(root: string) {
  const file = Bun.file(resolve(root, "package.json"));
  const manifest = (await file.exists()) ? await file.json() : {};
  const dependencies = {
    ...manifest.dependencies,
    ...manifest.devDependencies,
    ...manifest.optionalDependencies,
    ...manifest.peerDependencies,
  };
  const candidates = ["react", "vue", "solid"];
  const runtimes = candidates.filter((target) => dependencies[`@tanstack/${target}-start`]);
  if (!runtimes.length) {
    for (const target of candidates) {
      try {
        Bun.resolveSync(`@tanstack/${target}-start/package.json`, root);
        runtimes.push(target);
      } catch {}
    }
  }
  if (runtimes.length > 1) {
    throw new Error(`Forge TanStack Start: ambiguous Start runtimes: ${runtimes.join(", ")}`);
  }
  return runtimes[0] === "solid" ? "solid" : runtimes[0] === "vue" ? "vue" : "react";
}

async function checkRouteTarget(root: string, runtime: "react" | "vue" | "solid") {
  for (const name of ["tsr.config.json", "tsr.config.ts", "tsr.config.js"]) {
    const path = resolve(root, name);
    if (!(await Bun.file(path).exists())) continue;
    let target: unknown;
    if (name.endsWith(".json")) {
      target = (await Bun.file(path).json())?.target;
    } else {
      let result: { target?: unknown } | undefined;
      const child = Bun.spawn(
        [
          process.execPath,
          "--no-install",
          "--no-env-file",
          "--eval",
          "const config = await import(process.argv[1]); process.send({ target: config.default?.target }); process.disconnect();",
          pathToFileURL(path).href,
        ],
        {
          cwd: root,
          stdout: "ignore",
          stderr: "pipe",
          timeout: 10_000,
          ipc(message) {
            result = message;
          },
        },
      );
      const [exit, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
      if (exit !== 0 || !result) {
        throw new Error(`Forge TanStack Start: could not read ${name}: ${stderr.trim()}`);
      }
      target = result.target;
    }
    if ((target === "react" || target === "vue" || target === "solid") && target !== runtime) {
      throw new Error(
        `Forge TanStack Start: router target ${target} conflicts with ${runtime} Start`,
      );
    }
    return;
  }
}

function incompatibleStartRuntime(detail: string, cause?: unknown) {
  return new Error(`Forge TanStack Start: incompatible native server function runtime: ${detail}`, {
    cause,
  });
}

function resolveStartRuntimeExport(specifier: string, from: string) {
  try {
    return Bun.resolveSync(specifier, from);
  } catch (cause) {
    throw incompatibleStartRuntime(`cannot resolve ${specifier} from ${from}`, cause);
  }
}

async function requireStartRuntimePackage(name: string, expected: string, from: string) {
  const path = resolveStartRuntimeExport(`${name}/package.json`, from);
  let manifest: { name?: unknown; version?: unknown } | null;
  try {
    manifest = await Bun.file(path).json();
  } catch (cause) {
    throw incompatibleStartRuntime(`cannot read ${name} metadata at ${path}`, cause);
  }
  if (manifest?.name !== name || manifest.version !== expected) {
    const installed = typeof manifest?.version === "string" ? manifest.version : "unknown version";
    throw incompatibleStartRuntime(`${name} ${installed} at ${path}; expected ${expected}`);
  }
}

async function requireServerCoreClient(entry: string) {
  const from = dirname(entry);
  await requireStartRuntimePackage("@tanstack/start-client-core", "1.170.40", from);
  resolveStartRuntimeExport("@tanstack/start-client-core", from);
  resolveStartRuntimeExport("@tanstack/start-client-core/client-rpc", from);
}

async function requireNativeServerFunctionRuntime(root: string) {
  const start = "@tanstack/react-start";
  await requireStartRuntimePackage(start, "1.170.1", root);
  resolveStartRuntimeExport(`${start}/client`, root);
  const serverEntry = resolveStartRuntimeExport(`${start}/server-entry`, root);
  const server = resolveStartRuntimeExport(`${start}/server`, dirname(serverEntry));
  await requireStartRuntimePackage("@tanstack/react-start-server", "1.167.53", dirname(server));
  const handler = resolveStartRuntimeExport("@tanstack/react-start-server", dirname(server));
  await requireStartRuntimePackage("@tanstack/start-server-core", "1.169.46", dirname(handler));
  const handlerCore = resolveStartRuntimeExport("@tanstack/start-server-core", dirname(handler));
  await requireServerCoreClient(handlerCore);

  const runtimeExports = new Map<string, string>();
  for (const [specifier, name, version, subpath] of [
    [start, "@tanstack/start-client-core", "1.170.40", ""],
    [`${start}/client-rpc`, "@tanstack/start-client-core", "1.170.40", "/client-rpc"],
    [`${start}/ssr-rpc`, "@tanstack/start-server-core", "1.169.46", "/createSsrRpc"],
    [`${start}/server-rpc`, "@tanstack/start-server-core", "1.169.46", "/createServerRpc"],
  ] as const) {
    const entry = resolveStartRuntimeExport(specifier, root);
    const from = dirname(entry);
    await requireStartRuntimePackage(name, version, from);
    const dependency = resolveStartRuntimeExport(`${name}${subpath}`, from);
    if (name === "@tanstack/start-server-core") await requireServerCoreClient(dependency);
    runtimeExports.set(specifier, entry);
  }
  return runtimeExports;
}

function compilerInputs() {
  type Scan = ReturnType<Bun.Transpiler["scan"]>;
  const modules = new Map<string, Scan>();
  return {
    record(file: string, source: string) {
      const loader = file.endsWith("tsx")
        ? "tsx"
        : file.endsWith("jsx")
          ? "jsx"
          : /\.[cm]?ts$/.test(file)
            ? "ts"
            : "js";
      const { imports, exports } = new Bun.Transpiler({ loader }).scan(source);
      modules.set(file.replaceAll("\\", "/"), { imports, exports: exports.sort() });
    },
    snapshot() {
      return [...modules.keys()].sort().map((file) => ({ file, ...modules.get(file)! }));
    },
  };
}

function lowerRuntimeHelper(path: string, source: string, browser: boolean) {
  const name = path.split(/[/\\]/).at(-1)!.slice(0, -3);
  if (
    name === "getStartContextServerOnly" &&
    source.includes("createServerOnlyFn(getStartContext)")
  ) {
    return browser
      ? 'export function getStartContextServerOnly() { throw new Error("TanStack Start context is server-only"); }'
      : 'export { getStartContext as getStartContextServerOnly } from "@tanstack/start-storage-context";';
  }
  const client = runtimeHelpers.get(name);
  const marker = `createIsomorphicFn().client(${client}).server(`;
  if (!client || !source.includes(marker)) {
    throw new Error(`Forge TanStack Start: unsupported installed runtime helper ${name}`);
  }
  if (browser) return `export const ${name} = ${client};`;
  const start = source.indexOf(marker) + marker.length;
  const end = source.indexOf(`);\nexport { ${name} };`, start);
  if (end < 0)
    throw new Error(`Forge TanStack Start: unsupported installed runtime helper ${name}`);
  return `import { getStartContext } from "@tanstack/start-storage-context";\nexport const ${name} = ${source.slice(start, end)};`;
}

type ProviderModule = { contents: string; resolveDir: string };

async function loadSolidCompiler(root: string) {
  let core: string;
  let preset: string;
  try {
    core = Bun.resolveSync("@babel/core", root);
    preset = Bun.resolveSync("babel-preset-solid", root);
  } catch (cause) {
    throw new Error(
      "Forge TanStack Start: Solid requires @babel/core and babel-preset-solid in the app",
      { cause },
    );
  }
  const babel = (await import(pathToFileURL(core).href)) as {
    transformAsync: (source: string, options: object) => Promise<{ code?: string | null } | null>;
  };
  const solid = (await import(pathToFileURL(preset).href)).default;
  return async (path: string, source: string, browser: boolean) => {
    const result = await babel.transformAsync(source, {
      filename: path,
      configFile: false,
      babelrc: false,
      parserOpts: path.endsWith(".tsx") ? { plugins: ["jsx", "typescript"] } : undefined,
      presets: [[solid, { generate: browser ? "dom" : "ssr", hydratable: true }]],
    });
    if (typeof result?.code !== "string")
      throw new Error(`Forge TanStack Start: Solid transform failed for ${path}`);
    return result.code;
  };
}

function nativePlugin(
  root: string,
  router: string,
  runtime: "react" | "vue" | "solid",
  modules: ReadonlyMap<string, string | ProviderModule>,
  browser: boolean,
  inputs?: ReturnType<typeof compilerInputs>,
  inspect?: (file: string, source: string, browser: boolean) => Promise<void>,
  callers?: ReadonlyMap<string, string>,
  react?: Awaited<ReturnType<typeof loadReactCompiler>>,
  lazyRoutes?: Map<string, string>,
  rustCompiler?: string,
  solid?: Awaited<ReturnType<typeof loadSolidCompiler>>,
): BunPlugin {
  const host = new ForgePluginHost();
  host.register(tanstackRouterPlugin);
  return {
    name: "forge-native-tanstack-start",
    setup(builder) {
      const resolveVirtual = ({ path }: { path: string }) => {
        if (path === routerId) return { path: router };
        if (path === routeTreeId || modules.has(path)) return { path, namespace };
        if (path.startsWith("#tanstack-") || path.startsWith("tanstack-start-")) {
          throw new Error(`Forge TanStack Start: unsupported runtime module ${path}`);
        }
        return undefined;
      };
      builder.onResolve({ filter: /.*/ }, resolveVirtual);
      builder.onResolve({ filter: /.*/, namespace }, resolveVirtual);
      builder.onLoad({ filter: /.*/, namespace }, async ({ path }) => {
        if (path === routeTreeId) {
          const route = await host.runResolve({ id: path, importer: router });
          const tree = route && (await host.runLoad(route.id));
          if (!tree) throw new Error("Forge TanStack Start: could not link the app route tree");
          if (runtime !== "react") await checkRouteTarget(root, runtime);
          const contents =
            runtime !== "react"
              ? tree.replace(
                  ' from "@tanstack/react-router";',
                  ` from "@tanstack/${runtime}-router";`,
                )
              : tree;
          if (lazyRoutes) recordLazyRoutes(contents, lazyRoutes);
          return { contents, loader: "js", resolveDir: root };
        }
        const module = modules.get(path)!;
        return {
          contents: typeof module === "string" ? module : module.contents,
          loader: path.startsWith("forge-start:provider:") ? "tsx" : "jsx",
          resolveDir: typeof module === "string" ? root : module.resolveDir,
        };
      });
      builder.onLoad(
        {
          filter:
            /[/\\]start-client-core[/\\]dist[/\\]esm[/\\](?:getStartOptions|getRouterInstance|getGlobalStartContext|getStartContextServerOnly)\.js$/,
        },
        async ({ path }) => ({
          contents: lowerRuntimeHelper(path, await Bun.file(path).text(), browser),
          loader: "js",
          resolveDir: dirname(path),
        }),
      );
      if (solid) {
        builder.onLoad(
          {
            filter:
              /[/\\]node_modules[/\\](?:@tanstack[/\\]solid-router[/\\]dist[/\\]source|@solidjs[/\\]meta[/\\]dist)[/\\].*\.jsx$/,
          },
          async ({ path }) => ({
            contents: await solid(path, await Bun.file(path).text(), browser),
            loader: "js",
            resolveDir: dirname(path),
          }),
        );
      }
      if (browser) {
        builder.onResolve(
          {
            filter:
              /^(?:node:|bun:|@tanstack\/(?:(?:react|vue|solid)-start\/(?:server|rsc|client-only)|start-server-core|(?:react|vue|solid)-start-server|start-storage-context))/,
          },
          ({ path }) => {
            throw new Error(
              `Forge TanStack Start: unsupported or server-only browser import: ${path}`,
            );
          },
        );
      }
      builder.onLoad({ filter: /.*/ }, async ({ path }) => {
        if (/(?:^|[/\\])node_modules[/\\]/.test(path)) return undefined;
        const local = relative(root, path);
        if (isAbsolute(local) || /^\.\.(?:[/\\]|$)/.test(local)) {
          throw new Error(
            `Forge TanStack Start: native build imports a source file outside the app: ${path}`,
          );
        }
        if (browser && serverModule.test(local)) {
          throw new Error(`Forge TanStack Start: server-only file in the browser graph: ${local}`);
        }
        if (scriptFile.test(local)) {
          const caller = callers?.get(local.replaceAll("\\", "/"));
          if (caller !== undefined)
            return { contents: caller, loader: "js", resolveDir: dirname(path) };
          let source = await Bun.file(path).text();
          let transformed = false;
          await inspect?.(local.replaceAll("\\", "/"), source, browser);
          if (
            unsupportedSource.test(source) &&
            rustCompiler &&
            /^src\/routes\/.*\.[jt]sx?$/.test(local.replaceAll("\\", "/"))
          ) {
            const { output, code } = await invokeRustStartCompiler(
              rustCompiler,
              ["route-v1", /\.[jt]sx$/.test(local) ? "tsx" : "ts"],
              { input: source, maxStdoutBytes: 16 * 1024 * 1024 },
            );
            const header = /^FORGE_START_ROUTE 1\n(\d+) (\d+)\n/.exec(output);
            if (code !== 0 || !header)
              throw new Error(`Forge TanStack Start: unsupported file route handler in ${local}`);
            const body = Buffer.from(output.slice(header[0].length));
            const [browserLength, guardLength] = header.slice(1).map(Number);
            if (
              !Number.isSafeInteger(browserLength) ||
              !Number.isSafeInteger(guardLength) ||
              browserLength! + guardLength! !== body.length
            )
              throw new Error(`Invalid Forge Rust route frame for ${local}`);
            const decoder = new TextDecoder("utf-8", { fatal: true });
            const browserSource = decoder.decode(body.subarray(0, browserLength));
            const guard = decoder.decode(body.subarray(browserLength));
            if (unsupportedSource.test(guard))
              throw new Error(
                `Forge TanStack Start: unsupported server or environment transform in ${local}`,
              );
            if (browser) {
              source = browserSource;
              transformed = true;
            } else {
              inputs?.record(local, source);
              const contents = react ? await react(path, source) : source;
              return {
                contents,
                loader: /\.[jt]sx$/.test(local) ? "tsx" : "ts",
                resolveDir: dirname(path),
              };
            }
          }
          if (unsupportedSource.test(source)) {
            throw new Error(
              `Forge TanStack Start: unsupported server or environment transform in ${local}`,
            );
          }
          inputs?.record(local, source);
          if (solid && /\.[jt]sx$/.test(local)) {
            return {
              contents: await solid(path, source, browser),
              loader: local.endsWith(".tsx") ? "ts" : "js",
              resolveDir: dirname(path),
            };
          }
          if (react) {
            const contents = await react(path, source);
            if (contents !== source) return { contents, loader: "js", resolveDir: dirname(path) };
          }
          if (transformed)
            return {
              contents: source,
              loader: /\.[jt]sx$/.test(local) ? "tsx" : "ts",
              resolveDir: dirname(path),
            };
        }
        return undefined;
      });
    },
  };
}

async function bundle(config: BuildConfig) {
  try {
    return await Bun.build(config);
  } catch (error) {
    if (!(error instanceof AggregateError)) throw error;
    throw new Error(
      `Forge TanStack Start (${config.target}):\n${error.errors.map((diagnostic) => String(diagnostic)).join("\n")}`,
      { cause: error },
    );
  }
}

async function findEntry(stem: string) {
  const candidates = [".ts", ".tsx", ".js", ".jsx"].map((extension) => stem + extension);
  const existing = await Promise.all(candidates.map((path) => Bun.file(path).exists()));
  const matches = candidates.filter((_, index) => existing[index]);
  if (matches.length > 1)
    throw new Error(`Forge TanStack Start: ambiguous entry: ${matches.join(", ")}`);
  return matches[0];
}

async function exactStartPath(root: string, canonicalRoot: string, file: string) {
  const path = resolve(root, file);
  const stats = await lstat(path);
  if (stats.isSymbolicLink() || (await realpath(path)) !== resolve(canonicalRoot, file)) {
    throw new Error(`Forge TanStack Start: expected an exact, non-symlink path: ${file}`);
  }
  return stats;
}

async function discoverServerFunctionModules(root: string, canonicalRoot: string, entry: string) {
  const directory = entry.replaceAll("\\", "/");
  if (
    !/^src(?:\/[A-Za-z0-9_-]+)+$/.test(directory) ||
    directory.split("/").includes("node_modules") ||
    serverModule.test(directory)
  ) {
    throw new Error(
      `Forge TanStack Start: expected a dedicated action directory below src: ${entry}`,
    );
  }
  if (!(await exactStartPath(root, canonicalRoot, directory)).isDirectory()) {
    throw new Error(`Forge TanStack Start: expected an action directory: ${entry}`);
  }
  const modules = (await readdir(resolve(root, directory)))
    .filter((name) => name.endsWith(".functions.ts") || name.endsWith(".functions.tsx"))
    .sort()
    .map((name) => `${directory}/${name}`);
  if (!modules.length) {
    throw new Error(`Forge TanStack Start: no .functions.ts or .functions.tsx modules in ${entry}`);
  }
  return modules;
}

function recordLazyRoutes(tree: string, lazyRoutes: Map<string, string>) {
  const routes = /^export const forgeRoutes = (\[.*\]);$/m.exec(tree)?.[1];
  if (!routes) return;
  const ids = JSON.parse(routes) as string[];
  const imports =
    /^(?:const )?route(\d+)(?: = .*?)?\.lazy\(\(\) => import\(("(?:[^"\\]|\\.)*")\)\.then\(\(module\) => module\.Route\)\);$/gm;
  for (const [, index, file] of tree.matchAll(imports)) {
    const id = ids[Number(index)];
    if (id !== undefined && file !== undefined) lazyRoutes.set(id, JSON.parse(file));
  }
}

function browserArtifacts(client: BuildOutput, lazyRoutes: ReadonlyMap<string, string>) {
  const entries = client.outputs.filter(
    (output) => output.kind === "entry-point" && output.path.endsWith(".js"),
  );
  const entry = entries[0];
  if (!entry || entries.length !== 1) {
    throw new Error("Forge TanStack Start: expected exactly one browser JavaScript entry");
  }
  const outputName = (path: string) => path.replaceAll("\\", "/").replace(/^\.\//, "");
  const assets = new Map(
    client.outputs.map((output) => {
      const name = outputName(output.path);
      const css = name.endsWith(".css");
      const script = name.endsWith(".js") && (output === entry || output.kind === "chunk");
      const image = output.kind === "asset" && /\.(png|webp)$/.exec(name)?.[1];
      if ((!css && !script && !image) || !/^[\w-]+\.(?:js|css|png|webp)$/.test(name)) {
        throw new Error(
          `Forge TanStack Start: unsupported browser artifact ${output.path} (${output.kind})`,
        );
      }
      return [
        name,
        {
          output,
          url: `${clientPrefix}${name}`,
          type: css
            ? "text/css; charset=utf-8"
            : image
              ? `image/${image}`
              : "text/javascript; charset=utf-8",
        },
      ] as const;
    }),
  );
  if (assets.size !== client.outputs.length || !client.metafile) {
    throw new Error("Forge TanStack Start: invalid browser artifact graph");
  }
  const graph = new Map(
    Object.entries(client.metafile.outputs).map(([path, metadata]) => [outputName(path), metadata]),
  );
  const entryName = outputName(entry.path);
  const staticScripts = (start: string) => {
    const names = new Set([start]);
    for (const name of names) {
      const metadata = graph.get(name);
      if (!metadata) throw new Error(`Forge TanStack Start: missing browser metadata for ${name}`);
      for (const edge of metadata.imports) {
        if (edge.kind !== "import-statement" || !edge.path.startsWith("./")) continue;
        const target = posix.normalize(edge.path);
        if (target.endsWith(".js") && assets.has(target)) names.add(target);
      }
    }
    return names;
  };
  const preloadNames = staticScripts(entryName);
  const stylesForScripts = (scripts: Iterable<string>) => {
    const styles = new Set<string>();
    for (const name of scripts) {
      const css = graph.get(name)?.cssBundle;
      if (!css) continue;
      const target = outputName(css);
      if (!target.endsWith(".css") || !assets.has(target)) {
        throw new Error(`Forge TanStack Start: missing browser stylesheet ${css} for ${name}`);
      }
      styles.add(target);
    }
    return styles;
  };
  const rootStyles = stylesForScripts(preloadNames);
  const associatedStyles = stylesForScripts(graph.keys());
  for (const name of assets.keys()) {
    if (name.endsWith(".css") && !associatedStyles.has(name)) rootStyles.add(name);
  }
  const chunksByEntry = new Map<string, string>();
  for (const [name, metadata] of graph) {
    if (metadata.entryPoint && name.endsWith(".js") && assets.get(name)?.output.kind === "chunk") {
      chunksByEntry.set(resolve(metadata.entryPoint), name);
    }
  }
  const routePreloads = new Map<string, { preloads: string[]; css: string[] }>();
  for (const [id, file] of lazyRoutes) {
    const chunk = chunksByEntry.get(resolve(file));
    if (!chunk || preloadNames.has(chunk)) continue;
    const scripts = staticScripts(chunk);
    const preloads = [...scripts]
      .filter((name) => !preloadNames.has(name))
      .map((name) => `${clientPrefix}${name}`);
    const css = [...stylesForScripts(scripts)]
      .filter((name) => !rootStyles.has(name))
      .map((name) => `${clientPrefix}${name}`);
    routePreloads.set(id, { preloads, css });
  }
  return {
    assets: [...assets.values()],
    clientUrl: `${clientPrefix}${entryName}`,
    preloads: [...preloadNames].map((name) => `${clientPrefix}${name}`),
    css: [...rootStyles].map((name) => `${clientPrefix}${name}`),
    routePreloads,
  };
}

export async function buildTanStackStart({
  root,
  outdir,
  analyzeServerFunctions = false,
  rustCompiler,
  serverFunctionModules = [],
  serverFunctionDirectory,
  reactCompiler = false,
}: {
  root: string;
  outdir: string;
  analyzeServerFunctions?: boolean;
  rustCompiler?: string;
  serverFunctionModules?: readonly string[];
  serverFunctionDirectory?: string;
  reactCompiler?: boolean;
}) {
  root = resolve(root);
  const runtime = await selectStartRuntime(root);
  if (
    runtime !== "react" &&
    (rustCompiler ||
      reactCompiler ||
      serverFunctionModules.length ||
      serverFunctionDirectory !== undefined)
  ) {
    throw new Error(
      `Forge TanStack Start: ${runtime === "vue" ? "Vue" : "Solid"} does not support Rust or React compiler options`,
    );
  }
  const react = reactCompiler ? await loadReactCompiler(root) : undefined;
  const solid = runtime === "solid" ? await loadSolidCompiler(root) : undefined;
  outdir = resolve(root, outdir);
  const analyze =
    rustCompiler === undefined
      ? undefined
      : await createRustStartAnalyzer(resolve(root, rustCompiler));
  const rustCalls = {
    browser: new Map<string, RustServerFunctionCall[]>(),
    server: new Map<string, RustServerFunctionCall[]>(),
  };
  const inspect =
    analyze &&
    (async (file: string, source: string, browser: boolean) => {
      const calls = await analyze(file, source);
      rustCalls[browser ? "browser" : "server"].set(file, calls);
      if (calls.length > 0)
        throw new Error(
          `Forge TanStack Start: unsupported server or environment transform in ${file}`,
        );
    });
  const inputs = analyzeServerFunctions
    ? { browser: compilerInputs(), server: compilerInputs() }
    : undefined;
  const [router, start, customServer, customClient, appConfig] = await Promise.all(
    ["src/router", "src/start", "src/server", "src/client", "app.config"].map((entry) =>
      findEntry(resolve(root, entry)),
    ),
  );
  if (appConfig)
    throw new Error(`Forge TanStack Start: unsupported framework configuration ${appConfig}`);
  if (!router) {
    throw new Error("Forge TanStack Start: expected src/router to export getRouter");
  }
  const rpc = {
    browser: new Map<string, string>(),
    server: new Map<string, string>(),
    providers: new Map<string, ProviderModule>(),
  };
  const registrations: string[] = [];
  if (serverFunctionModules.length || serverFunctionDirectory !== undefined) {
    if (!rustCompiler || start || customServer) {
      throw new Error(
        "Native Start server functions require rustCompiler and the default Start server and middleware",
      );
    }
    const runtimeExports = await requireNativeServerFunctionRuntime(root);
    const canonicalRoot = await realpath(root);
    const discovered =
      serverFunctionDirectory === undefined
        ? []
        : await discoverServerFunctionModules(root, canonicalRoot, serverFunctionDirectory);
    for (const entry of [...serverFunctionModules, ...discovered]) {
      const path = resolve(root, entry.replaceAll("\\", "/"));
      const file = relative(root, path).replaceAll("\\", "/");
      if (
        !/^src\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+(?:\.functions)?\.tsx?$/.test(file) ||
        file.split("/").includes("node_modules") ||
        rpc.browser.has(file) ||
        !(await exactStartPath(root, canonicalRoot, file)).isFile()
      ) {
        throw new Error(`Invalid or duplicate Start server function module: ${entry}`);
      }
      for (const [specifier, expected] of runtimeExports) {
        const installed = resolveStartRuntimeExport(specifier, dirname(path));
        if (installed !== expected) {
          throw incompatibleStartRuntime(
            `${specifier} resolves to a different installation in ${file}: ${installed}; expected ${expected}`,
          );
        }
      }
      const compiled = await lowerRustStartFunctions(
        resolve(root, rustCompiler),
        file,
        await Bun.file(path).text(),
      );
      rpc.browser.set(file, compiled.browser);
      rpc.server.set(file, compiled.ssr);
      for (const { id, exportName, code } of compiled.providers) {
        const provider = `forge-start:provider:${id}`;
        if (rpc.providers.has(provider)) {
          throw new Error(`Duplicate Start server function provider: ${id}`);
        }
        rpc.providers.set(provider, { contents: code, resolveDir: dirname(path) });
        registrations.push(
          `  [${JSON.stringify(id)}, () => import(${JSON.stringify(provider)}).then(module => module[${JSON.stringify(exportName)}])],`,
        );
      }
    }
  }
  const resolver = registrations.length
    ? `
    const providers = new Map([${registrations.join("\n")}]);
    export async function getServerFnById(id) {
      const load = providers.get(id);
      if (!load) throw new Error("Unknown Start server function");
      return load();
    }
  `
    : 'export function getServerFnById() { throw new Error("Forge TanStack Start: server functions are not supported"); }';
  const shared = new Map([
    [
      startId,
      start
        ? `export { startInstance } from ${JSON.stringify(start)};`
        : "export const startInstance = undefined;",
    ],
    [
      adaptersId,
      "export const hasPluginAdapters = false; export const pluginSerializationAdapters = [];",
    ],
  ]);
  const define = {
    "process.env.NODE_ENV": '"production"',
    "process.env.TSS_ROUTER_BASEPATH": '"/"',
    "process.env.TSS_SERVER_FN_BASE": registrations.length ? '"/_serverFn/"' : "undefined",
  };
  const lazyRoutes = new Map<string, string>();
  const client = await bundle({
    entrypoints: [customClient ?? clientEntryId],
    target: "browser",
    ...(runtime === "solid" && { conditions: ["solid", "browser"] }),
    splitting: true,
    metafile: true,
    loader: { ".png": "file", ".webp": "file" },
    naming: {
      entry: "client-[hash].[ext]",
      chunk: "chunk-[hash].[ext]",
      asset: "asset-[hash].[ext]",
    },
    define,
    plugins: [
      nativePlugin(
        root,
        router,
        runtime,
        customClient
          ? shared
          : new Map([
              ...shared,
              [
                clientEntryId,
                runtime === "vue"
                  ? `
      import { createSSRApp } from "vue";
      import { configureHydrationSuppressions, hydrateStart, StartClient } from "@tanstack/vue-start/client";
      hydrateStart().then(router => {
        const app = createSSRApp(StartClient, { router });
        configureHydrationSuppressions(app, router);
        app.mount("#__app");
      });
    `
                  : runtime === "solid"
                    ? `
      import { createComponent } from "solid-js";
      import { hydrate } from "solid-js/web";
      import { hydrateStart, StartClient } from "@tanstack/solid-start/client";
      hydrateStart().then(router => hydrate(() => createComponent(StartClient, { router }), document));
    `
                    : `
      import { StartClient } from "@tanstack/react-start/client";
      import { hydrateRoot } from "react-dom/client";
      hydrateRoot(document, <StartClient />);
    `,
              ],
            ]),
        true,
        inputs?.browser,
        inspect,
        rpc.browser,
        react,
        lazyRoutes,
        rustCompiler && resolve(root, rustCompiler),
        solid,
      ),
    ],
  });
  const { assets, clientUrl, preloads, css, routePreloads } = browserArtifacts(client, lazyRoutes);
  const manifest = {
    routes: {
      ...Object.fromEntries(routePreloads),
      __root__: {
        preloads,
        scripts: [{ attrs: { type: "module", src: clientUrl } }],
        css,
      },
    },
  };
  const server = await bundle({
    entrypoints: [serverEntryId],
    target: "bun",
    ...(runtime === "solid" && { conditions: ["solid", "node"] }),
    loader: { ".css": "empty" },
    define: {
      ...define,
      "process.env.TSS_DEV_SERVER": "false",
    },
    plugins: [
      nativePlugin(
        root,
        router,
        runtime,
        new Map<string, string | ProviderModule>([
          ...shared,
          ...rpc.providers,
          [manifestId, `export const tsrStartManifest = () => (${JSON.stringify(manifest)});`],
          [resolverId, resolver],
          [
            serverEntryId,
            `
        import handler from ${JSON.stringify(customServer ?? `@tanstack/${runtime}-start/server-entry`)};
        if (typeof handler?.fetch !== "function") throw new Error("Forge TanStack Start: server entry must export a default fetch handler");
        const assets = new Map(${JSON.stringify(assets.map(({ url, type }) => [url, type]))});
        export default { fetch(request, ...options) {
          const path = new URL(request.url).pathname;
          const type = assets.get(path);
          if (type && (request.method === "GET" || request.method === "HEAD")) {
            const file = Bun.file(new URL("./public" + path, import.meta.url));
            return new Response(request.method === "HEAD" ? null : file, {
              headers: { "content-type": type, "cache-control": "public, max-age=31536000, immutable" },
            });
          }
          if (path.startsWith(${JSON.stringify(clientPrefix)})) return new Response(null, { status: 404 });
          return handler.fetch(request, ...options);
        } };
      `,
          ],
        ]),
        false,
        inputs?.server,
        inspect,
        rpc.server,
        react,
        undefined,
        rustCompiler && resolve(root, rustCompiler),
        solid,
      ),
    ],
  });
  const serverAsset = server.outputs[0];
  if (!serverAsset || serverAsset.kind !== "entry-point" || server.outputs.length !== 1) {
    throw new Error("Forge TanStack Start: expected one server JavaScript asset");
  }
  const serverEntry = resolve(outdir, "server.mjs");
  const clientEntry = resolve(outdir, "public", clientUrl.slice(1));
  await Promise.all(
    assets.map(({ output, url }) => Bun.write(resolve(outdir, "public", url.slice(1)), output)),
  );
  await Bun.write(serverEntry, serverAsset);
  return {
    serverEntry,
    clientEntry,
    clientUrl,
    ...(inspect && {
      rustAnalysis: {
        browser: Object.fromEntries([...rustCalls.browser].sort()),
        server: Object.fromEntries([...rustCalls.server].sort()),
      },
    }),
    ...(inputs && {
      serverFunctionInputs: {
        browser: inputs.browser.snapshot(),
        server: inputs.server.snapshot(),
      },
    }),
  };
}
