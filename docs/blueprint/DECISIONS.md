# Decision Register

Every other document in this blueprint follows these decisions. To change one, edit it here first, then update the documents that cite its ID.

Status values: **Accepted** (build to it), **Gated** (accepted, with a Phase 0 spike that can flip it to the stated fallback), **Needs approval** (accepted design, but adding the dependency or taking the action needs the project owner's consent at implementation time).

## Program

### D-001 Clean-room core, legacy frozen — Accepted
Build the new system in `crates/` and `packages/` in this repository. The current `src/`, `bin/`, and `crates/forge-start-compiler` are frozen: security fixes only. Their tests become a conformance corpus. Deleting legacy code needs approval and happens only after the Phase 11 exit gate.
**Why:** The current design reconstructs framework behavior case by case in the host; the unsupported-case list grows with every feature ([research/CURRENT-STATE.md](./research/CURRENT-STATE.md)).
**Rejected:** In-place refactor (no stable seam to refactor toward); a new repository (loses fixtures and history).

### D-002 "Full parity" means capability parity — Accepted
Parity is a published matrix of user-visible capabilities, each proven by an executable conformance test against a pinned upstream. It is not binary compatibility with every Vite plugin or byte-identical output.
**Why:** Vite's plugin surface is the Rolldown/Rollup hook set plus Vite hooks and internals; unbounded compatibility cannot be verified or finished.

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

### D-007 Windows builds use the MSVC target — Gated
Windows artifacts target `x86_64-pc-windows-msvc`. The current development machine has only `windows-gnu` toolchains, so the MSVC toolchain must be installed before spike S1.

## Dependencies

### D-008 Zero third-party npm runtime dependencies — Accepted
No published Forge package has a third-party `dependencies` entry. First-party platform packages (`forge-native-<platform>`) are `optionalDependencies`. Framework compilers and runtimes (React, TanStack, Vue, Tailwind, Sass) are the **application's** dependencies, declared by adapters as `peerDependencies`.

### D-009 Rust crate allowlist — Needs approval
`oxc` (parser, ast, semantic, transformer, codegen, minifier, sourcemap, isolated declarations), `oxc_resolver`, `napi`, `napi-derive`, `serde`, `serde_json`, `rayon`, `blake3`, `rustc-hash`. Anything else needs a written justification here. `grass` and `lightningcss` are explicitly not in the core (see D-016, D-017).

### D-010 Dev-only dependencies are isolated — Accepted
Conformance fixtures (upstream Vite, Turborepo, routers) live in `conformance/` with their own lockfile. Nothing under `packages/` or `crates/` may import from it; CI enforces this.

## Build and dev

### D-011 Bun.build is the production linker, behind a port — Gated
Forge owns resolution, graph, and transforms. Bun.build performs linking, chunking, and minification through the `Linker` contract, fed by Forge plugins (`onResolve`, `onLoad`).
**Exit criteria (spike S2):** metafile maps every output chunk to its inputs; CSS order is deterministic and derivable; virtual modules and per-environment conditions work; source maps compose.
**Fallback:** A Forge linker on Oxc in `forge-link`, same contract. No Rollup, Rolldown, or esbuild.

### D-012 Forge owns the dev server — Accepted
Built on `Bun.serve`. Application source is served as unbundled ESM from Forge's graph; dependencies are pre-bundled with Bun.build. Bun's HTML dev server is not used: its documentation states SSR is not built in and the API is still changing.

### D-013 Environments are first class — Accepted
Every module, transform, resolution, and cache key is scoped to a named `Environment` (`client`, `ssr`, `rsc`, `server`, or adapter-defined) with its own conditions, target, and defines.

### D-014 Server code runs in a child Bun process with Forge's module runner — Gated
The runner evaluates transformed modules with explicit import indirection, so invalidation is precise and memory is reclaimable by process restart. `Bun.ModuleGraph` is experimental; it is evaluated in spike S4 as a replacement for process restarts, not adopted by default.

## CSS

### D-015 Own CSS parser, graph, and analysis — Accepted
`forge-css` implements CSS Syntax Level 3 tokenizing and parsing with a lossless syntax tree, a typed layer for at-rules and selectors, the CSS module graph, validation, and consolidation.

### D-016 Syntax lowering and minification use Bun's CSS pipeline — Gated
Bun already does nesting, color and logical-property lowering, prefixing, CSS Modules, and minification. Forge calls it through the `CssProcessor` contract. No `lightningcss` crate.
**Fallback (spike S3):** Implement lowering passes in `forge-css`.

### D-017 Preprocessors and PostCSS are application peers — Accepted
Sass uses the app's `sass`; Less uses `less`; PostCSS plugins run through the app's `postcss`. A Forge Sass compiler is not planned.

### D-018 Tailwind: peer first, native later — Accepted
`css-tailwind` first drives the app's installed `tailwindcss` compiler. A native Rust implementation replaces it per feature only when differential tests show identical output on the corpus.

## Frameworks and routing

### D-019 UI framework compilers — Accepted
React: Oxc transforms (TypeScript, JSX, Fast Refresh, React Compiler). Vue: app's `@vue/compiler-sfc`. Solid: app's `babel-preset-solid` until a native transform passes differential tests. Svelte: app's `svelte/compiler`.

### D-020 One route IR, dialect-owned semantics — Accepted
`forge-route` stores all routes in one graph. Matching order, parameter syntax, and execution model belong to a `RouterDialect`. The core never imposes one router's precedence on another.

### D-021 Forge implements route generators — Accepted
Route trees and types for TanStack Router and React Router are generated by Forge and checked differentially against the pinned upstream generators. Upstream generators are conformance oracles, not runtime dependencies.

### D-022 RSC uses the official React Flight bindings — Accepted
Forge does not implement the Flight protocol. It uses `react-server-dom-parcel`, version-locked to `react`, as an application peer.

## Extension model

### D-023 Plugins and adapters are different things — Accepted
A **plugin** hooks into pipeline stages; many run, in order. An **adapter** implements a contract that fills a capability slot (a router dialect, a UI framework, a deploy target); selection is explicit.

### D-024 Forge-native plugin API; Vite compatibility is an adapter — Accepted
Core knows only Forge hooks. `compat-vite` translates a documented hook subset and reports every unsupported hook as an error.

### D-025 Plugins are trusted code — Accepted
No sandbox is claimed. Plugins run with the user's permissions; the host validates their outputs and enforces timeouts.

## Configuration, tasks, cache, security

### D-026 One config file — Accepted
`forge.config.ts` or `forge.config.json`, at the workspace root, optionally one per package using `extends`. Drop `.config/` discovery, TOML, and JSONC variants.

### D-027 Strict environment by default — Accepted
Tasks see only declared variables plus a fixed OS allowlist. Client code sees only `PUBLIC_`-prefixed variables (configurable). Forge never writes `.env` files or changes an app's environment schema.

### D-028 Content-addressed cache, signed remote — Accepted
Artifacts are tar+zstd through Bun's archive and compression APIs. Remote artifacts are HMAC-SHA256 signed; unsigned or invalid remote entries are misses. The remote protocol is compatible with the Turborepo Remote Caching v8 API so existing servers work.

### D-029 Bun's toolchain for test, lint, format, typecheck — Accepted
`bun test`, `bun lint`, `bun fmt`, `bun check`. Forge orchestrates and caches them and adds graph-aware boundary rules. Forge does not write a linter, formatter, or type checker.

### D-030 No daemon — Accepted
Persistence is on-disk caches; long-lived state exists only inside `forge dev` and `forge watch`.

### D-031 Configuration and naming — Accepted
Public package `@designersimage/forge`; adapters `@designersimage/forge-<name>`; native binaries `@designersimage/forge-native-<os>-<arch>[-<libc>]`. State directory `.forge/`.
