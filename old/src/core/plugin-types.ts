import type { ForgeConfig } from "../config/types.ts";

export type PluginPhase = "pre" | "normal" | "post";
export type ModuleBoundary = "client" | "server" | "rsc" | "shared" | "unknown";

export interface BoundaryDeclaration {
  clientOnly?: string[];
  serverOnly?: string[];
  restartOnChange?: string[];
  hotSwapSafe?: string[];
}

export interface ConfigEnv {
  mode?: "development" | "production";
  command?: "dev" | "build";
}

export interface ResolveArgs {
  id: string;
  importer?: string;
}

export interface ResolveResult {
  id: string;
  external?: boolean;
}

export interface ForgePlugin {
  name: string;
  enforce?: PluginPhase;
  detect?: (ctx: { root: string }) => boolean | Promise<boolean>;
  boundaries?: () => BoundaryDeclaration;
  onConfig?: (
    config: ForgeConfig,
    env: ConfigEnv,
  ) => ForgeConfig | void | Promise<ForgeConfig | void>;
  onConfigResolved?: (config: ForgeConfig) => void | Promise<void>;
  onBuildStart?: (options?: unknown) => void | Promise<void>;
  onGenerateBundle?: (options: unknown, bundle: unknown) => void | Promise<void>;
  onWriteBundle?: (options: unknown, bundle: unknown) => void | Promise<void>;
  onBuildEnd?: (error?: unknown) => void | Promise<void>;
  onCloseBundle?: () => void | Promise<void>;
  onTransformIndexHtml?: (html: string) => string | Promise<string>;
  onResolve?: (args: ResolveArgs) => ResolveResult | null | Promise<ResolveResult | null>;
  onLoad?: (args: { id: string }) => unknown;
  onTransform?: (args: { id: string; code: string }) => unknown;
  onGraphUpdate?: (event: unknown) => void | Promise<void>;
  onDevServer?: (server: unknown) => void | (() => void) | Promise<void | (() => void)>;
  onRequest?: (request: Request, ctx: unknown) => Response | null | Promise<Response | null>;
  onHotUpdate?: (
    ctx: unknown,
  ) => "restart" | "hot-swap" | void | Promise<"restart" | "hot-swap" | void>;
}

export interface VitePluginLike {
  name: string;
  enforce?: PluginPhase;
  config?: (
    config: ForgeConfig,
    env: ConfigEnv,
  ) => ForgeConfig | null | void | Promise<ForgeConfig | null | void>;
  configResolved?: (config: ForgeConfig) => void | Promise<void>;
  resolveId?: (
    id: string,
    importer?: string,
  ) => string | ResolveResult | null | Promise<string | ResolveResult | null>;
  load?: (id: string) => string | null | Promise<string | null>;
  transform?: (
    code: string,
    id: string,
  ) => string | { code: string } | null | Promise<string | { code: string } | null>;
  configureServer?: (server: unknown) => void | (() => void) | Promise<void | (() => void)>;
  handleHotUpdate?: (ctx: unknown) => unknown;
  buildStart?: (options?: unknown) => void | Promise<void>;
  buildEnd?: (error?: unknown) => void | Promise<void>;
  closeBundle?: () => void | Promise<void>;
  generateBundle?: (options: unknown, bundle: unknown) => void | Promise<void>;
  writeBundle?: (options: unknown, bundle: unknown) => void | Promise<void>;
  transformIndexHtml?: (html: string) => string | Promise<string>;
  [key: string]: unknown;
}
