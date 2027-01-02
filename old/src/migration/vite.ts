import type { ForgeConfig } from "../config/types.ts";

export interface ViteMigrationInput {
  server?: {
    host?: string;
    port?: number;
    https?: boolean | object;
  };
  plugins?: unknown[];
  build?: {
    outDir?: string;
    sourcemap?: boolean | "inline" | "hidden";
  };
  resolve?: unknown;
  define?: unknown;
  envPrefix?: string | string[];
}

export function convertViteConfig(input: ViteMigrationInput): ForgeConfig {
  const server = input.server
    ? {
        host: input.server.host,
        port: input.server.port,
        http2: false,
        tls: undefined,
      }
    : undefined;

  return {
    mode: "development",
    server,
    plugins: input.plugins,
    envPrefix: Array.isArray(input.envPrefix)
      ? input.envPrefix
      : typeof input.envPrefix === "string"
        ? [input.envPrefix]
        : undefined,
    cache: input.build?.outDir ? { enabled: true, dir: input.build.outDir } : undefined,
  };
}
