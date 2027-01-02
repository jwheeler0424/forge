# Assets Engine: Plan

Program phases 5–6.

| ID    | Work                         | Acceptance                                                                                                                                                               |
| ----- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AST-1 | Queries and `new URL`        | Same URL in browser and SSR under a non-root `base`                                                                                                                      |
| AST-2 | HTML parse and inject        | Untouched bytes preserved; multi-page fixture                                                                                                                            |
| AST-3 | Public directory             | Collision errors; dotfiles denied                                                                                                                                        |
| AST-4 | Workers and Wasm             | Dev and production browser tests                                                                                                                                         |
| AST-5 | Manifest schema              | Versioned; validated by consumers; composition groups bind local IDs to release, owner, environment, snapshot and producer version, rejecting stale or swapped artifacts |
| AST-6 | Serving security             | Traversal, encoded traversal, symlink, and Windows path cases rejected                                                                                                   |
| AST-7 | Plugin asset materialization | Pinned captured bytes, repeated references, context escaping, maps, all output collisions and cancellation verified through build publication                            |

**Risk:** a partial HTML parser mis-handling edge markup. Mitigation: support the documented entry subset, reject what is ambiguous, test against the html5lib tokenizer cases.
**Exit gate:** asset rows of the Vite matrix and the native plugin emission integration fixture in [SPEC](./SPEC.md), plus colliding IDs from independent releases, pinned SSR/hydration assets and old-browser access across activation and rollback; asset behavior does not imply Vite plugin API compatibility.
