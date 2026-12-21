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
    rustCompiler?: string;
    serverFunctionModules?: readonly string[];
    /** Opt in direct *.functions.ts and *.functions.tsx children of a dedicated src subdirectory. */
    serverFunctionDirectory?: string;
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
  };
}
