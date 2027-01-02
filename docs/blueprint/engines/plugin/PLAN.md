# Plugin Engine: Plan

Program phase 3; `devServer`/`hotUpdate` land in phase 5, `bundle` in phase 6.

| ID    | Work                                                         | Acceptance                                                  |
| ----- | ------------------------------------------------------------ | ----------------------------------------------------------- |
| PLG-1 | Types, registration, validation, ordering                    | Duplicate name, wrong API major, missing filter are errors  |
| PLG-2 | Kernel-side filter matching                                  | Benchmark: unmatched modules cause zero JS calls            |
| PLG-3 | resolve/load/transform, virtual modules, source-map chaining | Breakpoint maps to original source through three transforms |
| PLG-4 | Fingerprints and cache integration                           | Changing an option invalidates only affected modules        |
| PLG-5 | Timeouts, attribution, inspection                            | A hanging hook names plugin and module                      |
| PLG-6 | Author guide with executed examples                          | Examples run in CI                                          |

**Risk:** chatty plugins dominate build time. Mitigation: mandatory filters and per-plugin timing in summaries.
**Exit gate:** a sample plugin uses every phase-3 hook through public exports only.
