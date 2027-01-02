# Getting Started

This guide covers installation and the shortest working workflow for Forge 0.7.0.

## Requirements

- Bun 1.5 or newer
- TypeScript 7.1 or newer is optional
- A Bun-compatible workspace package manifest is recommended for `forge run`

Forge has no runtime dependencies.

## Install

Project-local:

```bash
bun add @designersimage/forge
bunx forge --version
```

Global npm package:

```bash
bun add -g @designersimage/forge
forge --version
```

GitHub package:

```bash
bunx github:jwheeler0424/forge --version
bun add -g github:jwheeler0424/forge
```

Pin a branch, tag, or commit:

```bash
bunx github:jwheeler0424/forge#main --version
bunx github:jwheeler0424/forge#v0.7.0 --version
bunx github:jwheeler0424/forge#<commit-sha> --version
```

## Create a Config

Create `forge.config.ts`:

```ts
import type { ForgeConfig } from "@designersimage/forge";

export default {
  mode: "development",
  server: {
    entry: "src/server.ts",
    host: "127.0.0.1",
    port: 3000,
  },
  hotSwap: {
    inferFromGraph: true,
    singletonPatterns: ["pool", "db", "client", "server"],
    forceRestart: ["src/db/**"],
    forceHotSwap: ["src/routes/**"],
  },
  tasks: {
    build: {
      dependsOn: ["^build"],
      outputs: ["dist/**"],
      cache: true,
    },
  },
  cache: {
    enabled: true,
    dir: ".forge/cache",
  },
} satisfies ForgeConfig;
```

## Run

Add the fetch handler shown in the [quick start](./QUICKSTART.md#3-start-development), or map your existing compiler via [framework scripts](./CONFIGURATION.md#framework-scripts).

```bash
forge dev
```

The development server starts HTTP/1.1 and exposes `/_hmr` for WebSocket HMR.

Run a workspace task:

```bash
forge run build
```

Build the configured topology:

```bash
forge build
```

Check types:

```bash
forge check
```

Inspect the workspace graph:

```bash
forge graph
```

Migrate existing configuration:

```bash
forge migrate --from vite --output forge.config.json
forge migrate --from turborepo --output forge.config.json
```

## Next

- [Configuration](./CONFIGURATION.md)
- [CLI](./CLI.md)
- [Plugin Authoring](./PLUGIN_AUTHORING.md)
- [HMR](./HMR.md)
- [Tasks](./TASKS.md)
- [Topology](./TOPOLOGY.md)
- [Reference](./REFERENCE.md)
