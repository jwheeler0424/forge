# Forge (`forge`)

A zero-runtime-dependency build system, dev server, workspace task runner, and topology compiler built on **Bun v1.5+** with optional **TypeScript >= 7.1** snapshot/AST integration.

Forge unifies four core capabilities into a single developer experience:
- **Vite-like dev/build pipeline** with a clean Bun-native plugin API and **auto-detected Vite hook compatibility**.
- **Turborepo-parity workspace DAG** with local content-addressed caching (v1) and a reserved remote-cache protocol (v2).
- **Smart dev-server hot-swapping vs. full restarts**, inferred from import-graph reachability to stateful singletons and plugin-declared client/server boundaries.
- **Single-graph topology switching** between a `monolith` build and `microservices` outputs, with configurable JS bundles, `bun compile --aot` binaries, and Docker/standalone deployment adapters.

---

## Requirements & Package Contract

- **Runtime:** Bun `>= 1.5` (zero entries in `dependencies`; built-in APIs only).
- **TypeScript peer:** Optional `peerDependencies` entry for `typescript >= 7.1` to enable `typescript/sync`, `typescript/async`, `typescript/fs`, and `typescript/ast` bridges alongside `bun check`.
- **CLI binary:** `forge` (`dev`, `build`, `start`, `run`, `check`, `graph`).

---

## Quick Start

```bash
# Start the HTTP/1.1 dev server with HMR hot-swap / restart
forge dev

# Execute workspace DAG tasks with local content-addressed cache
forge run build

# Run production build across the active topology (monolith or microservices)
forge build

# Type & client/server boundary verification
forge check

# Inspect workspace and module dependency graph
forge graph

# Run built output
forge start
```

---

## Configuration Discovery & Precedence

Forge resolves configuration in order from highest to lowest precedence:

1. `--config <path>` CLI flag
2. Root-level `forge.config.{ts,mts,js,mjs,json,jsonc,toml}`
3. Directory-based `.config/forge.{ts,mts,js,mjs,json,jsonc,toml}`
4. Per-workspace overrides (`<workspace>/forge.config.*` or `<workspace>/.config/forge.*`) merged deterministically onto the root config

### Example `forge.config.ts`

```ts
import type { ForgeConfig } from "@designersimage/forge";

export default {
  mode: "development",
  server: {
    host: "127.0.0.1",
    port: 3000,
    http2: true,
  },
  hotSwap: {
    inferFromGraph: true,
    singletonPatterns: ["pool", "db", "client", "server"],
    forceRestart: ["src/db/**"],
    forceHotSwap: ["src/routes/**"],
  },
  topology: {
    mode: "monolith", // or "microservices"
    artifact: "both", // "bundle" | "aot" | "docker" | "both"
    services: {
      web: {
        workspace: "apps/web",
        entry: "src/entry-server.ts",
        transport: "in-process", // "http2" | "rpc" | "queue" | "in-process"
        artifact: "bundle",
      },
      api: {
        workspace: "apps/api",
        entry: "src/index.ts",
        port: 4000,
        transport: "http2",
        artifact: "aot",
      },
    },
  },
  tasks: {
    build: {
      dependsOn: ["^build"],
      outputs: ["dist/**"],
      cache: true,
    },
    check: {
      dependsOn: ["^check"],
      cache: true,
    },
  },
  cache: {
    enabled: true,
    dir: ".forge/cache",
  },
} satisfies ForgeConfig;
```

---

## Plugin System & Auto-Detected Vite Compatibility

Forge core is framework-agnostic. Plugins can author against Forge's **native Bun hooks** (`detect`, `boundaries`, `onConfig`, `onResolve`, `onLoad`, `onTransform`, `onGraphUpdate`, `onDevServer`, `onRequest`, `onHotUpdate`) or supply **Vite-compatible hooks** (`config`, `configResolved`, `resolveId`, `load`, `transform`, `configureServer`, `handleHotUpdate`, `buildStart`, `generateBundle`, `writeBundle`, `transformIndexHtml`).

The plugin host inspects own property keys automatically—no wrapper function is required—and routes Vite hooks through the compatibility adapter with deterministic `pre` → `normal` → `post` phase ordering.

### First-Party Framework Plugins (v1 Targets)

| Plugin                | Auto-Detection Signals                                   | Core Scope                                                                       |
| :-------------------- | :------------------------------------------------------- | :------------------------------------------------------------------------------- |
| **`rsc`**             | Shared internal primitive                                | Flight serialization, React 19 streaming HTML, directive AST boundary checks     |
| **`tanstack-router`** | `@tanstack/react-router`, `tsr.config.*`, route tree dir | Virtual route tree generation, code-splitting, loader HMR                        |
| **`tanstack-start`**  | `@tanstack/react-start`, `app.config.*`, `start` entry   | SSR streaming, server functions (`createServerFn`), client/server boundary guard |
| **`react-router`**    | `react-router.config.*`, `@react-router/dev`             | Framework-mode routes, loaders/actions, SSR streaming, route hot-swap            |
| **`waku`**            | `waku.config.*`, `waku`                                  | RSC entry generation, `'use client'`/`'use server'` split, flight streaming      |
| **`nextjs`**          | `next.config.{js,mjs,ts}`, `app/` or `pages/` dir        | Full App Router, RSC, Server Actions, API routes, middleware, SSR streaming      |

---

## Smart Hot-Swap vs. Full-Restart Engine

On every file change, Forge invalidates the bidirectional module graph, verifies client/server boundary rules (`'use client'`, `'use server'`, `*.client.*`, `*.server.*`, and plugin `boundaries()`), and checks explicit overrides before running reverse-import reachability analysis:

- **Hot-Swap (Atomic):** Pure route, loader, UI, middleware, or RSC edits with no path to a stateful singleton are re-bundled in memory and swapped into a new generation slot in `HotSwapRegistry`. In-flight requests drain cleanly on generation $N$ while new requests execute on generation $N+1$.
- **Full Restart (Graceful):** Config/env/manifest edits, `forceRestart` or plugin `restartOnChange` matches, cross-service wire-contract changes in `microservices` mode, or modules reachable to DB pools, sockets, native `.node` addons, or singleton caches trigger a graceful restart while preserving WebSocket HMR connections.

---

## Monorepo DAG, Topology Switching & Deployment Artifacts

- **Workspace DAG:** Reads root `package.json` `workspaces`, detects cycles, and executes tasks in topological order with parallel workers.
- **Local Cache (v1):** SHA-256 content-addressed caching via `Bun.CryptoHasher` stored under `.forge/cache/`. A self-hosted remote cache protocol (S3/R2/B2/HTTP) is reserved for v2 in [ARCHITECTURE.md](./docs/ARCHITECTURE.md).
- **Topology Compiler:**
  - `mode: "monolith"`: Emits a single `Bun.serve()` router entrypoint where inter-service calls resolve via in-process dispatch adapters.
  - `mode: "microservices"`: Emits isolated entrypoints per service plus `topology.manifest.json`, preserving configured transports (`http2`, `rpc`, `queue`).
- **Deployment Adapters:**
  - `docker`: Generates minimal multi-stage `Dockerfile` and `compose.yaml` matching the active topology.
  - `standalone`: Emits AOT binaries via `bun compile --aot` and/or JS bundles + `.d.ts` via `--library --dts`.

---

## Project Layout

```text
forge/                        # Published @designersimage/forge package
├── package.json              # 0 runtime deps; optional peer: typescript >= 7.1
├── bin/forge.ts              # CLI entrypoint
├── src/
│   ├── config/               # Discovery, zero-dep JSONC/TOML parsers, merger, validator
│   ├── core/                 # Context, TS 7.1 bridge, plugin host, Vite adapter, boundary guard
│   ├── graph/                # Module graph, singleton analyzer, workspace DAG
│   ├── dev/                  # HTTP/2 dev server, HMR hub, hot-swap registry, restarter
│   ├── build/                # Bun.build orchestrator, topology compiler, artifacts, cache
│   ├── adapters/deploy/      # Docker & standalone AOT deployment adapters
│   └── plugins/              # First-party framework & router plugins
├── tests/                    # Package unit and integration tests
├── docs/                     # Architecture and implementation documentation
└── skills/                   # Repository-local agent skills
```

---

## Framework Examples

Runnable and fixture examples cover Vite React, TanStack Router/Start, React Router, Waku, Next.js RSC, Vue/Nuxt, Svelte/SvelteKit, Solid/SolidStart, Astro, Remix, Angular, Qwik/Qwik City, Preact, and Lit under [examples](./examples).

See [FRAMEWORK_PARITY.md](./docs/FRAMEWORK_PARITY.md) for routing, SSR, RSC, and plugin support boundaries.

## Documentation

- [ARCHITECTURE.md](./docs/ARCHITECTURE.md) — System boundaries, TypeScript interfaces, dev-server state machine, plugin matrix, and v2 remote cache protocol.
- [IMPLEMENTATION_PLAN.md](./docs/IMPLEMENTATION_PLAN.md) — Checkbox-tracked v1 implementation plan (Phases 0–6) and exit test gates.