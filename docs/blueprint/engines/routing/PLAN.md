# Routing Engine: Plan

Program phases 7 (client routers), 8 (API routers), 9 (full-stack).

| ID    | Work                                                             | Acceptance                                                                                                                   |
| ----- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| RTE-1 | IR, path parsers, validation                                     | Property tests: parse/print round trip                                                                                       |
| RTE-2 | Ranked and ordered static candidates, `match` explain            | Differential: sound candidate and completeness claims against upstream on generated URL corpora; opaque cases remain partial |
| RTE-3 | TanStack file, config, and code sources; tree and type generator | Semantic equality with the pinned upstream generator; type tests pass; legacy fixtures ported                                |
| RTE-4 | React Router config, fs, and data-object sources; typegen        | Types match upstream `typegen` on fixtures                                                                                   |
| RTE-5 | Watch-driven regeneration                                        | Add, rename, delete without restart; no write on no-op                                                                       |
| RTE-6 | Split and preload plans                                          | Lazy routes load their chunk and CSS only                                                                                    |
| RTE-7 | Hono static extraction and introspection                         | Supported static and introspected registrations agree with `app.routes`; unresolved cases remain opaque                      |
| RTE-8 | Express static extraction and recording wrapper                  | Static candidate claims are sound; framework dispatch matches live behavior including `next('route')`                        |
| RTE-9 | Export formats                                                   | Schema-validated output                                                                                                      |

**Order:** TanStack first (richest conventions), React Router second to prove the contract is not TanStack-shaped, then the two registration-order routers to prove it is not file-router-shaped.
**Dispatch integration:** With the [render engine](../render/SPEC.md), test original request data and framework-owned middleware, redirects, errors and actions, including partial graphs, non-render responses and generation switches. Never synthesize matched routes from static candidates. Pin and test each framework/adapter/renderer version tuple; untested tuples are unsupported.
**Risks:** upstream convention changes (pin, differential tests); dynamic registration (report opaque, never guess).
**Exit gate:** Phase 7 and 8 gates.
