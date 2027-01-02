# Render Engine: Plan

Program phases 9 (SSR, functions, prerender) and 10 (RSC).

| ID    | Work                                    | Acceptance                                                                                                                                                  |
| ----- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RND-1 | Server entry, dev loading, build output | API and SSR apps share one contract                                                                                                                         |
| RND-2 | Streaming lifecycle                     | Shell errors set status; aborts stop work; slow client gets backpressure                                                                                    |
| RND-3 | Asset injection with nonce              | No unstyled flash; strict CSP browser test; release-qualified groups distinguish colliding local IDs across producers and reject stale or swapped artifacts |
| RND-4 | Server functions                        | Round trips, CSRF rejection, unknown ID, privacy scan                                                                                                       |
| RND-5 | TanStack Start adapter                  | Legacy Start and middleware suites ported; runs without Vite installed                                                                                      |
| RND-6 | React Router Framework Mode             | Real request data, framework dispatch, redirects, errors, loaders, actions, middleware, SSR, non-render responses and `ssr: false`; no fabricated matches   |
| RND-7 | Prerender                               | Limits and collision tests                                                                                                                                  |
| RND-8 | RSC environments and manifests          | Flight browser suite, forms with and without JavaScript; reject missing, stale, swapped and cross-snapshot exact chunk/export references                    |

**Approach change from legacy:** middleware and validators are handled by environment-specific linking of the real modules, with export and call pruning only; Forge does not reconstruct middleware graphs. Shapes that cannot be pruned safely are errors that tell the user to split server code into a `.server` module.
**Risk:** framework internals. Mitigation: upstream comparison fixtures for each explicitly qualified framework/adapter/renderer and reference-producer version tuple; untested combinations remain unsupported. Exercise partial route graphs and generation switches using the [routing](../routing/SPEC.md) and [build](../build/SPEC.md) contracts. Compose independent host and remote releases with different generations through supported SSR/hydration, retaining revision and release pins during streams. Test the single-application path and old browsers contacting backend or server-function endpoints after activation and rollback, including policy-qualified compatible dispatch and explicit failure or reload when unsupported; follow [topology](../topology/SPEC.md) rather than assuming universal compatibility.
**Exit gate:** Phase 9 and 10 gates.
