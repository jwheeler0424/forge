# Forge (`@designersimage/forge`)

Forge is a Bun-native build system, development server, workspace task runner, topology compiler, and deployment tool. Version `0.7.0` combines Vite-style development, Turborepo-style task orchestration, framework-aware boundaries, hot swapping, and monolith/microservice artifact generation in one package.

Forge uses Bun `>= 1.5` APIs and has no runtime dependencies. TypeScript `>= 7.1` is an optional peer for snapshot/AST integration.

## Package Contract

- CLI binary: `forge`
- Commands: `dev`, `build`, `start`, `run`, `check`, `graph`, `migrate`
- Native plugin hooks plus auto-detected Vite-compatible hooks
- HTTP/1.1 development with WebSocket HMR and hot-swap/restart decisions
- Workspace DAG scheduling with content-addressed task caching
- Monolith and microservice topology compilation
- Docker, standalone, bundle, declaration, and AOT artifact adapters

## Install

### From GitHub with bunx

```bash
bunx github:jwheeler0424/forge --version
bunx github:jwheeler0424/forge migrate --from turborepo --output forge.config.json
bunx github:jwheeler0424/forge dev
```

Pin a branch, tag, or commit when reproducibility matters:

```bash
bunx github:jwheeler0424/forge#main --version
bunx github:jwheeler0424/forge#v0.7.0 --version
bunx github:jwheeler0424/forge#<commit-sha> --version
```

GitHub installation runs the package's `forge` executable directly from the repository. For public repositories, no release or npm publication is required. Private repositories must be accessible to the current GitHub credentials/session, and should be tested with `git ls-remote origin` before using `bunx`.

After pushing a `v*` tag, `.github/workflows/release.yml` runs the test/type gates and attaches the packed package tarball to the GitHub release.

### Project-local package

```bash
bun add @designersimage/forge
forge --version
bunx forge --version
```

Or install this repository directly in a project:

```bash
bun add github:jwheeler0424/forge
bunx forge --version
```

### Global package

For a package published to npm:

```bash
bun add -g @designersimage/forge
forge --version
```

For the public GitHub repository:

```bash
bun add -g github:jwheeler0424/forge
forge --version
```

For local development, register the package once and link it globally:

```bash
cd /path/to/forge
bun link

cd /path/to/project
bun link @designersimage/forge
```

`bun link` maps the package to the local Forge checkout, so source edits are immediately available to linked projects. To stop using the link, use `bun unlink @designersimage/forge` in the project.

### npm package fallback

```bash
bun add @designersimage/forge
bunx forge --version
```

## Quick Start

Configure a [native application entry](./old/docs/QUICKSTART.md) or [framework scripts](./old/docs/CONFIGURATION.md#framework-scripts) before starting development.

```bash
# Serve the configured application
forge dev

# Run a task across workspace dependencies
forge run build

# Build the configured topology
forge build

# Run the built entrypoint
forge start

# Type-check and verify client/server boundaries
forge check

# Inspect the workspace graph
forge graph

# Convert existing configuration
forge migrate --from vite --output forge.config.json
forge migrate --from turborepo --output forge.config.json
```

The package scripts are:

```bash
bun run test
bun run test:unit
bun run test:e2e
bun run test:all
bun run build
bun run check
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
    http2: false,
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

## Framework Matrix

Forge registers framework integrations for Vite, TanStack Router, TanStack Start, React Router, Waku, Next.js, Vue, Nuxt, Svelte, SvelteKit, Solid, SolidStart, Astro, Remix, Angular, Qwik, Qwik City, Preact, and Lit.

The shared RSC primitive inspects directive placement, server actions, and server/client imports. Framework plugins consume one route-manifest abstraction and expose native virtual-entry hooks.

See [FRAMEWORK_PARITY.md](./old/docs/FRAMEWORK_PARITY.md) for the support matrix and boundaries.

Universal third-party plugin compatibility remains a future expansion area. The current compatibility layer covers documented Vite hook surfaces and the registered framework set.

---

## Smart Hot-Swap vs. Full-Restart Engine

On every file change, Forge invalidates the bidirectional module graph, verifies client/server boundary rules (`'use client'`, `'use server'`, `*.client.*`, `*.server.*`, and plugin `boundaries()`), and checks explicit overrides before running reverse-import reachability analysis:

- **Hot-Swap (Atomic):** Pure route, loader, UI, middleware, or RSC edits with no path to a stateful singleton are re-bundled in memory and swapped into a new generation slot in `HotSwapRegistry`. In-flight requests drain cleanly on generation $N$ while new requests execute on generation $N+1$.
- **Full Restart (Graceful):** Config/env/manifest edits, `forceRestart` or plugin `restartOnChange` matches, cross-service wire-contract changes in `microservices` mode, or modules reachable to DB pools, sockets, native `.node` addons, or singleton caches trigger a graceful restart while preserving WebSocket HMR connections.

---

## Monorepo DAG, Topology Switching & Deployment Artifacts

- **Workspace DAG:** Reads root `package.json` `workspaces`, detects cycles, and executes tasks in topological order with parallel workers.
- **Local Cache (v1):** SHA-256 content-addressed caching via `Bun.CryptoHasher` stored under `.forge/cache/`. A self-hosted remote cache protocol (S3/R2/B2/HTTP) is reserved for v2 in [ARCHITECTURE.md](./old/docs/ARCHITECTURE.md).
- **Topology Compiler:**
  - `mode: "monolith"`: Emits a single `Bun.serve()` router entrypoint where inter-service calls resolve via in-process dispatch adapters.
  - `mode: "microservices"`: Emits isolated entrypoints per service plus `topology.manifest.json`, preserving configured transports (`http2`, `rpc`, `queue`).
- **Deployment Adapters:**
  - `docker`: Generates minimal multi-stage `Dockerfile` and `compose.yaml` matching the active topology.
  - `standalone`: Emits AOT binaries via `bun compile --aot` and/or JS bundles + `.d.ts` via `--library --dts`.

---

## Project Layout

```text
forge/
├── bin/forge.ts              # Public CLI entrypoint
├── src/                      # Config, plugins, graph, dev, build, framework, and migration APIs
├── tests/                    # Unit, edge, framework, Vite/Turborepo, and release E2E suites
│   └── apps/                 # 19 framework integration fixtures
├── old/docs/                 # Legacy architecture, migration, benchmark, and support documentation
├── package.json              # 0 runtime dependencies; optional TypeScript peer
└── bunfig.toml               # Bun test configuration
```

---

## Framework Examples

The [examples](./tests/apps/README.md) are integration fixtures, not proof that Forge compiles full applications. Use [framework scripts](./old/docs/CONFIGURATION.md#framework-scripts) to keep running your framework's compiler through Forge, or configure `server.entry` to serve a native Bun fetch handler.

See [FRAMEWORK_PARITY.md](./old/docs/FRAMEWORK_PARITY.md) for routing, SSR, RSC, and plugin support boundaries.

## Documentation

- [ARCHITECTURE.md](./old/docs/ARCHITECTURE.md) — System boundaries and package architecture.
- [FRAMEWORK_PARITY.md](./old/docs/FRAMEWORK_PARITY.md) — Framework support matrix and RSC boundaries.
- [QUICKSTART.md](./old/docs/QUICKSTART.md) — Install, configure, and run Forge.
- [PLUGIN_AUTHORING.md](./old/docs/PLUGIN_AUTHORING.md) — Native and Vite-compatible plugin authoring.
- [MIGRATION.md](./old/docs/MIGRATION.md) — Vite and Turborepo migration commands and compatibility.
- [TEST_COVERAGE.md](./old/docs/TEST_COVERAGE.md) — Unit, edge, and E2E coverage.
- [BENCHMARKS.md](./old/docs/BENCHMARKS.md) — Benchmark recorder and reporting rules.
- [GETTING_STARTED.md](./old/docs/GETTING_STARTED.md) — Installation and first build.
- [CLI.md](./old/docs/CLI.md) — Complete CLI command reference.
- [CONFIGURATION.md](./old/docs/CONFIGURATION.md) — Config discovery, formats, and schema.
- [HMR.md](./old/docs/HMR.md) — Watch, hot-swap, restart, and HMR behavior.
- [TASKS.md](./old/docs/TASKS.md) — Workspace DAG, task scheduling, and cache behavior.
- [TOPOLOGY.md](./old/docs/TOPOLOGY.md) — Monolith, microservices, Docker, and standalone artifacts.
- [RSC.md](./old/docs/RSC.md) — React Server Components and Server Actions boundaries.
- [REFERENCE.md](./old/docs/REFERENCE.md) — Public API export reference.
- [TROUBLESHOOTING.md](./old/docs/TROUBLESHOOTING.md) — Common failures and recovery.