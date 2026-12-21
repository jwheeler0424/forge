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
  frameworkScripts?: Partial<Record<"dev" | "build" | "start", string>>;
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
```

Unknown extension keys are allowed, but known fields are validated.

## Server

```ts
server: {
  entry: "src/server.ts",
  host: "127.0.0.1",
  port: 3000,
  http2: false,
}
```

The current development server uses HTTP/1.1 and WebSocket HMR. Configure `http2` only for future/explicit topology-adapter integration, not as a current guarantee of HTTP/2 dev WebSockets.

`entry` resolves from the project directory and must default-export either a request handler or an object with a `fetch(request)` method. The module must not start its own server. This serves native Bun applications; it does not compile framework source or hot-reload the entry.

For a browser-only app, set `server.html` to its HTML entry instead of `server.entry`. `forge dev` serves plugin-built output from memory and emits rebuild results on `/_hmr`. `forge build` writes browser output to `dist/`. Automatic browser refresh and paired browser/server builds are not wired up yet.

## React Compiler

Set `reactCompiler: true` in your Forge config to opt into Oxc's [experimental React Compiler](https://oxc.rs/docs/guide/usage/transformer/react-compiler.html) for React 19. Install `oxc-transform-react` as a development dependency in the app. Forge does not install it or require it when the option is omitted or `false`.

```ts
export default {
  reactCompiler: true,
  server: { html: "index.html" },
};
```

Forge compiles application JS, JSX, TS, and TSX before JSX lowering in native browser and monolith builds, and in both browser and SSR bundles for native TanStack Start. It does not transform dependency source, generated server-function modules, or plugin-loaded virtual modules. Microservices builds, delegated framework scripts, and direct, unbundled `server.entry` development use their existing pipeline instead.

## Framework Scripts

```json
{
  "frameworkScripts": {
    "dev": "app:dev",
    "build": "app:build",
    "start": "app:start"
  }
}
```

Each value names an existing script in the app's `package.json`. With that mapping, Forge runs the script from the app directory, forwards command arguments, and returns its exit code. Keep the framework's compiler and configuration in place, and do not point the scripts back to Forge. Map `start` only if the framework provides a standalone start command. See the [framework compatibility matrix](./FRAMEWORK_PARITY.md).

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
