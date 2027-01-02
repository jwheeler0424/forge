# Forge Platform Architecture

Decision IDs refer to [DECISIONS.md](./DECISIONS.md).

This is Forge's own integrated architecture, not a reproduction of Vite or Turborepo. Reference observations inform decisions; they do not impose interfaces, graph models, cache formats or execution pipelines. Follow D-002 for native capability versus compatibility claims and [IMPLEMENTATION_PLAN.md](../../IMPLEMENTATION_PLAN.md) for canonical implementation sequencing and status.

## 1. Layers

```mermaid
flowchart TD
  CLI[CLI and JS API] --> Delivery
  subgraph Delivery
    dev
    build
    tasks
    quality
    topology
  end
  subgraph Application
    routing
    render
    ui[react / vue / solid]
  end
  subgraph Language
    compiler
    graph
    css
    assets
  end
  subgraph Extension
    plugin
    adapter
  end
  Delivery --> Application --> Language --> system
  Delivery --> Extension --> system
  Language --> Extension
```

Dependencies point downward. `system` depends on nothing in Forge. Application engines never import delivery engines; they contribute *plans* that delivery engines execute. Adapters depend only on published contracts.

## 2. Processes

| Process           | Runtime    | Contents                                                                  | Lifetime            |
| ----------------- | ---------- | ------------------------------------------------------------------------- | ------------------- |
| Host              | Bun        | CLI, config, plugin host, dev server, scheduler, Rust kernel (in-process) | One command         |
| Runner            | Bun child  | Server/SSR/RSC modules in dev                                             | Restarted on demand |
| Route config/eval | Bun child  | Optional execution of trusted route config                                | One evaluation      |
| Task              | OS process | One task script                                                           | One task            |

The host evaluates trusted Forge config once per session and retains its plugin closures; application server modules and optional route-config execution have separate process lifecycles. Neither a child process nor a host plugin is a security sandbox (D-025). Session replacement retains old resources while their requests and clients are leased, or explicitly aborts them under the documented policy.

## 3. Repository layout

```text
crates/
  forge-base/      ids, paths, spans, diagnostics, hashing
  forge-resolve/   environment-aware resolution over oxc_resolver
  forge-graph/     module graph, boundaries, invalidation
  forge-compile/   parse, analyze, transform
  forge-link/      module linking, chunk planning, output generation
  forge-css/       CSS syntax tree, graph, validation
  forge-route/     route IR, validation, matching tables, codegen
  forge-task/      workspace graph, task planning, hashing
  forge-napi/      the only crate exposing symbols to JavaScript
packages/forge/src/
  system/ plugin/ adapter/ compiler/ graph/ css/ assets/
  routing/ render/ dev/ build/ tasks/ topology/ quality/ cli/
adapters/
  ui-react/ ui-vue/ ui-solid/
  router-tanstack/ router-react-router/ router-hono/ router-express/
  framework-tanstack-start/ framework-react-router/
  css-tailwind/ css-sass/ css-postcss/
  deploy-docker/ deploy-standalone/ cache-s3/
conformance/       oracle tests with their own lockfile (D-010)
```

Vite-plugin compatibility is deferred until the initial framework milestone; it is not part of the initial adapter tree.

Rules, enforced by a test in CI:
- A `src/<engine>/` directory imports another engine only through its `index.ts`.
- Adapters import only `@designersimage/forge` public subpaths.
- Only `forge-napi` depends on `napi`.

## 4. Core data model

The authoritative `EnvironmentSpec`, `ModuleKey`, `Generation`, `Diagnostic`, and source-map contracts are defined in [CONTRACTS.md](./CONTRACTS.md). Module identity preserves logical and physical paths, ordered query and import attributes; it is not a bare canonical path.

## 5. Main flows

### Transform (shared semantic stages, D-004)

```mermaid
flowchart LR
  R[resolve] --> L[load] --> P[plugin pre] --> F[framework transform] --> N[plugin normal] --> C[Oxc: TS, JSX, define] --> Q[plugin post] --> A[analyze imports] --> G[graph update]
```

Applicable stages return code, a source-map state, discovered dependencies, and diagnostics. A result may be cached only when the complete inputs and plugin effects are accounted for. The candidate key includes:

```text
blake3(forge version, kernel ABI, env, module key, source hash,
       plugin fingerprints, transform options, declared dependency hashes)
```

### Build

Config → detect adapters → collect plans (entries, routes, environments) → for each environment crawl and transform → boundary check → link (D-011) → CSS and assets → manifests → server entries → atomic publish.

An application generation publishes its required environment outputs together. Independently deployed units may use different build generations; a separate [topology composition revision](./engines/topology/SPEC.md) pins compatible release manifests and controls activation, without claiming globally simultaneous deployment.

### Dev update

Watch event → content hash (ignore no-op saves) → invalidate per environment → HMR boundary walk → browser patch, runner invalidation, or restart → report reason.

### Task run

Discover packages → plan task graph → compute hashes in dependency order → restore or execute → store → summarize.

## 6. Configuration

```ts
export default defineConfig({
  adapters: [react(), tanstackRouter()],
  plugins: [],
  environments: {},
  dev: {}, build: {}, css: {}, routes: {},
  tasks: { build: { dependsOn: ["^build"] } },
  cache: { remote: undefined },
});
```

Merge order: built-in defaults < adapter defaults < root config < package config < CLI flags. Arrays replace unless they contain `"$extends"`. The resolved data-only configuration is immutable, serializable, and printable (`forge config --explain`, showing each value's origin); executable plugin and adapter objects are held separately.

## 7. Storage

```text
.forge/
  cas/          content-addressed blobs
  actions/      action key → result manifest
  deps/         pre-bundled dependencies per environment
  types/        generated declarations
  runs/         run summaries and traces
  lock          advisory lock for writers
```

Recomputable cache entries may treat corruption or unreadability as an attributed miss. Published manifests, active pointers, release records and pinned assets are authoritative state: missing or corrupt required data fails validation or serving, never silently selects another generation. Writes use validated staging and the provider's qualified atomic replacement and recovery protocol. Quota admission and pin/GC coordination follow the [system contract](./engines/system/SPEC.md); temporary files alone do not establish crash durability.

## 8. Concurrency and errors

- Rust uses a bounded `rayon` pool; every long call runs off the JavaScript thread and returns a promise.
- System coordinates bounded admission for native CPU work, file I/O, remote transfers and child processes; task resident capacity is separate from finite-work capacity. Per-engine pools must not multiply concurrency independently. Record queue wait, service time, bytes in flight and cancellation drain; exact limits and fairness policy require qualification before dependent interfaces are frozen.
- Do not hold graph/store locks or resource permits while invoking arbitrary host hooks, awaiting children or waiting for work that needs the same capacity. Long operations need cooperative checkpoints; only qualified process isolation provides forced termination. User-controlled synchronous hooks remain an explicit responsiveness limitation.
- Each dev change set has a session-qualified opaque generation and a monotonically increasing session-local sequence. Results from a superseded generation are discarded.
- All async work takes an `AbortSignal`.
- Expected failures are diagnostics, not thrown strings. A thrown error is a Forge bug and prints with a bug-report block.
- Exit codes: 0 success, 1 failed task or build, 2 usage or config error, 130 interrupted.

## 9. Security requirements

| Risk                                                     | Control                                                                                                                                                                                                |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Path traversal (cache restore, dev file serving, output) | Handle-bound, race-aware authorization under admitted roots; fail closed where unavailable                                                                                                             |
| Symlink and junction escape                              | Checked during archive and restore, including Windows                                                                                                                                                  |
| Poisoned remote cache                                    | Signed artifacts, size and entry limits, verify before extracting (D-028)                                                                                                                              |
| DNS rebinding                                            | `Host` allow list on every dev and preview request                                                                                                                                                     |
| Cross-site HMR or API abuse                              | Origin check and per-session token on the HMR socket                                                                                                                                                   |
| Secret exposure                                          | Restrict automatic client environment exposure, enforce server-module boundaries, and inspect maps as defense in depth; explicit client defines, source and trusted plugins can still disclose secrets |
| Command injection                                        | Task commands run only from workspace manifests and config; arguments passed as arrays                                                                                                                 |
| SSRF in prerender and proxy                              | Fixed targets from config; no request-controlled hosts                                                                                                                                                 |
| Server functions                                         | IDs are not authorization; Forge documents and preserves framework CSRF checks                                                                                                                         |
| Supply chain                                             | Zero third-party runtime dependencies; crate allowlist; `cargo` and `bun audit` in CI; provenance on publish                                                                                           |

## 10. Performance budgets

The figures below are preliminary targets, not measured baselines or established release gates. Phase 1 records fixtures, hardware, distributions and variance before thresholds are approved. Use the [benchmark protocol](./engines/quality/BENCHMARKS.md) and report comparable correctness, performance and memory evidence; do not enforce a fixed 10% threshold without accounting for measurement noise.

| Measure                           | Target                                  |
| --------------------------------- | --------------------------------------- |
| CLI cold start to `--version`     | < 50 ms                                 |
| `forge dev` ready, M              | < 500 ms                                |
| HMR server processing, one module | < 30 ms                                 |
| Fully cached `forge run build`, W | < 500 ms                                |
| Production build, M               | No slower than the pinned Vite baseline |
| Dev RSS, M                        | < 400 MB                                |

## 11. Platforms

Candidate targets: Linux x64 and arm64 (glibc and musl), macOS arm64 and x64, Windows x64 MSVC; Windows arm64 is later. Release claims are per tested target, runtime and capability: OS-family testing alone does not establish every architecture or libc combination.

## 12. Versioning

Semantic versioning. Three independently versioned contracts: plugin API, adapter contracts, and kernel ABI. Loading a mismatched major fails with a diagnostic naming both versions. Cache format changes bump a key prefix; old entries are simply misses.

## 13. Cross-engine engineering contract

These requirements close integration gaps; they are not qualified implementations. Review the smallest executable vertical slice before freezing each interface. Exact wire encodings, platform primitives and numeric resource settings remain explicit qualification outputs, not defaults to guess while implementing a consumer.

### Ownership and dependency graphs

Public provider contract modules contain only portable types, schemas and version rules; they import neither engine implementations nor host services. Maintain separate contract and runtime import graphs. Application engines may reference portable release/render contracts but cannot import topology or other delivery implementations. Extension implementations can select application providers through contracts without introducing a runtime dependency back into application orchestration. Validate both graphs in CI; type-only imports are not an excuse for contract cycles.

| Boundary                | Producer and authority                                                                                                 | Consumer obligation                                                                                                                                  |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source catalogue        | System registers immutable original, virtual and generated bytes and their origin/map metadata; graph retains captures | Plugins register bytes through the host; compiler and linker verify IDs against exact captured bytes, never invent or reopen them                    |
| Graph snapshot          | Graph owns environment, coverage, dependencies, unknown edges and source catalogue references                          | Dev requests partial coverage; build requests closed coverage; neither infers capture equality from generation equality alone                        |
| Artifact occurrence     | Plugin host owns emission/occurrence identity; compiler owns serializable relocation results                           | Host translates opaque handles to invocation-scoped tokens, validates every relocation and reissues output placements; maps alone are not provenance |
| Application capture     | Build coordinator owns one source catalogue, discovery rounds, required environments and eligibility                   | Repeated environments consume the same original source capture; transformed revisions remain environment/pass-specific                               |
| Application publication | Build or dev coordinator owns staged products, expected active identity and the terminal pointer transition            | Acquire pins before activation; release provisional ownership on failure; exact published snapshot sets are immutable                                |
| Task input proof        | Controlled build capture supplies versioned evidence; tasks decide key completeness and cache eligibility              | Revalidate before lookup and execute against that captured view; opaque or unstable inputs bypass reads and writes                                   |
| Independent composition | Topology selects immutable releases; a qualified delivery provider owns activation and dispatch                        | Build generations are not composition revisions; retained browser calls require exact revision-aware compatible routing                              |

System's source registry issues scoped `SourceId` values bound to immutable bytes, source origin and mapping metadata. Content blobs may deduplicate, but a blob digest is not a source identity or permission. Capturing intermediate output creates a distinct revision; its map names the preceding revision explicitly. Registration, lookup, borrowed/owned lifetime, release and cache rehydration must be exercised by file, virtual and generated-source consumers before the source contract is stable.

### Capture and publication state machines

Application work follows `capturing -> discovering -> sealed -> prepared -> validated -> published`. Error, cancellation or supersession before the pointer transition is terminal for that attempt; late jobs cannot revive it. Sealing waits for all required discovery rounds and eligible emitting hooks; track round inputs and reference-set progress, with bounded work and a diagnostic for nonconvergence. New references after sealing require another attempt, not mutation of sealed products.

One coordinator owns original source captures across all environments and discovery rounds. A source is captured once per catalogue view; subsequent consumers receive those exact bytes. New discoveries add captures without rereading existing ones. Observe invalidation and revalidate captured inputs under the chosen consistency mechanism before publication; change/revert and missed-event behavior must be tested. This catalogue is not a claim of a globally atomic filesystem snapshot. If the required consistency cannot be established, retry or diagnose; unknown input evidence cannot authorize a cache hit.

One application generation may successfully publish only one immutable snapshot set and manifest. Intermediate snapshots can exist within an attempt, but a published set is never extended in place. Dev discovery that changes the published view allocates a fresh generation and checks the exact expected source publication. The coordinator serializes terminal eligibility with the pointer CAS; acquiring current pins, publication and collection must not race. Cancellation after the linearization point reports the committed result, not fictitious rollback.

Lazy resolution names the requesting session, source generation and logical importer. It may introduce a target through a fresh candidate only after verifying the existing module closure and unchanged URLs it will share. If existing identities must transition, complete a qualified HMR/client transition before admitting that import, or explicitly reject/reload rather than mix old and new incompatible graphs. A retained request never silently resolves against latest state. Promise/error/namespace behavior, TLA, singleton identity, simultaneous discoveries, disconnected clients and unavailable retained inputs are mandatory browser proofs before this lowering is stable.

### Resource and buffer accounting

System supplies a command-scoped admission authority with separate CPU, file-I/O, transfer, child-process and resident reservations. Every engine declares estimated input/output bytes and uses the same admission rules. Byte-heavy batches are bounded by both item count and bytes; a one-file giant map cannot bypass a batch count limit. Pending queues have item/byte bounds and explicit backpressure, coalescing or attributed rejection; diagnostic delivery and cleanup must still make progress under saturation.

Native CPU permits are not held while awaiting JavaScript hooks. Child tasks retain their resident reservations after readiness; readiness can free a finite startup slot, not the resources of a running process. Avoid nested permit acquisition; dependent work releases or transfers reservations through a reviewed order so a saturated pool cannot wait for itself. Cancellation stops new admission and releases reservations only after owned cleanup or explicit isolated-process termination; stuck host hooks remain an unbounded responsiveness caveat.

| Crossing or lifetime                       | Safe initial policy                                                                          | Evidence required before optimization                                                 |
| ------------------------------------------ | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Untrusted/mutable JS input -> host capture | Copy at admission and bind immutable bytes                                                   | Mutation isolation; copy count, crossing bytes and peak live bytes                    |
| Host -> native compiler/linker             | Coarse bounded batches; owned buffers and explicit release                                   | Queue wait, serialization/copy/service time; addon and worker ownership equivalence   |
| Repeated graph/provider reads              | Reuse immutable internal captures when lifetime permits; external mutation cannot alter them | Read/copy/allocation counts across overlapping snapshots and cancellation             |
| Native output -> JS consumers              | Explicit owned or qualified borrowed handle; no implicit zero-copy claim                     | No use-after-close, stale/foreign handle rejection and deterministic drain            |
| Old generations and browser sessions       | Account host/runner pins separately from browser module maps                                 | Post-drain retained bytes, disconnect expiry, quota refusal and browser reload policy |

Exact admission settings, fairness/aging, handle encodings and pin APIs are readiness decisions. Do not silently add environment variables or schema fields to tune them; changes to public configuration require the applicable review and user constraints.

### Incremental work and capture cost

Define the invalidation key at each stage: original bytes; resolution options and missing candidates; transform options and plugin evidence; CSS import/layer occurrences; link/reference endpoints; URL/SCC dependency identities; publication membership. Reuse only when that stage's complete inputs match. A URL rewrite required by changed dependency identity is not automatically a reason to reparse or semantically transform unchanged code.

A disconnected graph branch must retain its source/transform products when no relevant input changed. Test clean-build equivalence together with counts for reads, resolution, parsing, transform, CSS analysis, SCC identity, rewrites and emitted artifacts. High-fanout and cyclic changes can legitimately propagate; explain that work instead of promising constant-time updates.

Controlled-build cache lookup has an explicit preparation path: enumerate admitted inputs and absent resolution candidates, capture/revalidate them, reuse only independently valid resolution/transform intermediates, form evidence, calculate the key, then lookup/restore or execute against that capture. A previous successful report is a hint, not pre-execution proof. Measure this preparation separately from lookup and restore; a hit that already paid substantial build cost is not a fast hit. Cold/warm action and transform caches are independent fixture states.

### Contract freeze checkpoints

| Before dependent work                          | Required reviewed output and cheapest executable proof                                                                                                              |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Native loader and first source consumer        | Actual toolchain preflight; versioned request/outcome and buffer/handle rules; S1 transport ownership and negative vectors                                          |
| Graph/compiler hook integration                | Source registration, capture identity, hook scheduling and reference relocation; a public virtual-module load through real compilation                              |
| Broad extension or linker implementation       | Integrated native capture -> graph -> transform -> occurrence relocation -> small owned-link product; exact bytes/maps and failed/cancelled outcomes                |
| Dev publication/HMR                            | One-publication generation rule, lazy transition, source catalogue and pin transfer; concurrent discovery and old-client browser fixtures                           |
| Task/build cache join                          | Canonical key vectors and pre-lookup evidence schema; cold/warm capture-to-hit plus unknown-input bypass                                                            |
| Multi-environment manifests and RSC references | Early framework-specific official-binding feasibility, portable producer/consumer vectors and exact endpoint identities; full Flight qualification remains Phase 10 |
| Topology activation                            | Chosen initial tuple scope, actual storage/ingress/delivery provider and its CAS/durability/retrieval proof; no universal distributed transaction assumed           |

Freeze only the slice these proofs establish. An unresolved decision blocks its dependent child, not every unrelated engine. Record the decision, alternatives, chosen primitive, unsupported cases and reproducible check under the canonical ledger's task. This reduces rediscovery without pretending experiments can be replaced by prose.
