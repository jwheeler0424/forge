# Build Engine: Plan

Spike S2 in phase 0; core in phase 6; topology and server outputs in phases 8–9.

| ID    | Work                                   | Acceptance                                                   |
| ----- | -------------------------------------- | ------------------------------------------------------------ |
| BLD-1 | Linker contract and Bun implementation | S2 criteria as permanent tests                               |
| BLD-2 | Splitting, preload, CSS association    | Browser loads only needed chunks; no duplicate singletons    |
| BLD-3 | Manifest and atomic publish            | Killed build leaves previous output intact                   |
| BLD-4 | Reproducibility                        | Two clean builds in different directories are byte identical |
| BLD-5 | Preview and start                      | Correct caching headers, `base`, SPA fallback, `Host` check  |
| BLD-6 | Library mode                           | Packed library type-checks and runs in a consumer            |
| BLD-7 | Topology                               | Same tests pass against monolith and services                |
| BLD-8 | Deploy adapters                        | Container builds and boots; executable runs on each platform |
| BLD-9 | Analyze and budgets                    | Golden report                                                |

**Risk:** Bun linker limits discovered late. Mitigation: S2 uses a hard fixture; BLD-1 tests run against latest Bun in CI.
**Exit gate:** Phase 6 gate.
