import type { BuildConfig, BuildOutput, BunPlugin } from "bun";
import { dirname, extname, isAbsolute, resolve } from "node:path";

import type { ForgePluginHost } from "../core/plugin-host.ts";

export interface ForgeBuildOptions {
  entrypoints: string[];
  outdir: string;
  target?: "bun" | "browser" | "node";
  development?: boolean;
  splitting?: boolean;
  dts?: boolean;
  metafile?: boolean;
  write?: boolean;
  root?: string;
  pluginHost?: ForgePluginHost;
}

function compilerBridge(host: ForgePluginHost, root: string): BunPlugin {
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
        const contents = await host.runTransform(path, source);
        if (loaded === null && contents === source) return undefined;
        return { contents, loader, resolveDir: dirname(path) };
      });
    },
  };
}

export async function buildProject(options: ForgeBuildOptions): Promise<BuildOutput> {
  return Bun.build({
    entrypoints: options.entrypoints,
    outdir: options.write === false ? undefined : options.outdir,
    target: options.target ?? "bun",
    development: options.development ?? false,
    splitting: options.splitting ?? false,
    dts: options.dts,
    metafile: options.metafile,
    plugins: options.pluginHost
      ? [compilerBridge(options.pluginHost, options.root ?? process.cwd())]
      : undefined,
  } satisfies BuildConfig);
}
