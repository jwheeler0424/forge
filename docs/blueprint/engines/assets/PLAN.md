# Assets Engine: Plan

Program phases 5–6.

| ID    | Work                  | Acceptance                                                             |
| ----- | --------------------- | ---------------------------------------------------------------------- |
| AST-1 | Queries and `new URL` | Same URL in browser and SSR under a non-root `base`                    |
| AST-2 | HTML parse and inject | Untouched bytes preserved; multi-page fixture                          |
| AST-3 | Public directory      | Collision errors; dotfiles denied                                      |
| AST-4 | Workers and Wasm      | Dev and production browser tests                                       |
| AST-5 | Manifest schema       | Versioned; validated by consumers                                      |
| AST-6 | Serving security      | Traversal, encoded traversal, symlink, and Windows path cases rejected |

**Risk:** a partial HTML parser mis-handling edge markup. Mitigation: support the documented entry subset, reject what is ambiguous, test against the html5lib tokenizer cases.
**Exit gate:** asset rows of the Vite matrix.
