# Adapter Engine: Plan

Program phase 3; each contract is finalized in its owner's phase.

| ID    | Work                                    | Acceptance                                                   |
| ----- | --------------------------------------- | ------------------------------------------------------------ |
| ADP-1 | Descriptor, registry, cardinality rules | Two `framework` adapters fail with both names                |
| ADP-2 | Probe, detection, selection report      | Detection executes no project code                           |
| ADP-3 | Peer resolution and version diagnostics | Works with isolated and hoisted installs                     |
| ADP-4 | `AppPlan` schema and validation         | An invalid plan fails before any transform                   |
| ADP-5 | Conformance harness                     | A deliberately broken adapter fails with a named requirement |
| ADP-6 | Core purity test                        | CI fails if core source mentions a framework package name    |

**Risk:** contracts designed before two implementations exist are wrong. Mitigation: a contract stays `preview` until two adapters implement it (router: TanStack and React Router first, then Hono).
**Exit gate:** Phase 3 gate.
