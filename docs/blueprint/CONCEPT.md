# Forge Concept

## Problem

A new full-stack TypeScript project assembles a bundler and dev server, a monorepo task runner, a router with its own generator, a CSS pipeline, test, lint, and format tools, and deployment glue. Each has its own configuration, graph, cache, plugin system, and idea of what "client" and "server" mean. The seams are where builds go wrong: stale caches from undeclared inputs, server code leaking into the browser, dev and production behaving differently, and frameworks re-implementing the same route and CSS analysis.

## Concept

Forge is **one toolchain with connected, purpose-specific graphs**.

Forge is an independent, integrated solution, not a replica of Vite or Turborepo. Those systems inspire research and comparison; Forge's own contracts and application workflows determine its design. The objective is a more complete, coherent developer-to-deployment experience, not matching every upstream interface or implementation. Any superiority claim needs measured evidence, and any compatibility claim needs a separately qualified contract. See [D-002](./DECISIONS.md#d-002-independent-product-reference-informed-capabilities--accepted).

- One **module graph**, scoped by environment, drives dev, build, boundaries, CSS, and assets.
- One **route graph** drives matching, types, code splitting, preloading, and server entries.
- A **package graph** models workspace relationships and a separate **task graph** schedules work; module and route snapshots contribute versioned input evidence, not assumed complete knowledge of arbitrary processes.
- A **topology graph** composes independently released frontend and backend units across process and deployment boundaries.
- One **content-addressed store** caches all of it.
- One **configuration**, one **diagnostic format**, one **CLI**.

Frameworks integrate through **adapters** and **plugins**, while retaining their own runtime semantics. Dev, production and task execution share contracts and reusable transformations, but can use different scheduling, discovery and execution strategies.

## Composition

The intended end state supports monoliths, separately deployed services, path-mounted frontend applications, in-page remotes, isolated frames and explicit mixtures. A [topology plan](./engines/topology/SPEC.md) selects unit releases, ingress ownership, supported protocols and compatibility policies. Independent publication, activation, rollback and old-client retention are separate concerns. In-process, HTTP, RPC and queue edges are not interchangeable without a qualified contract and explicit bridge where needed.

## What Forge is

| Forge capability                                  | Familiar workflow reference           |
| ------------------------------------------------- | ------------------------------------- |
| Dev server with HMR and SSR runtime               | Vite dev                              |
| Production builder and preview                    | Vite build, preview                   |
| Workspace task runner with local and remote cache | Turborepo                             |
| Route compiler and type generator                 | Per-router CLIs and plugins           |
| CSS engine                                        | Ad-hoc PostCSS and framework CSS glue |
| Orchestrator for test, lint, format, typecheck    | Separate tool configuration           |

## What Forge is not

- Not a UI framework, router runtime, or ORM. Apps keep React, TanStack Router, Hono, and so on.
- Not a re-implementation of framework compilers or protocols (Vue SFC, Flight).
- Not a package manager. Bun is.
- Not a linter, formatter, or type checker. Bun's are used.
- Not a hosting platform.

## Principles

1. **Lean by construction.** No third-party npm runtime dependencies. A small Rust crate allowlist. Nothing ships to users' applications unless the application asked for it.
2. **One implementation per concept.** Resolution, hashing, glob matching, and diagnostics each exist once.
3. **Engines are generic; frameworks are data and adapters.** If core code names a framework, it is a bug.
4. **Dev and build share semantic contracts and reusable transforms.** On-demand development and complete production builds remain distinct execution modes.
5. **Server and client are enforced, not conventional.** A server-only module reachable from a browser graph fails the build with the import chain.
6. **Never guess.** Unsupported input produces a diagnostic with a location and a remedy. No silent fallback that changes behavior.
7. **Claims require gates.** A capability is "supported" only when an executable conformance test passes on every supported platform.
8. **Explainable.** Every cache miss, restart, reload, and chunk has a queryable reason (`forge why`).
9. **Semantics belong to the framework.** Forge reproduces each router's precedence and execution model; it does not invent a unified one.

## Developer experience

```text
forge create         scaffold a workspace
forge dev            run every app's dev task with HMR
forge build          build what changed, restore the rest
forge preview        serve production output
forge test|lint|fmt|check
forge run <task...>  any workspace task
forge routes         inspect, validate, and generate routes
forge why <subject>  explain a module, chunk, restart, or cache miss
forge migrate        import Vite and Turborepo configuration
forge doctor         verify toolchain, platform, and peers
```

A single application needs no configuration: `forge dev` detects adapters from `package.json`, states what it chose, and `forge.config.ts` makes the choice explicit.

## Success criteria for 1.0

- A new React + TanStack Router or React Router SPA, a Hono or Express API, and a TanStack Start app can be created, developed, tested, built, and deployed with Forge and Bun as their toolchain, alongside the application's required framework/runtime peers.
- A multi-package workspace gets Turborepo-class filtering, affected detection, and remote caching.
- Each claimed topology has a separately qualified end-to-end fixture; independently deployed frontends and mixed deployments are not implied by a successful single bundle.
- Every selected required capability in the [capability map](./CAPABILITY-MAP.md) has a passing Forge-owned gate; reference comparison does not imply upstream API compatibility.
- Published Forge packages have zero third-party runtime dependencies.
