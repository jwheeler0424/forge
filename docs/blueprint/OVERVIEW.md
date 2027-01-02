# Forge Platform Overview

**Concept:** one Bun-native toolchain with a Rust kernel and distinct, connected module, route, package, task and topology graphs ([CONCEPT.md](./CONCEPT.md)). Their evidence can share storage; unknown external inputs are never assumed complete.

**Shape:** layered engines with published contracts; frameworks arrive as adapters and plugins ([ARCHITECTURE.md](./ARCHITECTURE.md)).

**Direction:** an independent complete toolchain, informed by Vite and Turborepo rather than reproducing them. Forge-owned workflow contracts define acceptance; compatibility is separately scoped. [IMPLEMENTATION_PLAN.md](../../IMPLEMENTATION_PLAN.md) owns execution and progress.

## Engines

| Engine                                     | Owns                                                              | Rust / TS | First phase                            |
| ------------------------------------------ | ----------------------------------------------------------------- | --------- | -------------------------------------- |
| [system](./engines/system/OVERVIEW.md)     | CLI, config, diagnostics, paths, store, processes, kernel loading | both      | 1                                      |
| [plugin](./engines/plugin/OVERVIEW.md)     | Hooks, ordering, filters, virtual modules                         | TS        | minimal bridge 2; full host 3          |
| [adapter](./engines/adapter/OVERVIEW.md)   | Capability contracts, detection, peers, conformance kits          | TS        | 3                                      |
| [compiler](./engines/compiler/OVERVIEW.md) | Parse, analyze, transform, source maps                            | Rust      | 2                                      |
| [graph](./engines/graph/OVERVIEW.md)       | Resolution, module graph, boundaries, invalidation                | Rust      | 2                                      |
| [css](./engines/css/OVERVIEW.md)           | CSS syntax, graph, modules, frameworks, validation, output        | both      | 5                                      |
| [assets](./engines/assets/OVERVIEW.md)     | Files, HTML entries, workers, Wasm, public dir                    | both      | 5                                      |
| [routing](./engines/routing/OVERVIEW.md)   | Route IR, dialects, validation, codegen                           | both      | 7                                      |
| [render](./engines/render/OVERVIEW.md)     | SSR, streaming, prerender, RSC and server-function contracts      | TS        | 9                                      |
| [react](./engines/react/OVERVIEW.md)       | JSX, Refresh, Compiler, SSR and RSC integration                   | both      | 7                                      |
| [vue](./engines/vue/OVERVIEW.md)           | SFC pipeline, HMR, SSR                                            | TS        | 12                                     |
| [solid](./engines/solid/OVERVIEW.md)       | Solid JSX, refresh, SSR                                           | TS        | 12                                     |
| [dev](./engines/dev/OVERVIEW.md)           | Server, HMR, module runner, watch                                 | TS        | 5                                      |
| [build](./engines/build/OVERVIEW.md)       | Link, manifests, publish, preview, deploy                         | both      | linker slice 5; full build 6           |
| [topology](./engines/topology/OVERVIEW.md) | Deployment units, composition, activation and rollback contracts  | both      | review 0; integration 6-9; later gates |
| [tasks](./engines/tasks/OVERVIEW.md)       | Workspace graph, hashing, scheduling, cache                       | both      | 4                                      |
| [quality](./engines/quality/OVERVIEW.md)   | Test, lint, format, typecheck orchestration                       | TS        | harness 1; app slices 5/7; full 11     |

## How they combine

- `forge dev` = system + plugin + adapter + graph + compiler + css + assets + dev, plus routing and render for apps that use them.
- `forge build` = the relevant complete production graph, plus build; development may use partial on-demand snapshots.
- `forge run` = system + tasks; builds report observed input evidence back to tasks, with caching disabled when evidence is incomplete.
- Deployment composition = topology + independently qualified releases, routing, assets and adapters; build success alone does not establish distributed compatibility.

## First adapters

`ui-react`, `router-tanstack`, `router-react-router` (Phase 7), `router-hono`, `router-express` (Phase 8), `framework-tanstack-start`, `framework-react-router` (Phase 9).

## Non-negotiables

Zero third-party npm runtime dependencies; framework-free core; shared dev/build semantics, not necessarily identical pipelines; enforced server/client boundary; no support claim without a passing gate.
