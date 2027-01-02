# Compiler Engine: Plan

Program phase 2; passes in phases 7, 9, 10.

Detailed work inventory only; [IMPLEMENTATION_PLAN.md](../../../../IMPLEMENTATION_PLAN.md) owns progress and scheduling. Language semantics and Forge's explicit transform contracts govern acceptance; reference tools are comparison fixtures, not the compiler specification.

| ID    | Work                                     | Acceptance                                                                                         |
| ----- | ---------------------------------------- | -------------------------------------------------------------------------------------------------- |
| CMP-1 | Batch compile: TS, JSX, define, maps     | Golden output; non-ASCII map positions correct                                                     |
| CMP-2 | Module facts                             | Aliases, re-exports, type-only, dynamic imports and binding-aware literal/computed require covered |
| CMP-3 | `import.meta.env`, `glob`, HMR detection | Forge contract cases pass; adopted Vite/Bun comparisons and intentional differences are documented |
| CMP-4 | Module runner transform                  | Spike S4 semantics suite                                                                           |
| CMP-5 | `remove/keep/split-export`               | Side effects preserved; dead imports removed only when proved                                      |
| CMP-6 | `replace-call`, `register-references`    | Cases ported from the legacy compiler tests                                                        |
| CMP-7 | Minify and isolated declarations         | Differential execution tests                                                                       |
| CMP-8 | Fuzzing                                  | No panics in a sustained corpus run                                                                |

**Reuse:** binding analysis ideas and fixtures from `crates/forge-start-compiler`; not its framework-specific lowering structure.
**Risk:** removing code with side effects. Mitigation: conservative `sideEffects`, execution-equivalence tests.
**Exit gate:** Phase 2 gate plus CommonJS binding, unknown-target and external-policy cases in the [specification](SPEC.md).
