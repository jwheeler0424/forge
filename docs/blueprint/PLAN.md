# Program Plan

Phases are ordered by dependency. A phase is complete when its exit gate passes on Linux, macOS, and Windows; no dates are assigned. Engine-level work items are in each engine's `PLAN.md`.

```mermaid
flowchart LR
  P0[0 Spikes] --> P1[1 System] --> P2[2 Graph and compiler] --> P3[3 Plugin and adapter]
  P3 --> P4[4 Tasks]
  P3 --> P5[5 Dev, CSS, assets] --> P6[6 Build] --> P7[7 Routing and React] --> P8[8 API routers] --> P9[9 SSR and full-stack] --> P10[10 RSC]
  P4 --> P11[11 Quality, migration, release]
  P10 --> P11 --> P12[12 Vue, Solid]
```

## Before Phase 0 (owner actions)

1. Approve the Rust crate allowlist (D-009).
2. Install the `x86_64-pc-windows-msvc` toolchain (D-007).
3. Decide whether to patch the legacy defects in [CURRENT-STATE](./research/CURRENT-STATE.md).
4. Confirm the legacy freeze (D-001).

## Phase 0: Spikes

Each spike is throwaway code with a written result. The fallback is decided in advance.

| Spike | Question                                                                                                    | Pass                                                                   | Fallback                   |
| ----- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | -------------------------- |
| S1    | Does a `napi-rs` addon load and stay stable in Bun on all platforms, with async work and panic capture?     | 10,000 parallel transform calls, no leak or crash                      | Worker process (D-005)     |
| S2    | Can Bun.build serve as linker?                                                                              | D-011 exit criteria on a 1,000-module app with dynamic imports and CSS | Forge linker on Oxc        |
| S3    | Can Bun process single CSS inputs with modules, targets, and maps?                                          | Output and maps match expectations on the CSS corpus                   | Own lowering passes        |
| S4    | Module runner: correct ESM semantics (cycles, live bindings, top-level await)? Is `Bun.ModuleGraph` usable? | Semantics suite identical to native Bun                                | Process restart per change |
| S5    | Does the Oxc Refresh transform preserve state with a Forge HMR client?                                      | State retained across edits in a browser test                          | Adjust runtime; no Babel   |

## Phases

| Phase | Deliverable                                                                                                       | Exit gate                                                                                       |
| ----- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 1     | Workspace layout, boundary lint, `forge-base`, kernel loader, config, diagnostics, store, CLI skeleton, baselines | `forge doctor` and `forge config --explain` pass on all platforms; budgets recorded             |
| 2     | Resolver, module graph, transforms, boundary rule, transform cache                                                | Resolution matches Bun on the corpus; golden transforms; boundary violations report chains      |
| 3     | Plugin host, adapter registry, conformance kit                                                                    | Sample plugin and adapter built from public API only                                            |
| 4     | Workspace graph, hashing, scheduler, local and remote cache, filters, watch, prune                                | Turborepo matrix **R** rows pass; a signed remote round trip restores identical bytes           |
| 5     | Dev server, HMR, runner, CSS engine, assets                                                                       | Browser suite: edit, delete, rename, error, recovery, reconnect                                 |
| 6     | Linker, manifests, preview, library mode, deploy adapters                                                         | SPA and library fixtures build reproducibly; Vite matrix build rows pass                        |
| 7     | Route IR, `router-tanstack`, `router-react-router` (SPA/data), `ui-react`, typegen                                | Differential matching and generation against pinned upstream; state-preserving refresh          |
| 8     | `router-hono`, `router-express`, server build                                                                     | Route extraction and matching equal runtime behavior on the corpus                              |
| 9     | Render contracts, SSR, streaming, prerender, TanStack Start, React Router Framework Mode                          | Hydration, server functions, middleware, private-code scan; legacy Start suite ported and green |
| 10    | RSC environment, client/server references, actions                                                                | Flight browser suite; legacy Flight cases ported                                                |
| 11    | Quality orchestration, `migrate`, `create`, docs, hardening, publishing                                           | Every **R** row green; security review; packed install test; 1.0                                |
| 12    | `ui-vue`, `ui-solid`, their router and Start variants                                                             | Same gates as Phases 7 and 9 for each                                                           |

Phase 4 may run in parallel with Phases 5 and 6.

## Working rules

- Vertical slices: each merge leaves `main` green and demonstrates one behavior.
- Test first for behavior; differential tests wherever an upstream oracle exists.
- A decision change updates `DECISIONS.md` in the same change.
- Support labels: `experimental` (unit tests only), `preview` (integration), `supported` (full gate).

## Program risks

| Risk                                  | Impact                    | Mitigation                                                                           |
| ------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------ |
| Scope exceeds capacity                | Nothing reaches 1.0       | Strict phase order; Phases 1–8 are a shippable SPA/API/monorepo product on their own |
| Bun behavior changes between releases | Linker or CSS regressions | Test the minimum and latest Bun; isolate behind contracts                            |
| Framework internals move              | Adapter breakage          | Pin tested ranges; differential tests; fail with a version diagnostic                |
| Oxc is pre-1.0                        | API churn                 | Exact pin; only `forge-compile` and `forge-resolve` touch it                         |
| "Own code only" inflates effort       | Slow parity               | Peers for framework compilers; native replacements only when proven                  |
| Windows path and watcher differences  | Late failures             | Windows in every gate from Phase 1                                                   |

## Release criteria for 1.0

All **R** parity rows green; no open high-severity security finding; zero third-party runtime dependencies verified from the packed tarballs; migration succeeds on the example Vite and Turborepo projects; documentation examples executed in CI.
