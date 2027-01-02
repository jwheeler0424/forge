# Vue Engine: Plan

Program phase 12. A thin compile-only proof is done in phase 3 to keep contracts framework-neutral.

| ID    | Work                         | Acceptance                                              |
| ----- | ---------------------------- | ------------------------------------------------------- |
| VUE-0 | Compile-only proof (phase 3) | An SFC renders using public contracts only              |
| VUE-1 | Full block pipeline          | Source maps for each block; external blocks watched     |
| VUE-2 | HMR                          | Rerender keeps state; script reload behaves as upstream |
| VUE-3 | SSR and hydration            | No mismatch warnings; scoped styles correct             |
| VUE-4 | Router variants              | Legacy Vue Router and Start fixtures ported             |

**Exit gate:** adapter conformance plus the ported Vue suites.
