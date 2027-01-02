# Build Engine: Architecture

## Stages
Production: plan → crawl and transform the complete reachable graph in every required environment, including statically discoverable dynamic imports → discover cross-environment reference claims and repeat until fixed point → seal plugin emissions → materialize captured assets → link and render tracked references → assemble reference artifacts, CSS and manifests → server entries → verify outputs → publish. An unvisited route in development is not omitted from production; see the [dev spec](../dev/SPEC.md) for development's incremental, request-driven behavior.

Build owns the capture/publication coordinator specified by the [cross-engine engineering contract](../../ARCHITECTURE.md#13-cross-engine-engineering-contract): all required environments and discovery rounds share original source captures, with distinct environment/pass output revisions. Track progress, bound discovery work and reject nonconvergence. Equal generation labels alone do not prove equal capture views. One generation can publish one immutable snapshot set; terminal eligibility, pin acquisition and the expected-active pointer transition are coordinated, and late results cannot revive a sealed or failed attempt.

## Linker contract (D-011)

The [link request](./SPEC.md) pins the graph snapshot and plugin emission snapshot, carries exact plugin occurrence metadata and discovered cross-environment reference claims, and selects the runtime, format and map policy. Link products return graph and plugin asset products and actual reference endpoints; publication assembles the final versioned reference artifacts after chunk placement, not before. Assets materializes plugin-owned captured bytes without treating them as graph-owned assets. Each occurrence is rewritten only at its validated literal or structured CSS/HTML position, with composed maps and context-appropriate escaping; no global string replacement or raw source injection is allowed.

The primary implementation is a Forge-owned Rust linker using Oxc parsing, semantic analysis, transformation and code generation. Oxc is not itself a complete linker: Forge must implement symbol linking, ESM instantiation and evaluation, CommonJS interoperability, chunk planning, cross-chunk references, output naming, and composed maps. Chunk policy offers entry and route splitting; vendor grouping is enabled only when it preserves initialization, identity, side effects, and CSS order. Preserve dynamic-import timing, ESM and CommonJS cycles, top-level-await dependency ordering and independent parallel evaluation, and observable side effects across chunks, or diagnose unsupported semantics. Bun executes server artifacts but does not perform the production link. Bun and browser are built-in targets; an explicit custom provider requires a negotiated capability or fails, as specified in [SPEC](./SPEC.md).

## Manifest
`forge-manifest.json`, versioned: entries, chunks, static and dynamic imports, CSS, preloads, graph and plugin assets, integrity hashes, server entry, reference maps, routes, build ID. Validate plugin emission owner, generation, filename, content and collisions against all output classes. Reference artifacts bind producer version and schema, generation, source and target module/export IDs, environment snapshots and exact chunk/output exports; validate the required mappings against the actual products before publication. Missing, stale or swapped references fail, including references into the wrong environment or snapshot. See the [build spec](./SPEC.md) for the contract.

## Publish
Write and verify immutable generation directories, then compare and atomically replace a small active-generation pointer as specified in [SPEC](./SPEC.md). Retain the previous generation on failure. Where the required pointer operation cannot be provided, fail closed; do not assume directory replacement is atomic. Old output is removed only from directories carrying a Forge marker; Forge refuses to clean the project root, a parent, or a source directory.

## Libraries
Entries from `package.json` `exports`; externals default to dependencies and peers; ESM output; `.d.ts` from qualified isolated declarations. Code outside that subset requires an explicitly qualified declaration provider or a diagnostic; do not assume an available `bun build --dts` command or allow a declaration path to replace Forge's JavaScript linker. Actual toolchain commands and declaration consumer tests are early readiness gates.

## Topology
An application publication validates all required environment products as one generation. The [topology composition revision](../topology/SPEC.md) pins independently qualified unit releases, which may have different build generations; it is not an application build generation or a globally simultaneous release. Monolith and service layouts, in-process calls, queues and RPC do not imply arbitrary transport equivalence. Qualify specific topology, protocol and version tuples with end-to-end fixtures before claiming compatibility.

## Deploy targets

```ts
interface DeployTarget { validate(manifest): Diagnostic[]; emit(manifest, outDir): Promise<void> }
```

First: static, Bun server, standalone executable (`bun build --compile`), Docker (multi-stage, non-root user, pinned Bun image, health check). Emitting never deploys.

## Analysis
`forge build --analyze` reports chunk composition, duplicates, and why each module is included; size budgets can fail the build.
