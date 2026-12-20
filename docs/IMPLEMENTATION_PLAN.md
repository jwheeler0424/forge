# Forge Implementation Plan (v1.0)

**Tracks:** `@designersimage/forge`
**Architecture Ref:** `ARCHITECTURE_SPEC.md`
**Rule:** Each phase requires passing its **Exit Test Gate** before advancing.

---

## Phase 0: Repository Skeleton & Toolchain Bootstrap
**Goal:** Zero-dependency Bun v1.5 package with TypeScript 7.1 peer setup and CLI entrypoint.

- [ ] Initialize monorepo workspace (`package.json`, `tsconfig.json` targeting `es2026`, `bunfig.toml`).
- [ ] Configure `packages/forge/package.json` with **0** `dependencies` and optional `peerDependencies: { "typescript": ">=7.1.0" }`.
- [ ] Scaffold `bin/forge.ts` command dispatcher (`dev`, `build`, `start`, `run`, `check`, `graph`).
- [ ] Implement `src/core/context.ts` (structured logger, env loader, FS helpers, cache pointer).
- [ ] Implement `src/core/ts-bridge.ts` (dynamic import of `typescript/sync`, `typescript/ast` when present; graceful fallback to `bun check`).
- [ ] **Exit Gate 0:** `bun test` runs green; `forge --version` exits `0`; `package.json` audit confirms zero runtime deps.

---

## Phase 1: Config Discovery, Zero-Dep Parsers & Workspace Merging
**Goal:** Load root, `.config/forge.*`, and per-workspace configs across all 7 formats.

- [ ] Implement `src/config/parsers.ts`:
  - [ ] Native Bun dynamic import for `.ts`, `.mts`, `.js`, `.mjs`.
  - [ ] Native `JSON.parse` for `.json`.
  - [ ] Zero-dependency `.jsonc` parser (strips line/block comments + trailing commas).
  - [ ] Zero-dependency `.toml` parser (tables, nested keys, arrays, strings, numbers, booleans).
- [ ] Implement `src/config/loader.ts` enforcing precedence: `--config` -> root `forge.config.*` -> `.config/forge.*` -> workspace overrides.
- [ ] Implement `src/config/merger.ts` (deterministic deep merge for arrays, plugins, tasks, `hotSwap`, `topology`).
- [ ] Implement `src/config/schema.ts` runtime validator with clear file/key error messages.
- [ ] **Exit Gate 1:** Unit tests cover all 7 formats, `.config/` discovery, workspace override merging, and malformed config error reporting.

---

## Phase 2: Dual-Surface Plugin Host & Boundary Guard
**Goal:** Clean native Bun plugin API + auto-detected Vite compatibility + client/server bleed guard.

- [ ] Implement `src/core/plugin-host.ts` with `pre`/`normal`/`post` phase ordering and async hook pipelining.
- [ ] Implement hook auto-detection (distinguishes native `on*` hooks from Vite hooks with zero wrapper).
- [ ] Implement `src/core/vite-adapter.ts` mapping:
  - [ ] `config` / `configResolved` -> `onConfig`
  - [ ] `resolveId` / `load` / `transform` -> `onResolve` / `onLoad` / `onTransform`
  - [ ] `configureServer` -> `onDevServer`
  - [ ] `handleHotUpdate` -> `onHotUpdate`
- [ ] Implement `src/core/boundary-guard.ts` enforcing `'use client'`, `'use server'`, `*.client.*`, `*.server.*`, and plugin-declared `boundaries()`.
- [ ] **Exit Gate 2:** Both a native Forge plugin and an unmodified Vite plugin execute in the same pipeline; importing a `serverOnly` module from a `clientOnly` module triggers a deterministic boundary error.

---

## Phase 3: Module Graph & Smart Hot-Swap vs. Restart Engine
**Goal:** Infer hot-swap safety from import-graph reachability and execute atomic swaps or graceful restarts.

- [ ] Implement `src/graph/module-graph.ts` (tracks `client`, `ssr`, `rsc`, `server` edges and reverse-dependency closures).
- [ ] Implement `src/graph/singleton-analyzer.ts`:
  - [ ] Detect `singletonPatterns`, config/env changes, native addons, and plugin `restartOnChange`.
  - [ ] Run reverse-import reachability classification from changed files.
  - [ ] Apply config overrides (`forceRestart`, `forceHotSwap`).
- [ ] Implement `src/dev/hot-swap.ts` (versioned generation registry allowing in-flight requests to drain safely).
- [ ] Implement `src/dev/restarter.ts` (graceful `Bun.serve()` restart preserving WebSocket HMR connections).
- [ ] Implement `src/dev/hmr-hub.ts` (WebSocket client updates, CSS injection, error overlay).
- [ ] Implement `src/dev/server.ts` (HTTP/2 dev server integrating plugin `onRequest` middleware and file watcher).
- [ ] **Exit Gate 3:** Integration test proves pure route/loader edits hot-swap without PID restart and preserve in-flight requests; editing a DB singleton or `forge.config.ts` triggers a clean full restart.

---

## Phase 4: Workspace DAG, Local Cache & Topology Compiler
**Goal:** Turborepo-parity task orchestration + configurable monolith vs. microservice builds.

- [ ] Implement `src/graph/workspace-dag.ts` (workspace discovery, cycle detection, topological execution pool).
- [ ] Implement `src/build/cache.ts` (SHA-256 content-addressed local cache using `Bun.CryptoHasher`, `.forge/cache/` restore/save, plus stubbed v2 remote interface types).
- [ ] Implement `src/build/bundler.ts` wrapping `Bun.build()` for client, SSR, RSC, and library (`--dts`) outputs.
- [ ] Implement `src/build/topology-compiler.ts`:
  - [ ] `monolith` mode: emit unified `Bun.serve()` router entrypoint with in-process service dispatch.
  - [ ] `microservices` mode: emit per-service entrypoints + `topology.manifest.json` preserving configured transports (`http2`, `rpc`, `queue`).
- [ ] Implement `src/build/artifacts.ts` (JS bundle, `bun compile --aot` binary, and `both` modes).
- [ ] Implement deployment adapters: `src/adapters/deploy/docker.ts` and `src/adapters/deploy/standalone.ts`.
- [ ] **Exit Gate 4:** Sample 3-service monorepo builds in both `monolith` and `microservices` modes; second identical `forge run build` hits 100% local cache; Docker adapter emits valid multi-stage `Dockerfile` and `compose.yaml`.

---

## Phase 5: First-Party Framework & Router Plugins (v1)
**Goal:** Full auto-detecting framework plugins with boundary declarations and hot-swap support.

- [ ] Implement shared primitive `src/plugins/rsc.ts` (flight serialization, React 19 streaming HTML, directive boundary checks).
- [ ] Implement `src/plugins/tanstack-router.ts` (auto-detect, virtual route tree, loader hot-swap).
- [ ] Implement `src/plugins/tanstack-start.ts` (auto-detect, SSR streaming, `createServerFn` boundary guard, hot-swap).
- [ ] Implement `src/plugins/react-router.ts` (auto-detect `react-router.config.*`, loaders/actions, SSR streaming).
- [ ] Implement `src/plugins/waku.ts` (auto-detect `waku.config.*`, RSC entry & flight streaming).
- [ ] Implement `src/plugins/nextjs.ts` (auto-detect `next.config.*`, App Router, RSC, Server Actions, API routes, middleware, SSR streaming).
- [ ] **Exit Gate 5:** End-to-end fixture suite boots dev server, hot-swaps a route/component, catches client/server bleed, and completes a production build for all 5 framework plugins.

---

## Phase 6: Hardening, Benchmarks & v1.0 Release Prep
**Goal:** Production readiness, documentation, and regression gates.

- [ ] Benchmark cold start, incremental HMR latency, hot-swap duration, and cold/warm DAG build times against baseline Vite + Turborepo fixtures.
- [ ] Fuzz-test `.jsonc`/`.toml` parsers and circular workspace dependency detection.
- [ ] Write quickstart guides and plugin authoring docs (native + Vite-compat examples).
- [ ] **Exit Gate 6:** Full CI matrix green on Windows 11 and Linux with zero runtime dependencies verified.