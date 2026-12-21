import type { BuildConfig, BuildOutput } from "bun";

export interface ForgeBuildOptions {
  entrypoints: string[];
  outdir: string;
  target?: "bun" | "browser" | "node";
  development?: boolean;
  splitting?: boolean;
  dts?: boolean;
  metafile?: boolean;
}

export async function buildProject(options: ForgeBuildOptions): Promise<BuildOutput> {
  return Bun.build({
    entrypoints: options.entrypoints,
    outdir: options.outdir,
    target: options.target ?? "bun",
    development: options.development ?? false,
    splitting: options.splitting ?? false,
    dts: options.dts,
    metafile: options.metafile,
  } satisfies BuildConfig);
}
