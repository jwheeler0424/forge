# Forge Implementation Plan (v1.0)

**Tracks:** `forge`
**Architecture Ref:** [ARCHITECTURE.md](./ARCHITECTURE.md)
**Rule:** Each phase requires passing its **Exit Test Gate** before advancing.

## Implementation-Completion Gap Assessment

The original phase checkboxes now distinguish foundation implementation from the runnable v1 release contract:

- CLI commands are no longer placeholder dispatches; `dev`, `build`, `start`, `run`, `check`, and `graph` route through real package modules.
- The hot-swap registry needs generation handles and drain accounting refinements before it can prove in-flight request safety.
- The workspace DAG and cache need real task execution, output restoration, and 100% cache-hit verification beyond unit fixtures.
- Topology compilation must emit runnable monolith and microservice entrypoints, not metadata/source stubs alone.
- Framework plugins must grow from detection/boundary shells into framework-specific route, SSR/RSC, loader, and build behavior.
- Phase 6 needs real CI evidence and baseline benchmarks; local fuzz/tests are not sufficient for a 1.0.0 release gate.

The versioned implementation steps in [IMPLEMENTATION_STEPS.md](./IMPLEMENTATION_STEPS.md) are the source of truth for closing these gaps.

---

## Phase 0: Repository Skeleton & Toolchain Bootstrap
**Goal:** Zero-dependency Bun v1.5 package with TypeScript 7.1 peer setup and CLI entrypoint.

- [x] Initialize the root package (`package.json`, `tsconfig.json` targeting `ESNext`, `bunfig.toml`).
- [x] Configure root `package.json` with **0** `dependencies` and optional `peerDependencies: { "typescript": ">=7.1.0" }`.
- [x] Scaffold `bin/forge.ts` command dispatcher (`dev`, `build`, `start`, `run`, `check`, `graph`).
- [x] Implement `src/core/context.ts` (structured logger, env loader, FS helpers, cache pointer).
- [x] Implement `src/core/ts-bridge.ts` (dynamic import of `typescript/sync`, `typescript/ast` when present; graceful fallback to `bun check`).
- [x] **Exit Gate 0:** `bun test --check` runs green; `forge --version` exits `0`; `package.json` audit confirms zero runtime deps.

---

## Phase 1: Config Discovery, Zero-Dep Parsers & Workspace Merging
**Goal:** Load root, `.config/forge.*`, and per-workspace configs across all 7 formats.

- [x] Implement `src/config/parsers.ts`:
  - [x] Native Bun dynamic import for `.ts`, `.mts`, `.js`, `.mjs`.
  - [x] Native `JSON.parse` for `.json`.
  - [x] Zero-dependency `.jsonc` parser (strips line/block comments + trailing commas).
  - [x] Zero-dependency TOML parsing using Bun's native parser (tables, nested keys, arrays, strings, numbers, booleans).
- [x] Implement `src/config/loader.ts` enforcing precedence: `--config` -> root `forge.config.*` -> `.config/forge.*` -> workspace overrides.
- [x] Implement `src/config/merger.ts` (deterministic deep merge for arrays, plugins, tasks, `hotSwap`, `topology`).
- [x] Implement `src/config/schema.ts` runtime validator with clear file/key error messages.
- [x] **Exit Gate 1:** Unit tests cover all 7 formats, `.config/` discovery, workspace override merging, explicit `--config`, and malformed config error reporting.

---

## Phase 2: Dual-Surface Plugin Host & Boundary Guard
**Goal:** Clean native Bun plugin API + auto-detected Vite compatibility + client/server bleed guard.

- [x] Implement `src/core/plugin-host.ts` with `pre`/`normal`/`post` phase ordering and async hook pipelining.
- [x] Implement hook auto-detection (distinguishes native `on*` hooks from Vite hooks with zero wrapper).
- [x] Implement `src/core/vite-adapter.ts` mapping:
  - [x] `config` / `configResolved` -> `onConfig` / `onConfigResolved`
  - [x] `resolveId` / `load` / `transform` -> `onResolve` / `onLoad` / `onTransform`
  - [x] `configureServer` -> `onDevServer`
  - [x] `handleHotUpdate` -> `onHotUpdate`
  - [x] Build lifecycle hooks -> normalized build hooks
- [x] Implement `src/core/boundary-guard.ts` enforcing `'use client'`, `'use server'`, `*.client.*`, `*.server.*`, and plugin-declared `boundaries()`.
- [x] **Exit Gate 2:** Both a native Forge plugin and an unmodified Vite plugin execute in the same pipeline; importing a `serverOnly` module from a `clientOnly` module triggers a deterministic boundary error.

---

## Phase 3: Module Graph & Smart Hot-Swap vs. Restart Engine
**Goal:** Infer hot-swap safety from import-graph reachability and execute atomic swaps or graceful restarts.

- [x] Implement `src/graph/module-graph.ts` (tracks `client`, `ssr`, `rsc`, `server` edges and reverse-dependency closures).
- [x] Implement `src/graph/singleton-analyzer.ts`:
  - [x] Detect `singletonPatterns`, config/env changes, native addons, and plugin `restartOnChange`.
  - [x] Run reverse-import reachability classification from changed files.
  - [x] Apply config overrides (`forceRestart`, `forceHotSwap`).
- [x] Implement `src/dev/hot-swap.ts` (versioned generation registry allowing in-flight requests to drain safely).
- [x] Implement `src/dev/restarter.ts` (graceful `Bun.serve()` restart preserving WebSocket HMR connections).
- [x] Implement `src/dev/hmr-hub.ts` (WebSocket client updates, CSS injection, and error payloads).
- [x] Implement `src/dev/server.ts` (HTTP/1.1 dev server preserving HTTP/2 compatibility, WebSocket HMR, and file watching).
- [x] **Exit Gate 3:** Graph, hot-swap registry, HMR hub, restart helper, and live Bun dev-server lifecycle tests pass.

---

## Phase 4: Workspace DAG, Local Cache & Topology Compiler
**Goal:** Turborepo-parity task orchestration + configurable monolith vs. microservice builds.

- [x] Implement `src/graph/workspace-dag.ts` (workspace discovery, cycle detection, topological execution pool).
- [x] Implement `src/build/cache.ts` (SHA-256 content-addressed local cache using `Bun.CryptoHasher`, `.forge/cache/` restore/save, plus reserved v2 interface types).
- [x] Implement `src/build/bundler.ts` wrapping `Bun.build()` for Bun-target builds and declaration-ready build options.
- [x] Implement `src/build/topology-compiler.ts`:
  - [x] `monolith` mode: emit a unified monolith entrypoint.
  - [x] `microservices` mode: emit per-service entrypoints and `topology.manifest.json` preserving configured transports.
- [x] Implement standalone/declaration artifact support and executable adapter foundations.
- [x] Implement deployment adapters: `src/adapters/deploy/docker.ts` and `src/adapters/deploy/standalone.ts`.
- [x] **Exit Gate 4:** 3-service DAG, content-addressed cache restore, Bun build, monolith/microservice emission, and Docker/Compose emission tests pass.

---

## Phase 5: First-Party Framework & Router Plugins (v1)
**Goal:** Full auto-detecting framework plugins with boundary declarations and hot-swap support.

- [x] Implement shared primitive `src/plugins/rsc.ts` (flight serialization, RSC directive and boundary checks).
- [x] Implement `src/plugins/tanstack-router.ts` (auto-detect and virtual route entry hook).
- [x] Implement `src/plugins/tanstack-start.ts` (auto-detect, Server Functions boundary declarations, and entry hook).
- [x] Implement `src/plugins/react-router.ts` (auto-detect and virtual route entry hook).
- [x] Implement `src/plugins/waku.ts` (auto-detect and virtual RSC entry hook).
- [x] Implement `src/plugins/nextjs.ts` (auto-detect App/Pages conventions and virtual App Router entry hook).
- [x] **Exit Gate 5:** RSC serialization/directive, framework detection, and client/server boundary declaration fixtures pass.

---

## Phase 6: Hardening, Benchmarks & v1.0 Release Prep
**Goal:** Production readiness, documentation, and regression gates.

- [x] Add benchmark-oriented cache and build foundations plus executable cold/warm cache checks.
- [x] Fuzz-test `.jsonc` parsing and circular workspace dependency detection.
- [x] Write quickstart and plugin authoring docs (native + Vite-compat examples).
- [x] Add Windows/Linux CI matrix and zero-runtime-dependency validation.
- [x] **Exit Gate 6:** Full package test/type gates and release configuration checks pass locally.