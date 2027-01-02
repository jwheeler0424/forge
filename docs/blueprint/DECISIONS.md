# Decision Register

Every other document in this blueprint follows these decisions. To change one, edit it here first, then update the documents that cite its ID.

Status values: **Accepted** (build to it), **Gated** (accepted, with a Phase 0 spike that can flip it to the stated fallback), **Needs approval** (accepted design, but adding the dependency or taking the action needs the project owner's consent at implementation time).

## Program

### D-001 Clean-room core, legacy frozen — Accepted
Build the new system from scratch; `old/` is frozen reference material. Do not repair, run as production, or modify the old implementation. Study its useful patterns and selectively port tests as independent conformance cases. Remove it only after the reference review is complete and its useful evidence has been retained; do not delete it as part of this documentation task.
**Why:** The current design reconstructs framework behavior case by case in the host; the unsupported-case list grows with every feature ([research/CURRENT-STATE.md](./research/CURRENT-STATE.md)).
**Rejected:** In-place refactor (no stable seam to refactor toward); a new repository (loses fixtures and history).

### D-002 Independent product, reference-informed capabilities — Accepted
Forge is not a replica of Vite, Turborepo, or their combined architectures. They are inspirations, comparative baselines and sources of useful behavioral tests. Forge designs its own integrated engines, contracts, configuration, CLI, graphs, cache formats and delivery model around application workflows. Selected capabilities remain requirements, but their acceptance is defined by Forge specifications, language standards and the semantics of integrated frameworks. Differential equivalence is required only where a named contract intentionally promises it; a safer or better native design may deliberately differ and must document the difference and migration impact.
Historical "parity" matrices are reference-derived capability inventories, not promises of identical APIs, defaults, flags, output bytes, bugs or internals. Compatibility is a separately scoped and tested adapter claim, never inherited from native capability support. "Better" and "complete" describe the product objective, not demonstrated superiority or support for every possible feature; claims require reproducible evidence for a named workflow and version tuple.
**Why:** A reference implementation should inform design without freezing Forge into its limitations. Unbounded compatibility is neither a product definition nor a verifiable release gate.

### D-003 Order of delivery — Accepted
Core engines → React Router and TanStack Router (SPA) → Hono and Express (API) → SSR and full-stack (TanStack Start, React Router Framework Mode) → RSC → Vue and Solid → Svelte and others.

## Languages and boundaries

### D-004 Rust kernel, TypeScript host, Bun runtime — Accepted
Rust owns CPU-bound and correctness-critical work: parsing, resolution, module graph, transforms, CSS, route compilation, task planning, hashing. TypeScript on Bun owns I/O orchestration: CLI, servers, process supervision, plugin host, browser and server runtimes.

### D-005 One native boundary: Node-API addon — Gated
Rust is loaded in-process as a Node-API addon built with `napi-rs`. Calls are coarse (a batch of files, a whole CSS graph, a route table). ASTs never cross the boundary; sources cross as UTF-8 buffers and results as owned buffers or plain objects. Panics are caught at the boundary and become `FORGE_SYS_PANIC` diagnostics.
**Rejected:** Subprocess with byte framing (current design: spawn and serialization cost per module); `bun:ffi` (manual memory ownership across the boundary); WebAssembly (no threads or direct file system).
**Fallback (spike S1):** A long-lived worker process with a framed protocol behind the same TypeScript `Kernel` interface.

### D-006 Toolchain versions — Accepted
Bun `>=1.5.0`. Rust edition 2024, MSRV 1.98, pinned in `rust-toolchain.toml` to an exact version. Oxc pinned exactly, starting at `0.165.1`, upgraded as one change with the full conformance suite. TypeScript 7.1 via `bun check`.

### D-007 Windows builds use the MSVC target — Accepted
Windows artifacts target `x86_64-pc-windows-msvc`. The stable MSVC toolchain is installed and active; check its version against the selected MSRV and verify native compilation in spike S1.

## Dependencies

### D-008 Zero third-party npm runtime dependencies — Accepted
No published Forge package has a third-party `dependencies` entry. First-party platform packages (`forge-native-<platform>`) are `optionalDependencies`. Framework compilers and runtimes (React, TanStack, Vue, Tailwind, Sass) are the **application's** dependencies, declared by adapters as `peerDependencies`.

### D-009 Rust crate allowlist — Accepted
The owner approved `oxc` (parser, AST, semantic analysis, transformer, codegen, minifier, sourcemap, isolated declarations), `oxc_resolver`, `napi`, `napi-derive`, `serde`, `serde_json`, `rayon`, `blake3`, and `rustc-hash`. Approval is not an instruction to install them now. Other direct dependencies require approval; transitive dependencies must be reviewed. `lightningcss` is the planned, qualification-gated backend, not an installed or separately approved direct dependency; `grass` remains an unapproved optional candidate.

### D-010 Dev-only dependencies are isolated — Accepted
Conformance fixtures (upstream Vite, Turborepo, routers) live in a private `conformance/` package with their own lockfile whenever dependencies are resolved. Dependency-free standard-library precursors may run without a lockfile: Bun removes empty lockfiles, and no dependency may be added merely to retain one. Before adding evaluation dependencies, generate and verify the isolated lockfile and frozen installation. Nothing under `packages/` or `crates/` may import from it; CI enforces this.

## Build and dev

### D-011 Forge-owned Rust/Oxc linker — Accepted
Forge implements its own linker and chunk planner in Rust using Oxc libraries; Bun is the primary server runtime and native-services host, not the default bundler. Forge owns module linking, ESM and CommonJS interoperability, chunking, code generation, source-map composition, and artifact metadata. A spike must expose semantic and performance gaps before interfaces are stabilized; no automatic fallback to Bun.build or a competing bundler is permitted.

### D-012 Forge owns the dev server — Accepted
Built on `Bun.serve`. Application source is served as unbundled ESM from Forge's graph; Forge's own linker performs any dependency pre-bundling. Bun's HTML dev server is not the application build pipeline.

### D-013 Environments are first class — Accepted
Every module, transform, resolution, and cache key is scoped to a named `Environment` (`client`, `ssr`, `rsc`, `server`, or adapter-defined) with its own conditions, target, and defines.

### D-014 Server code runs in a child Bun process with Forge's module runner — Gated
The runner evaluates transformed modules with explicit import indirection, so invalidation is precise and memory is reclaimable by process restart. `Bun.ModuleGraph` is experimental; it is evaluated in spike S4 as a replacement for process restarts, not adopted by default.

## CSS

### D-015 Own CSS parser, graph, and analysis — Accepted
`forge-css` implements CSS Syntax Level 3 tokenizing and parsing with a lossless syntax tree, a typed layer for at-rules and selectors, the CSS module graph, validation, and consolidation.

### D-016 Forge-owned CSS pipeline; Lightning CSS candidate — Gated
Forge owns the lossless syntax tree, CSS graph, processing contracts, ordering, and delivery. Select Rust `lightningcss` as the planned semantic transformation backend, subject to Phase 0 qualification of correctness, extensibility, size, license obligations, and source maps. Its normalized AST does not replace Forge's lossless tree. The choice does not add a dependency or establish full CSS parity; unproven transformations must preserve authored syntax or produce a diagnostic.

### D-017 Preprocessors and PostCSS are application peers — Accepted
Sass uses the app's `sass`; Less uses `less`; PostCSS plugins run through the app's `postcss`. A Forge Sass compiler is not planned.

### D-018 Tailwind: peer first, native later — Accepted
`css-tailwind` first drives the app's installed `tailwindcss` compiler. A native Rust implementation replaces it per feature only when differential tests show identical output on the corpus.

## Frameworks and routing

### D-019 UI framework compilers — Accepted
React: Oxc-based TypeScript, JSX and Fast Refresh transforms where supported. The optional React Compiler requires a separately available and authorized integration and a qualified version tuple; it is not assumed to ship with the approved Oxc crates. Vue: app's `@vue/compiler-sfc`. Solid: app's `babel-preset-solid` until a native transform passes differential tests. Svelte: app's `svelte/compiler`.

### D-020 One route IR, dialect-owned semantics — Accepted
`forge-route` stores all routes in one graph. Matching order, parameter syntax, and execution model belong to a `RouterDialect`. The core never imposes one router's precedence on another.

### D-021 Forge implements route generators — Accepted
Route trees and types for TanStack Router and React Router are generated by Forge and checked differentially against the pinned upstream generators. Upstream generators are conformance oracles, not runtime dependencies.

### D-022 RSC uses the official React Flight bindings — Accepted
Forge does not independently implement the Flight protocol. Each RSC adapter must select and qualify the Flight binding and exact compatible version tuple required by its framework. The existing Parcel-based fixture is one reference, not proof that all React frameworks use the same binding.

## Extension model

### D-023 Plugins and adapters are different things — Accepted
A **plugin** hooks into pipeline stages; many run, in order. An **adapter** implements a contract that fills a capability slot (a router dialect, a UI framework, a deploy target); selection is explicit.

### D-024 Forge-native plugin API; Vite compatibility is an adapter — Accepted
Build and qualify Forge-native plugin and adapter contracts and the initial React Router and TanStack Router framework goals first. Vite plugin compatibility is explicitly deferred until after that milestone; no compatibility adapter or Vite hook emulation is required initially. A later adapter must publish its supported subset and reject unsupported hooks.

### D-025 Plugins are trusted code — Accepted
No sandbox is claimed. Plugins run with the user's permissions and the host validates their outputs. Cancellation and timeouts are cooperative: a synchronous host plugin cannot be preempted by an in-process timer. Bounded forced termination requires a separately qualified process-isolation design.

## Configuration, tasks, cache, security

### D-026 One config file — Accepted
`forge.config.ts` or `forge.config.json`, at the workspace root, optionally one per package using `extends`. Drop `.config/` discovery, TOML, and JSONC variants.

### D-027 Strict environment by default — Accepted
Tasks see only declared variables plus a fixed OS allowlist. Client code sees only `PUBLIC_`-prefixed variables (configurable). Forge never writes `.env` files or changes an app's environment schema.

### D-028 Content-addressed cache, signed remote — Accepted
Artifacts use a versioned archive and established cryptographic libraries for authenticated remote cache operations. Unsigned or invalid remote entries are misses when verification is required. Turborepo v8 endpoint compatibility is a target, not a verified claim; validate request and response behavior, archive representation, signatures, and both directions with a real server. Forge's own task keys do not imply shared hits with Turborepo.

### D-029 Bun's toolchain for test, lint, format, typecheck — Accepted
`bun test`, `bun lint`, `bun fmt`, `bun check`. Forge orchestrates and caches them and adds graph-aware boundary rules. Forge does not write a linter, formatter, or type checker.

### D-030 No daemon — Accepted
Persistence is on-disk caches; long-lived state exists only inside `forge dev` and `forge watch`.

### D-031 Configuration and naming — Accepted
Public package `@designersimage/forge`; adapters `@designersimage/forge-<name>`; native binaries `@designersimage/forge-native-<os>-<arch>[-<libc>]`. State directory `.forge/`.
