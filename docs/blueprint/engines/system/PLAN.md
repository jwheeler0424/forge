# System Engine: Plan

Program phases 0–1 ([PLAN](../../PLAN.md)).

| ID    | Work                                                        | Acceptance                                                                     |
| ----- | ----------------------------------------------------------- | ------------------------------------------------------------------------------ |
| SYS-1 | Cargo workspace, Bun workspace, engine import-boundary test | A forbidden import fails CI                                                    |
| SYS-2 | Spike S1 and kernel loader                                  | Loads on all platforms; ABI mismatch and missing binary give clear diagnostics |
| SYS-3 | `forge-base`: paths, spans, diagnostics, blake3             | Property tests for traversal, UNC, junction, and case cases                    |
| SYS-4 | Diagnostics sink and renderers                              | Golden pretty and JSON output; stable ordering                                 |
| SYS-5 | Config schema, discovery, evaluation, merge, `--explain`    | Precedence table tests; unknown key suggests the right one                     |
| SYS-6 | Env layering and public filter                              | A private value never appears in a browser define                              |
| SYS-7 | Store with atomic writes and eviction                       | Concurrent writers and a killed process leave no corrupt reads                 |
| SYS-8 | Process supervisor                                          | No orphans after Ctrl-C, including grandchildren on Windows                    |
| SYS-9 | CLI, `doctor`, tracing, baseline fixtures                   | Budgets in ARCHITECTURE §10 recorded                                           |

**Tests:** unit, property, cross-platform integration.
**Risks:** addon loading on musl and Windows (S1); watcher differences (owned by dev, abstraction here).
**Exit gate:** Phase 1 gate, plus a fuzz run on `SafePath` with no escape.
