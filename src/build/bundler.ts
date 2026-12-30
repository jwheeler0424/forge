import type { BuildConfig, BuildOutput, BunPlugin } from "bun";
import { dirname, extname, isAbsolute, resolve } from "node:path";

import { ForgePluginHost } from "../core/plugin-host.ts";
import { loadReactCompiler } from "./react-compiler.ts";

export interface ForgeBuildOptions {
  entrypoints: string[];
  outdir: string;
  target?: "bun" | "browser" | "node";
  development?: boolean;
  splitting?: boolean;
  publicPath?: string;
  dts?: boolean;
  metafile?: boolean;
  write?: boolean;
  root?: string;
  pluginHost?: ForgePluginHost;
  reactCompiler?: boolean;
}

function compilerBridge(
  host: ForgePluginHost,
  root: string,
  react?: Awaited<ReturnType<typeof loadReactCompiler>>,
): BunPlugin {
  const namespace = "forge-virtual";
  const loaders = new Map([
    [".js", "js"],
    [".mjs", "js"],
    [".cjs", "js"],
    [".jsx", "jsx"],
    [".ts", "ts"],
    [".mts", "ts"],
    [".cts", "ts"],
    [".tsx", "tsx"],
  ] as const);
  type Extension = typeof loaders extends Map<infer Key, unknown> ? Key : never;

  return {
    name: "forge-compiler-bridge",
    setup(builder) {
      const resolveModule = async ({ path, importer }: { path: string; importer: string }) => {
        const resolved = await host.runResolve({ id: path, importer: importer || undefined });
        if (!resolved) return undefined;
        if (resolved.external) return { path: resolved.id, external: true };
        if (isAbsolute(resolved.id)) return { path: resolved.id };
        if (resolved.id.startsWith(".")) {
          return { path: resolve(isAbsolute(importer) ? dirname(importer) : root, resolved.id) };
        }
        return { path: resolved.id, namespace };
      };
      builder.onResolve({ filter: /.*/ }, resolveModule);
      builder.onResolve({ filter: /.*/, namespace }, resolveModule);
      builder.onLoad({ filter: /.*/, namespace }, async ({ path }) => {
        const contents = await host.runLoad(path);
        if (contents === null) throw new Error(`No Forge plugin loaded virtual module: ${path}`);
        return {
          contents: await host.runTransform(path, contents),
          loader: "js",
          resolveDir: root,
        };
      });
      builder.onLoad({ filter: /\.[cm]?[jt]s$|\.[jt]sx$/ }, async ({ path }) => {
        const loader = loaders.get(extname(path) as Extension);
        if (!loader) return undefined;
        const loaded = await host.runLoad(path);
        const source = loaded ?? (await Bun.file(path).text());
        const compiled = loaded === null && react ? await react(path, source) : source;
        const contents = await host.runTransform(path, compiled);
        if (loaded === null && contents === source) return undefined;
        return { contents, loader, resolveDir: dirname(path) };
      });
    },
  };
}

export async function buildProject(options: ForgeBuildOptions): Promise<BuildOutput> {
  const root = options.root ?? process.cwd();
  const react = options.reactCompiler ? await loadReactCompiler(root) : undefined;
  const host = options.pluginHost ?? (react ? new ForgePluginHost() : undefined);
  await host?.runBuildStart(options);
  let result: BuildOutput;
  try {
    result = await Bun.build({
      entrypoints: options.entrypoints,
      outdir: options.write === false ? undefined : options.outdir,
      target: options.target ?? "bun",
      development: options.development ?? false,
      splitting: options.splitting ?? false,
      publicPath: options.publicPath,
      dts: options.dts,
      metafile: options.metafile,
      plugins: host ? [compilerBridge(host, root, react)] : undefined,
    } satisfies BuildConfig);
  } catch (error) {
    await host?.runBuildEnd(error);
    await host?.runCloseBundle();
    throw error;
  }
  await host?.runGenerateBundle(options, result);
  if (options.write !== false) await host?.runWriteBundle(options, result);
  await host?.runBuildEnd(undefined);
  await host?.runCloseBundle();
  return result;
}
