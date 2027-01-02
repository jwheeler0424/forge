# Render Engine: Plan

Program phases 9 (SSR, functions, prerender) and 10 (RSC).

| ID    | Work                                    | Acceptance                                                               |
| ----- | --------------------------------------- | ------------------------------------------------------------------------ |
| RND-1 | Server entry, dev loading, build output | API and SSR apps share one contract                                      |
| RND-2 | Streaming lifecycle                     | Shell errors set status; aborts stop work; slow client gets backpressure |
| RND-3 | Asset injection with nonce              | No unstyled flash; strict CSP browser test                               |
| RND-4 | Server functions                        | Round trips, CSRF rejection, unknown ID, privacy scan                    |
| RND-5 | TanStack Start adapter                  | Legacy Start and middleware suites ported; runs without Vite installed   |
| RND-6 | React Router Framework Mode             | Loaders, actions, middleware, SSR, `ssr: false`                          |
| RND-7 | Prerender                               | Limits and collision tests                                               |
| RND-8 | RSC environments and manifests          | Flight browser suite, forms with and without JavaScript                  |

**Approach change from legacy:** middleware and validators are handled by environment-specific linking of the real modules, with export and call pruning only; Forge does not reconstruct middleware graphs. Shapes that cannot be pruned safely are errors that tell the user to split server code into a `.server` module.
**Risk:** framework internals. Mitigation: pinned ranges and upstream comparison fixtures.
**Exit gate:** Phase 9 and 10 gates.
