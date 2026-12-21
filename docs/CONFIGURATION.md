# Configuration Reference

## Precedence

Highest to lowest:

1. `--config <path>`
2. Root `forge.config.*`
3. `.config/forge.*`
4. Per-workspace config

Workspace overrides are merged onto the root configuration.

## Supported Formats

| Format        | Behavior                  |
| ------------- | ------------------------- |
| `.ts`, `.mts` | Bun dynamic import        |
| `.js`, `.mjs` | Bun dynamic import        |
| `.json`       | Native JSON               |
| `.jsonc`      | Comments, trailing commas |
| `.toml`       | Bun TOML parser           |

## `ForgeConfig`

```ts
interface ForgeConfig {
  root?: string;
  mode?: "development" | "production";
  envPrefix?: string[];
  plugins?: unknown[];
  hotSwap?: Partial<HotSwapPolicy>;
  topology?: TopologyConfig;
  tasks?: Record<string, WorkspaceTaskConfig>;
  server?: {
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
```

Unknown extension keys are allowed, but known fields are validated.

## Server

```ts
server: {
  host: "127.0.0.1",
  port: 3000,
  http2: false,
}
```

The current development server uses HTTP/1.1 and WebSocket HMR. Configure `http2` only for future/explicit topology-adapter integration, not as a current guarantee of HTTP/2 dev WebSockets.

## Hot Swap

```ts
hotSwap: {
  inferFromGraph: true,
  forceRestart: ["src/db/**", "forge.config.ts"],
  forceHotSwap: ["src/routes/**"],
  singletonPatterns: ["pool", "db", "client", "server"],
}
```

Restart is conservative. Config, package, environment, Bunfig, singleton reachability, and cross-service contract changes should restart rather than hot-swap.

## Tasks

```ts
tasks: {
  build: {
    dependsOn: ["^build"],
    inputs: ["src/**", "package.json"],
    outputs: ["dist/**"],
    cache: true,
    persistent: false,
  },
}
```

## Topology

```ts
topology: {
  mode: "monolith",
  artifact: "bundle",
  services: {
    api: {
      workspace: "apps/api",
      entry: "src/index.ts",
      port: 4000,
      transport: "in-process",
      artifact: "bundle",
    },
  },
}
```

## Cache

```ts
cache: {
  enabled: true,
  dir: ".forge/cache",
}
```

Cache keys include task name, sorted input content hashes, environment values, and Bun version.

## Schema Errors

Errors include file and key context:

```text
forge.config.json: server.port: expected a non-negative integer
```
