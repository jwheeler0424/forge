# Solid Engine: Plan

Program phase 12.

| ID    | Work                                   | Acceptance                                                     |
| ----- | -------------------------------------- | -------------------------------------------------------------- |
| SLD-1 | Preset-based transform per environment | DOM, hydratable, and SSR fixtures                              |
| SLD-2 | HMR                                    | State behavior equals `vite-plugin-solid` on the same fixtures |
| SLD-3 | Streaming SSR and hydration            | No mismatches; Suspense boundaries stream                      |
| SLD-4 | Router and Start variants              | Legacy Solid suites ported                                     |
| SLD-5 | Native transform (post-1.x)            | Differential equality over the corpus                          |

**Exit gate:** adapter conformance plus the ported Solid suites.
