# Quality Engine: Plan

Program phase 11. Forge's own repository uses `bun test/lint/fmt/check` from phase 1.

| ID    | Work                                  | Acceptance                                                                                  |
| ----- | ------------------------------------- | ------------------------------------------------------------------------------------------- |
| QLT-1 | Command wrappers and task definitions | Cached second run; exit codes preserved                                                     |
| QLT-2 | Test preload                          | Aliases, virtual modules, and CSS modules behave as in the app                              |
| QLT-3 | Type generation before check          | Clean checkout type-checks with one command                                                 |
| QLT-4 | Affected tests                        | Never omits a test that imports a changed module (property test); config changes select all |
| QLT-5 | Browser integration                   | Server readiness and teardown on failure                                                    |
| QLT-6 | `verify` and CI preset                | Machine-readable report                                                                     |

**Risk:** affected selection missing runtime-only dependencies. Mitigation: declared `testInputs` and a scheduled full run.
**Exit gate:** a scaffolded project passes `forge verify` with no manual setup.
