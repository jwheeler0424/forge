# Quick Start

## 1. Install Forge

```bash
bun add @designersimage/forge
```

Global CLI:

```bash
bun add -g @designersimage/forge
```

GitHub package:

```bash
bunx github:jwheeler0424/forge --version
bun add github:jwheeler0424/forge
```

## 2. Add a Configuration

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

## 3. Start Development

Add the application handler at `src/server.ts`:

```ts
export default function fetch() {
  return new Response("Hello from Forge");
}
```

```bash
forge dev
```

The server serves the application on HTTP/1.1. For projects that need a framework compiler, configure [framework scripts](./CONFIGURATION.md#framework-scripts) instead.

## 4. Run a Workspace Task

```bash
forge run build
```

For package scripts:

```json
{
  "scripts": {
    "build": "bun build ./src/index.ts --outdir ./dist --target bun"
  }
}
```

## 5. Build

```bash
forge build
```

A topology is required for production service entrypoint generation:

```ts
export default {
  topology: {
    mode: "monolith",
    artifact: "bundle",
    services: {
      app: {
        workspace: ".",
        entry: "src/index.ts",
        transport: "in-process",
        artifact: "bundle",
      },
    },
  },
};
```

## 6. Start Output

```bash
forge start
```

## 7. Check Types and Boundaries

```bash
forge check
```

## 8. Migrate Existing Config

```bash
forge migrate --from vite --output forge.config.json
forge migrate --from turborepo --output forge.config.json
```
