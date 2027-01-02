# Graph Engine: Plan

Program phase 2.

| ID    | Work                       | Acceptance                                                                     |
| ----- | -------------------------- | ------------------------------------------------------------------------------ |
| GRF-1 | Environment-aware resolver | Agrees with `Bun.resolveSync` on a differential corpus; differences documented |
| GRF-2 | Crawl and model            | 10,000-module fixture within budget; deterministic export                      |
| GRF-3 | Incremental update         | Random edit sequences equal a clean crawl (property test)                      |
| GRF-4 | Boundary rules with chains | Transitive leak shows the full chain; pruned code does not trigger             |
| GRF-5 | `why`, cycles, export      | Golden output                                                                  |
| GRF-6 | Package tag boundaries     | Undeclared and forbidden imports reported                                      |

**Risk:** Windows case-insensitivity and junctions yielding duplicate nodes. Mitigation: canonical keys in `forge-base`, Windows fixtures.
**Exit gate:** Phase 2 gate.
