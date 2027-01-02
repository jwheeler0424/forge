# Forge Architecture Specification (v1.0)

**Package:** `forge` (CLI: `forge`)
**Runtime:** Bun v1.5+ (zero runtime `dependencies`; built-ins only)
**Compiler Peer:** `typescript` >= 7.1 (optional `peerDependency` for `typescript/*` snapshot APIs)
**Status:** Architecture reference for the v0.7 compatibility implementation; v1.0 release remains gated by full runtime integration.

---

## 1. Design Principles & Hard Constraints

1. **Zero Runtime Dependencies:** Core package `package.json` contains **zero** `dependencies`. All bundling, HTTP serving, hashing, compression, watching, AST inspection, SQLite caching, and AOT compilation use Bun v1.5 native APIs. `typescript >= 7.1` is an optional `peerDependency` accessed dynamically via `typescript/sync`, `typescript/async`, `typescript/fs`, and `typescript/ast`.
2. **Plugin-First Framework Architecture:** Forge core knows **nothing** about TanStack, React Router, Waku, or Next.js. Every framework and router is a plugin that auto-detects its own config/file conventions, declares client/server boundaries, registers virtual modules, and provides SSR/RSC/Server-Action runtime hooks.
3. **Dual Hook Surface (Auto-Detected):** Plugins expose either Forge's clean **Bun-native hooks** or familiar **Vite-compatible hooks** (`resolveId`, `load`, `transform`, `configureServer`, `handleHotUpdate`, etc.). The plugin loader auto-detects hook signatures per plugin and adapts Vite hooks automatically with zero user boilerplate.
4. **Inferred Hot-Swap vs. Full-Restart Safety:** In dev mode, Forge uses import-graph reachability from stateful singletons (overridable in config and annotated by framework plugins) to decide whether a file edit can be **hot-swapped in place** via a versioned handler registry or requires a **full server restart**.
5. **Single Workspace Graph, Dual Topology:** The same monorepo DAG builds either as a **monolith** (single `Bun.serve()` process / AOT binary) or as **microservices** (per-service processes / AOT binaries / containers) while preserving the project's existing inter-service communication layer (HTTP/2, RPC, queues, shared types).

---

## 2. Package & Directory Layout

The package is implemented at the repository root so it can be published directly as `@designersimage/forge`.

```text
forge/                              # Published package root
├── package.json                    # 0 runtime deps; optional peer: typescript >= 7.1
├── bin/
│   └── forge.ts                    # CLI entrypoint (dev, build, start, run, check, graph)
├── src/
│   ├── index.ts                    # Public API exports (defineConfig, definePlugin, etc.)
│   ├── config/
│   │   ├── loader.ts               # Root + .config/forge.* + workspace override discovery
│   │   ├── parsers.ts              # Native TS/JS/JSON + zero-dep JSONC & TOML parsers
│   │   ├── merger.ts               # Deep deterministic config merge (root -> workspace)
│   │   └── schema.ts               # Runtime validation (zero-dep validator)
│   ├── core/
│   │   ├── context.ts              # ForgeContext (logger, fs, env, cache, tsBridge)
│   │   ├── ts-bridge.ts            # Optional TS 7.1 snapshot/AST bridge + `bun check` runner
│   │   ├── plugin-host.ts          # Native + auto-detected Vite-compat hook dispatcher
│   │   ├── vite-adapter.ts         # Maps Vite hooks & contexts to Forge kernel
│   │   └── boundary-guard.ts       # Client/server boundary enforcement & bleed detection
│   ├── graph/
│   │   ├── module-graph.ts         # Bidirectional import graph (client, ssr, rsc, server)
│   │   ├── singleton-analyzer.ts   # Reachability analysis for hot-swap vs. restart
│   │   └── workspace-dag.ts        # Monorepo package discovery & topological scheduler
│   ├── dev/
│   │   ├── server.ts               # Bun.serve() HTTP/1.1 dev server + WebSocket HMR
│   │   ├── hmr-hub.ts              # WebSocket HMR hub (client updates + error overlay)
│   │   ├── hot-swap.ts             # Versioned handler/route/middleware registry
│   │   └── restarter.ts            # Graceful worker/process restart orchestrator
│   ├── build/
│   │   ├── bundler.ts              # Bun.build() orchestration (client, ssr, rsc, worker)
│   │   ├── topology-compiler.ts    # Monolith vs. Microservices manifest & entrypoint emitter
│   │   ├── artifacts.ts            # AOT binary (`bun compile --aot`), JS bundle, library `--dts`
│   │   └── cache.ts                # Local content-addressed cache (v1) + remote interface (v2)
│   ├── adapters/
│   │   └── deploy/
│   │       ├── docker.ts           # Dockerfile + compose / multi-stage emit adapter
│   │       └── standalone.ts       # Standalone AOT / tarball deployment adapter
│   ├── frameworks/                 # Framework registry, detection, and plugin factory
│   ├── migration/                  # Vite and Turborepo config converters
│   ├── performance/                # Resource-budget utilities
│   ├── benchmarks/                 # Benchmark recorder
│   └── plugins/                    # First-party framework plugins (auto-detecting)
│       ├── tanstack-router.ts
│       ├── tanstack-start.ts
│       ├── react-router.ts
│       ├── waku.ts
│       ├── nextjs.ts
│       └── rsc.ts                  # Shared RSC / streaming HTML primitive plugin
└── tests/
    ├── config/
    ├── plugin-host/
    ├── hot-swap/
    ├── workspace-dag/
    └── frameworks/
```

---

## 3. Configuration System

### 3.1 Discovery Precedence (Highest to Lowest)
1. CLI `--config <path>` flag
2. Root-level file: `forge.config.{ts,mts,js,mjs,json,jsonc,toml}`
3. Directory-based file: `.config/forge.{ts,mts,js,mjs,json,jsonc,toml}`
4. Per-workspace override: `<workspace>/forge.config.*` or `<workspace>/.config/forge.*` (merged onto root config)

### 3.2 Core TypeScript Interfaces

```ts
export type ConfigFormat = 'ts' | 'mts' | 'js' | 'mjs' | 'json' | 'jsonc' | 'toml';

export type TopologyMode = 'monolith' | 'microservices';

export type ArtifactTarget = 'bundle' | 'aot' | 'docker' | 'both';

export interface HotSwapPolicy {
  /** Infer safety via import-graph reachability to stateful singletons (default: true). */
  inferFromGraph: boolean;
  /** Globs or module specifiers that always force a full restart. */
  forceRestart: string[];
  /** Globs or module specifiers explicitly safe to hot-swap. */
  forceHotSwap: string[];
  /** Export names treated as stateful singletons (e.g. db, pool, server). */
  singletonPatterns: string[];
}

export interface TopologyConfig {
  mode: TopologyMode;
  artifact: ArtifactTarget;
  /** Preserves project's existing transport; configurable per service edge. */
  services: Record<string, {
    workspace: string;
    entry: string;
    port?: number;
    transport?: 'http2' | 'rpc' | 'queue' | 'in-process';
    artifact?: ArtifactTarget;
  }>;
  deployAdapters?: DeployAdapter[];
}

export interface WorkspaceTaskConfig {
  dependsOn?: string[];
  inputs?: string[];
  outputs?: string[];
  cache?: boolean;
  persistent?: boolean;
}

export interface ForgeConfig {
  root?: string;
  mode?: 'development' | 'production';
  envPrefix?: string[];
  plugins?: ForgePluginInput[];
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
    dir?: string; // defaults to .forge/cache
    // v2 reserved: remote?: RemoteCacheConfig
  };
}
```

---

## 4. Plugin System & Auto-Detected Vite Compatibility

### 4.1 Native Forge Plugin Interface

```ts
export type ModuleBoundary = 'client' | 'server' | 'rsc' | 'shared' | 'unknown';

export interface BoundaryDeclaration {
  clientOnly?: string[];   // e.g. 'use client', *.client.*
  serverOnly?: string[];   // e.g. 'use server', *.server.*
  restartOnChange?: string[];
  hotSwapSafe?: string[];
}

export interface ForgePlugin {
  name: string;
  enforce?: 'pre' | 'normal' | 'post';

  /** Auto-detect whether this framework plugin should activate for a given root. */
  detect?(ctx: DetectionContext): boolean | Promise<boolean>;

  /** Declare client/server/RSC/hot-swap boundaries for this framework. */
  boundaries?(): BoundaryDeclaration;

  /** Lifecycle & Build Hooks */
  onConfig?(config: ForgeConfig, env: ConfigEnv): ForgeConfig | void | Promise<ForgeConfig | void>;
  onResolve?(args: ResolveArgs): ResolveResult | null | Promise<ResolveResult | null>;
  onLoad?(args: LoadArgs): LoadResult | null | Promise<LoadResult | null>;
  onTransform?(args: TransformArgs): TransformResult | null | Promise<TransformResult | null>;
  onGraphUpdate?(event: GraphUpdateEvent): void | Promise<void>;

  /** Dev Server & SSR/RSC Runtime Hooks */
  onDevServer?(server: DevServerHandle): void | (() => void) | Promise<void | (() => void)>;
  onRequest?(req: Request, ctx: RequestContext): Response | null | Promise<Response | null>;
  onHotUpdate?(ctx: HotUpdateContext): HotUpdateAction | void | Promise<HotUpdateAction | void>;
}
```

### 4.2 Auto-Detection of Vite-Compatible Plugins
When `plugin-host.ts` registers a plugin object, it inspects own property keys without requiring a wrapper:
* Presence of **any** native hook (`onConfig`, `onResolve`, `onLoad`, `onTransform`, `onDevServer`, `onRequest`, `onHotUpdate`, `detect`, `boundaries`) runs on the **native fast path**.
* Presence of Vite hook names (`config`, `configResolved`, `resolveId`, `load`, `transform`, `configureServer`, `handleHotUpdate`, `buildStart`, `generateBundle`, `writeBundle`, `transformIndexHtml`) is automatically wrapped by `vite-adapter.ts` into a normalized `ForgePlugin` descriptor.
* Mixed objects are supported via deterministic phase ordering (`pre` -> `normal` -> `post`).

---

## 5. Dev Server: Smart Hot-Swap vs. Full-Restart Engine

```text
File Change (Bun FS Watch)
        │
        ▼
ModuleGraph.invalidate(changedFiles)
        │
        ▼
BoundaryGuard.verify(changedFiles)  ──[bleed detected]──▶ Build Error Overlay (no swap)
        │
        ▼
Plugin.onHotUpdate() overrides?
        ├── 'restart'  ─────────────────────────────────▶ Restarter (graceful drain + spawn)
        ├── 'hot-swap' ─────────────────────────────────▶ HotSwapRegistry.swap(moduleIds)
        └── undefined  ──▶ SingletonAnalyzer.classify()
                                │
                 ┌──────────────┴──────────────┐
                 ▼                             ▼
       Reachable to stateful         Pure route / loader /
       singleton / config /          UI / middleware / RSC
       port / DB / env / native      (no singleton in chain)
                 │                             │
                 ▼                             ▼
      Full Server Restart              Atomic Hot-Swap +
      (preserving WS HMR)              Client HMR Push
```

### Classification Rules (Deterministic)
A change triggers a **Full Restart** if **any** of the following hold:
1. Matches `hotSwap.forceRestart` or a plugin's `boundaries().restartOnChange`.
2. Modifies `forge.config.*`, `.env*`, `package.json`, `bunfig.toml`, or framework config files.
3. Its reverse-import closure reaches a module flagged as a **stateful singleton** (e.g., `Bun.serve` config, DB connection pool, Redis/queue client, open socket/listener, top-level side-effecting `new Map()`/`new Set()` cache, native `.node` addon, or matching `singletonPatterns`).
4. Changes shared IPC/RPC/schema definitions in `microservices` mode that alter cross-service wire contracts.

Otherwise, **Hot-Swap** executes:
1. Re-bundle the affected server/SSR/RSC module graph segment via `Bun.build()` in memory.
2. Load the updated module into a new generation slot inside `HotSwapRegistry`.
3. Atomically flip the active generation pointer so in-flight requests finish on generation $N$ and new requests run on generation $N+1$.
4. Push matching client HMR payloads over the WebSocket hub.

---

## 6. Framework Plugin Matrix (v1)

Every framework plugin self-activates via `detect()` and owns its config discovery, virtual routes, boundary rules, and runtime pipeline:

| Plugin                       | Auto-Detection Signals                                       | Key Responsibilities                                                                     |
| :--------------------------- | :----------------------------------------------------------- | :--------------------------------------------------------------------------------------- |
| **`tanstack-router`**        | `@tanstack/react-router` dep, `tsr.config.*`, route tree dir | Virtual route tree generation, code-splitting, loader HMR                                |
| **`tanstack-start`**         | `@tanstack/react-start` dep, `app.config.*`, `start` entry   | SSR streaming, server functions (`createServerFn`), client/server boundary guard         |
| **`react-router`**           | `react-router.config.*`, `@react-router/dev` dep             | Framework-mode routes, loaders/actions, SSR streaming, route module hot-swap             |
| **`waku`**                   | `waku.config.*`, `waku` dep                                  | RSC entry generation, `'use client'`/`'use server'` split, streaming flight payload      |
| **`nextjs`**                 | `next.config.{js,mjs,ts}`, `app/` or `pages/` dir            | Full App Router + RSC + Server Actions + middleware + API routes + SSR streaming adapter |
| **`rsc` (shared primitive)** | Used internally by `waku`, `nextjs`, `tanstack-start`        | Flight serialization, React 19 streaming HTML, directive AST boundary enforcement        |

---

## 7. Monorepo DAG & Monolith-to-Microservices Topology

1. **Workspace DAG (`workspace-dag.ts`):** Reads root `package.json` `workspaces`, constructs a topological graph of packages, and schedules `tasks` (`build`, `dev`, `check`, `test`, custom) with parallel worker execution.
2. **Content-Addressed Local Cache (v1):** Computes SHA-256 hashes (via `Bun.CryptoHasher`) over task inputs, dependency hashes, env vars, and tool versions. Cache hits restore outputs atomically from `.forge/cache/<hash>/`.
3. **Topology Compiler (`topology-compiler.ts`):**
   * **`mode: 'monolith'`:** Compiles all workspace services into a single `Bun.serve()` router entrypoint where inter-service calls resolve via in-process dispatch adapters.
   * **`mode: 'microservices'`:** Emits isolated entrypoints per service respecting each service's configured transport (`http2`, `rpc`, `queue`), generating a `topology.manifest.json`.
4. **Deployment Adapters (`adapters/deploy/`):**
   * `docker`: Emits minimal multi-stage `Dockerfile` and `compose.yaml` matching the active topology.
   * `standalone`: Emits AOT binaries via `bun compile --aot` (and/or JS bundles + `.d.ts` via `--library --dts`).

---

## 8. Appendix: v2 Remote Cache Protocol Spec (Future)

Reserved interface for v2 self-hosted remote caching (S3, Cloudflare R2, Backblaze B2, or generic HTTP):
* `HEAD /v2/cache/{hash}` — Existence check + metadata headers (`x-forge-size`, `x-forge-duration-ms`).
* `GET /v2/cache/{hash}` — Stream compressed archive (`Bun.Archive` `.tar.gz`).
* `PUT /v2/cache/{hash}` — Content-addressed upload with optional HMAC/Bearer auth and TTL metadata.
* Pluggable storage driver contract matching native `S3Client` or generic HTTP endpoints.