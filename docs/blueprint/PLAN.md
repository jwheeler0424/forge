# Program Plan

This is a roadmap summary. The root [IMPLEMENTATION_PLAN.md](../../IMPLEMENTATION_PLAN.md) is authoritative for execution order, task status, blockers, evidence and gate completion; do not maintain a second progress checklist here. Engine-level plans supply detailed work IDs and specs supply acceptance.

Forge is an independent integrated product. Vite and Turborepo inspire selected capabilities and comparative tests, not cloned architectures, APIs or defaults. All reference-derived gates below follow [D-002](./DECISIONS.md#d-002-independent-product-reference-informed-capabilities--accepted). Phases are ordered by dependency; each applicable gate requires the declared Linux/macOS/Windows matrix, and unavailable runners remain blocked. No dates are assigned.

```mermaid
flowchart LR
  P0[0 Spikes] --> P1[1 System] --> P2[2 Graph and compiler] --> P3[3 Plugin and adapter]
  P3 --> P4[4 Tasks]
  P3 --> P5[5 Linker slice, dev, CSS, assets] --> P6[6 Build] --> P7[7 Routing and React] --> P8[8 API routers] --> P9[9 SSR and full-stack] --> P10[10 RSC]
  P4 --> P11[11 Quality, migration, release]
  P10 --> P11 --> P12[12 Vue, Solid]
```

## Before Phase 0

The owner approved the D-009 crate list, installed the MSVC toolchain, and froze `old/`. Do not repair the old implementation. Lightning CSS is the planned semantic backend subject to S3 qualification and separate dependency approval; `grass` is not approved.

## Phase 0: Spikes

Each spike is throwaway code with a written result. The fallback is decided in advance.

| Spike | Question                                                                                                    | Pass                                                                                | Fallback                                                                                                |
| ----- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| S1    | Does a `napi-rs` addon load and stay stable in Bun on all platforms, with async work and panic capture?     | 10,000 parallel transform calls, no leak or crash                                   | Worker process (D-005)                                                                                  |
| S2    | Can a Forge-owned Rust/Oxc linker preserve module semantics and generate chunks?                            | Differential ESM, CJS, cycles, live bindings, dynamic imports and source-map corpus | Diagnose unsupported inputs; no external linker fallback                                                |
| S3    | Does Lightning CSS meet Forge's semantic backend contract without compromising the lossless tree?           | Reproducible correctness, extension, map, size, license and maintenance evaluation  | Block CSS qualification and Phase 5 exit pending an explicit reviewed decision; no automatic substitute |
| S4    | Module runner: correct ESM semantics (cycles, live bindings, top-level await)? Is `Bun.ModuleGraph` usable? | Semantics suite identical to native Bun                                             | Process restart per change                                                                              |
| S5    | Does the Oxc Refresh transform preserve state with a Forge HMR client?                                      | State retained across edits in a browser test                                       | Adjust runtime; no Babel                                                                                |

## Phases

| Phase | Deliverable                                                                                                       | Exit gate                                                                                                                                |
| ----- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Workspace layout, boundary lint, `forge-base`, kernel loader, config, diagnostics, store, CLI skeleton, baselines | `forge doctor` and `forge config --explain` pass on all platforms; budgets recorded                                                      |
| 2     | Resolver, module graph, transforms, boundary rule, transform cache                                                | Resolution matches Bun on the corpus; golden transforms; boundary violations report chains                                               |
| 3     | Plugin host, adapter registry, conformance kit                                                                    | Sample plugin and adapter built from public API only                                                                                     |
| 4     | Workspace graph, hashing, scheduler, local and remote cache, filters, watch, prune                                | Required task-execution and cache rows U01-U15 pass; a signed remote round trip restores identical bytes; migration U16 remains Phase 11 |
| 5     | Minimal Forge linker slice for dependency pre-bundling, dev server, HMR, runner, CSS engine, assets               | Pre-bundle conformance plus browser edit, delete, rename, error, recovery and reconnect; S3 and CSS qualification must pass              |
| 6     | Linker, manifests, preview, library mode, deploy adapters                                                         | SPA and library fixtures build reproducibly; selected native build capability gates pass; SSR portions qualify later                     |
| 7     | Route IR, `router-tanstack`, `router-react-router` (SPA/data), `ui-react`, typegen                                | Differential matching and generation against pinned upstream; state-preserving refresh                                                   |
| 8     | `router-hono`, `router-express`, server build                                                                     | Route extraction and matching equal runtime behavior on the corpus                                                                       |
| 9     | Render contracts, SSR, streaming, prerender, TanStack Start, React Router Framework Mode                          | Hydration, server functions, middleware, private-code scan; legacy Start suite ported and green                                          |
| 10    | RSC environment, client/server references, actions                                                                | Flight browser suite; legacy Flight cases ported                                                                                         |
| 11    | Quality orchestration, `migrate`, `create`, docs, hardening, publishing                                           | Selected required native capabilities and promised compatibility subsets pass; security review; packed install; G11 / 1.0                |
| 12    | `ui-vue`, `ui-solid`, their router and Start variants                                                             | Same gates as Phases 7 and 9 for each                                                                                                    |

Phase 4 may run in parallel with Phases 5 and 6.

The tracks join at P06-06, which explicitly requires Phase 4 hashing/input/selection slices; G08's workspace preview additionally requires G04. P02-07/08 provide the minimal hook bridge and integrated native contract proof before broad Phase 3 implementation. Application verification starts alongside development/routing, and performance evidence is required at the first runnable milestone. See the ledger and [cross-engine engineering checkpoints](./ARCHITECTURE.md#13-cross-engine-engineering-contract).

Topology has its own [ordered work and acceptance matrix](./engines/topology/PLAN.md): scope/provider-contract review starts early; producer integration requires build/routing, and qualified HTTP/monolith and path-mounted fixtures require actual runtime and deployment providers. In-page remotes, frames, RPC, queues and mixed compositions require their own later adapter and end-to-end gates. A release must not claim any topology combination until that row's fixture passes. Full mixed-composition support remains an end goal, not a consequence of Phase 6 bundling.

Vite plugin compatibility begins only after the initial React Router and TanStack Router framework goals, including their applicable full-stack qualification, are met. Earlier phases implement only Forge-native extension contracts.

The engine `SPEC.md` files and shared `CONTRACTS.md` are draft design inputs, not approval to implement all phases. Resolve their cross-engine types, exact wire formats, framework-version matrices and remaining upstream source-review gaps through focused contract reviews and executable proofs before promoting an interface to stable.

## Working rules

- Vertical slices: each merge leaves `main` green and demonstrates one behavior.
- Test first for behavior; differential tests wherever an upstream oracle exists.
- A decision change updates `DECISIONS.md` in the same change.
- Support labels: `experimental` (unit tests only), `preview` (integration), `supported` (full gate).

## Program risks

| Risk                                  | Impact                          | Mitigation                                                                                                                             |
| ------------------------------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Scope exceeds capacity                | Nothing reaches 1.0             | G08 joins task/application tracks for an explicit SPA/API/workspace preview; create/verify and release qualification still require G11 |
| Bun behavior changes between releases | Runtime integration regressions | Test the minimum and latest Bun; isolate behind contracts                                                                              |
| Framework internals move              | Adapter breakage                | Pin tested ranges; differential tests; fail with a version diagnostic                                                                  |
| Oxc is pre-1.0                        | API churn                       | Exact pin; isolate integration in Rust compiler, resolver and owned-linker boundaries                                                  |
| "Own code only" inflates effort       | Slow parity                     | Peers for framework compilers; native replacements only when proven                                                                    |
| Windows path and watcher differences  | Late failures                   | Windows in every gate from Phase 1                                                                                                     |

## Release criteria for 1.0

All selected **R** capabilities pass their Forge-owned contracts and explicitly promised compatibility subsets; no open high-severity security finding; zero third-party npm runtime dependencies verified from packed artifacts; migration succeeds for the named Vite and Turborepo examples; documentation examples execute in CI. This is G11 in the canonical ledger, not a claim of upstream replicas or completion of later topology/framework work. The ledger also tracks initial topology gates, Phase 12 framework expansion and Phase 13 full mixed composition and separately reviewed extensions.
