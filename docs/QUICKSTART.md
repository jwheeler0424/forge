# Forge Quick Start

## Requirements

- Bun 1.5 or newer
- Optional TypeScript 7.1 or newer peer

## Install

```bash
bun add @designersimage/forge
```

## Configure

Create `forge.config.ts`:

```ts
export default {
  mode: "development",
  server: {
    host: "127.0.0.1",
    port: 3000,
    http2: false,
  },
  hotSwap: {
    inferFromGraph: true,
  },
  topology: {
    mode: "monolith",
    artifact: "bundle",
    services: {},
  },
};
```

## Commands

```bash
forge dev
forge build
forge start
forge run build
forge check
forge graph
```

Use `--config <path>` to select an explicit configuration file.
