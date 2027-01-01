export type ConfigFormat = "ts" | "mts" | "js" | "mjs" | "json" | "jsonc" | "toml";
export type TopologyMode = "monolith" | "microservices";
export type ArtifactTarget = "bundle" | "aot" | "docker" | "both";

export interface HotSwapPolicy {
  inferFromGraph: boolean;
  forceRestart: string[];
  forceHotSwap: string[];
  singletonPatterns: string[];
}

export interface WorkspaceTaskConfig {
  dependsOn?: string[];
  inputs?: string[];
  outputs?: string[];
  cache?: boolean;
  persistent?: boolean;
}

export interface TopologyServiceConfig {
  workspace: string;
  entry: string;
  port?: number;
  transport?: "http2" | "rpc" | "queue" | "in-process";
  artifact?: ArtifactTarget;
}

export interface TopologyConfig {
  mode: TopologyMode;
  artifact: ArtifactTarget;
  services: Record<string, TopologyServiceConfig>;
  deployAdapters?: ("docker" | "standalone")[];
}

export interface TanStackStartFlightConfig {
  /** App-relative module exporting a public, prop-free default server component or named renderFlight function. */
  entry: string;
  /** Optional assertion that an app-relative use client module is reachable from entry. */
  clientBoundary?: string;
  /** Exact document paths mapped to app-relative `use server` module#export targets. */
  nativeForms?: Readonly<Record<string, string>>;
  /** Select upstream shell streaming, buffered stock rendering, or public upstream document-ordered rendering. */
  streaming?: "upstream" | "buffered" | "ordered";
  resources?: {
    timeoutMs?: number;
    maxResponseBytes?: number;
  };
}

export interface ForgeConfig {
  [key: string]: unknown;
  root?: string;
  mode?: "development" | "production";
  envPrefix?: string[];
  plugins?: unknown[];
  reactCompiler?: boolean;
  hotSwap?: Partial<HotSwapPolicy>;
  topology?: TopologyConfig;
  frameworkScripts?: Partial<Record<"dev" | "build" | "start", string>>;
  tanstackStart?: {
    /** Public base path of assets and `public/` files, like upstream's `base`. */
    base?: string;
    /** Router basepath; defaults to `base`. */
    router?: { basepath?: string };
    rustCompiler?: string;
    serverFunctionModules?: readonly string[];
    /** Opt in direct *.functions.ts and *.functions.tsx children of a dedicated src subdirectory. */
    serverFunctionDirectory?: string;
    /** Opt in one public React Flight renderable in production builds. */
    flight?: TanStackStartFlightConfig;
    /** Exact document paths to prerender after a Forge-managed Start production build. */
    prerenderPaths?: readonly string[];
    /** Discover same-origin links and follow redirects from prerendered pages. Defaults to false. */
    prerenderCrawlLinks?: boolean;
    /** Maximum number of prerendered pages, including seeds. Defaults to 1000. */
    prerenderMaxPages?: number;
    /** Maximum redirects per prerendered page. Defaults to 5. */
    prerenderMaxRedirects?: number;
    /** Map generated lazy route IDs to standalone app-relative CSS files under src. */
    routeStylesheets?: Readonly<Record<string, string>>;
    /** Opt in matched-route delivery of verified direct CSS imports in production React Start builds. */
    lazyRouteCss?: boolean;
    autoSplitRouteComponents?: boolean;
  };
  tasks?: Record<string, WorkspaceTaskConfig>;
  server?: {
    html?: string;
    entry?: string;
    host?: string;
    port?: number;
    http2?: boolean;
    tls?: { cert: string; key: string };
  };
  cache?: {
    enabled?: boolean;
    dir?: string;
    remote?: {
      type: "http";
      url: string;
      tokenEnv?: string;
      timeoutMs?: number;
    };
  };
}
