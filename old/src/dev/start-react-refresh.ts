import type { BuildOutput } from "bun";
import { resolve } from "node:path";
import type { HmrReactRefresh } from "./hmr-hub.ts";

const prefix = "/_forge/start/";
const name = (path: string) => path.replaceAll("\\", "/").replace(/^\.\//, "");
const scanner = new Bun.Transpiler({ loader: "tsx" });

export async function startReactRefresh(root: string, flightPrefix?: string) {
  const manifestFile = Bun.file(resolve(root, "package.json"));
  if (!(await manifestFile.exists())) return;
  const manifest = await manifestFile.json();
  if (
    (manifest.devDependencies?.["react-refresh"] ?? manifest.dependencies?.["react-refresh"]) !==
    "0.18.0"
  )
    return;
  const packageDir = resolve(root, "node_modules/react-refresh");
  const installed = Bun.file(resolve(packageDir, "package.json"));
  if (!(await installed.exists()) || (await installed.json()).version !== "0.18.0") return;
  const runtime = resolve(packageDir, "runtime.js");
  const leaves = new Map<string, string>();
  if (!flightPrefix)
    for await (const path of new Bun.Glob("src/**/*.tsx").scan({ cwd: root })) {
      const relative = name(path);
      if (!/^src\/(?!routes\/)(?:[\w-]+\/)*[\w-]+\.tsx$/.test(relative)) continue;
      const file = resolve(root, path);
      const source = await Bun.file(file).text();
      try {
        const { imports, exports } = scanner.scan(source);
        if (
          exports.length === 1 &&
          /^[A-Z]\w*$/.test(exports[0]!) &&
          imports.every(({ path, kind }) => path === "react" && kind === "import-statement")
        ) {
          leaves.set(file, relative);
        }
      } catch {}
    }
  if (!flightPrefix && !leaves.size) return;
  const bootstrap = "forge-start-refresh";
  const build = await Bun.build({
    entrypoints: [bootstrap],
    target: "browser",
    format: "iife",
    naming: flightPrefix ? "refresh.js" : "refresh-[hash].js",
    define: { "process.env.NODE_ENV": '"development"' },
    plugins: [
      {
        name: bootstrap,
        setup(builder) {
          builder.onResolve({ filter: /^forge-start-refresh$/ }, () => ({
            path: bootstrap,
            namespace: bootstrap,
          }));
          builder.onLoad({ filter: /.*/, namespace: bootstrap }, () => ({
            loader: "js",
            contents: flightPrefix
              ? `
          import Refresh from ${JSON.stringify(runtime.replaceAll("\\", "/"))};
          Refresh.injectIntoGlobalHook(globalThis);
          const prefix = ${JSON.stringify(flightPrefix)};
          let pending;
          globalThis.$RefreshSig$ = Refresh.createSignatureFunctionForTransform;
          globalThis.$RefreshReg$ = (type, id) => {
            if (pending) pending.push({ type, id });
            else Refresh.register(type, id);
          };
          globalThis.__forgeStartRefresh = async ({ id, url, flightToken }) => {
            if (pending || !flightToken) return false;
            const pinnedUrl = new URL(url, location.href);
            pinnedUrl.searchParams.set("forge-refresh-from", prefix);
            const family = Refresh.getFamilyByID(id);
            const replace = globalThis.__forgeFlightRefreshBoundary?.(prefix, flightToken, family?.current);
            if (!family || !replace) return false;
            const previous = family.current;
            pending = [];
            try {
              const namespace = await import(pinnedUrl.href);
              const exports = Object.values(namespace);
              const [registration] = pending;
              if (pending.length !== 1 || registration.id !== id || exports.length !== 1 ||
                  exports[0] !== registration.type || registration.type === previous ||
                  !Refresh.isLikelyComponentType(registration.type)) return false;
              Refresh.register(registration.type, id);
              const result = Refresh.performReactRefresh();
              return family.current === registration.type && result?.updatedFamilies.size === 1 &&
                result.updatedFamilies.has(family) && result.staleFamilies.size === 0 &&
                !Refresh.hasUnrecoverableErrors() && replace(namespace);
            } finally {
              pending = undefined;
            }
          };
        `
              : `
        import Refresh from ${JSON.stringify(runtime.replaceAll("\\", "/"))};
        Refresh.injectIntoGlobalHook(globalThis);
        let pending;
        globalThis.$RefreshSig$ = Refresh.createSignatureFunctionForTransform;
        globalThis.$RefreshReg$ = (type, id) => {
          if (pending?.id === id) pending.types.push(type);
          else Refresh.register(type, id);
        };
        globalThis.__forgeStartRefresh = async ({ id, url }) => {
          const family = Refresh.getFamilyByID(id);
          if (!family || pending) return false;
          const previous = family.current;
          const update = pending = { id, types: [] };
          try {
            const exports = Object.values(await import(url));
            const [type] = update.types;
            if (update.types.length !== 1 || exports.length !== 1 || exports[0] !== type ||
                type === previous || !Refresh.isLikelyComponentType(type)) return false;
            Refresh.register(type, id);
            const result = Refresh.performReactRefresh();
            return !!result && result.staleFamilies.size === 0 && result.updatedFamilies.has(family) &&
              !Refresh.hasUnrecoverableErrors();
          } finally {
            pending = undefined;
          }
        };
      `,
          }));
        },
      },
    ],
  });
  const output = build.outputs[0]!;
  const entries = [
    ...leaves.keys(),
    ...["react", "react/jsx-dev-runtime", "react/jsx-runtime"].map((specifier) =>
      Bun.resolveSync(specifier, root),
    ),
  ];
  return {
    leaves,
    entries,
    asset: {
      output,
      url: (flightPrefix ?? prefix) + name(output.path),
      type: "text/javascript; charset=utf-8",
    },
  };
}

export function refreshEntryNames(build: BuildOutput, entries: Iterable<string>): string[] {
  const files = new Set(entries);
  return Object.entries(build.metafile!.outputs).flatMap(([path, meta]) =>
    meta.entryPoint && files.has(resolve(meta.entryPoint)) && path.endsWith(".js")
      ? [name(path)]
      : [],
  );
}

export function startRefreshGraph(build: BuildOutput, leaves: ReadonlyMap<string, string>) {
  const graph = new Map<string, { name: string; output: Blob; imports: string[]; leaf?: string }>();
  const names = new Set(build.outputs.map(({ path }) => name(path)));
  for (const output of build.outputs) {
    const meta = build.metafile!.outputs[output.path];
    if (!meta || meta.imports.some(({ path }) => !names.has(name(path)))) return;
    const inputs = Object.keys(meta.inputs);
    const source = inputs.length === 1 ? leaves.get(resolve(inputs[0]!)) : undefined;
    const key = JSON.stringify([meta.entryPoint, output.kind, inputs.sort()]);
    if (graph.has(key)) return;
    graph.set(key, {
      name: name(output.path),
      output,
      imports: meta.imports.map(({ path }) => name(path)),
      leaf: !meta.cssBundle && output.path.endsWith(".js") ? source : undefined,
    });
  }
  return graph;
}

type Graph = NonNullable<ReturnType<typeof startRefreshGraph>>;
type Generation = { refreshGraph?: Graph; refreshBootstrap?: string };

function boundary(code: string) {
  const match =
    /^((?:import \{\n(?:  \w+,?\n)+\} from "\.\/[\w-]+\.js";\n)+\n\/\/ [^\n]+\n(?:var \w+ = __toESM\(require_(?:react|jsx_dev_runtime|jsx_runtime)\(\), 1\);\n)*)function ([A-Z]\w*)\(\) \{\n(?:  [^\n]*\n)*\}\n(?:var (\w+) = \$RefreshSig\$\(\);\n\3\(\2, ("[\w+/=]+")\);\n)?\$RefreshReg\$\(\2, ("[^"\\]+")\);\n\nexport \{ \2 \};\n?$/.exec(
      code,
    );
  if (match)
    return { preamble: match[1], signature: match[4], id: JSON.parse(match[5]!) as string };
}

export async function ordinaryStartReactUpdate(
  paths: readonly string[],
  before: Generation,
  after: Generation,
): Promise<HmrReactRefresh | undefined> {
  const previous = before.refreshGraph;
  const next = after.refreshGraph;
  if (
    paths.length !== 1 ||
    !previous ||
    !next ||
    !before.refreshBootstrap ||
    before.refreshBootstrap !== after.refreshBootstrap ||
    previous.size !== next.size
  )
    return;
  const replacements = new Map<string, string>();
  const pairs = [];
  for (const [key, old] of previous) {
    const updated = next.get(key);
    if (!updated) return;
    replacements.set(old.name, updated.name);
    pairs.push({ old, updated });
  }
  let patch: HmrReactRefresh | undefined;
  for (const { old, updated } of pairs) {
    const from = old.name;
    const to = updated.name;
    if (from === to) continue;
    if (!from.endsWith(".js") || !to.endsWith(".js")) return;
    const [oldCode, newCode] = await Promise.all([old.output.text(), updated.output.text()]);
    const rewritten = oldCode.replace(/(["'])\.\/([\w-]+\.js)\1/g, (reference, quote, target) =>
      old.imports.includes(target) && replacements.has(target)
        ? `${quote}./${replacements.get(target)}${quote}`
        : reference,
    );
    if (rewritten === newCode) continue;
    if (
      patch ||
      old.leaf !== paths[0] ||
      updated.leaf !== old.leaf ||
      !old.imports.length ||
      JSON.stringify(old.imports) !== JSON.stringify(updated.imports) ||
      old.imports.some((target) => replacements.get(target) !== target)
    )
      return;
    const left = boundary(oldCode);
    const right = boundary(newCode);
    if (
      !left ||
      !right ||
      left.id !== right.id ||
      left.signature !== right.signature ||
      left.preamble !== right.preamble
    )
      return;
    patch = { id: right.id, url: prefix + to };
  }
  return patch;
}
