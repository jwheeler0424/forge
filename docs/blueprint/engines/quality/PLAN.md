# Quality Engine: Plan

Comprehensive release qualification is phase 11, not the first application integration. Phase 1 establishes the repository contract/CI harness; P05-07 adds application preload and browser readiness/teardown; P07-05 wires route/type generation before checking and conservative affected-test preparation. Command availability is qualified by toolchain preflight. Progress is owned by [IMPLEMENTATION_PLAN.md](../../../../IMPLEMENTATION_PLAN.md).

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
