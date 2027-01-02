# Dev Engine: Plan

Spikes S4, S5 in phase 0; core phase 5.

| ID    | Work                                    | Acceptance                                                              |
| ----- | --------------------------------------- | ----------------------------------------------------------------------- |
| DEV-1 | Server, security checks, module serving | Forged `Host` and cross-origin socket rejected                          |
| DEV-2 | Pre-bundling                            | React and a CommonJS library work; cache invalidates on lockfile change |
| DEV-3 | Watcher                                 | Add, edit, delete, rename, atomic save, branch switch on all platforms  |
| DEV-4 | HMR server and client                   | Propagation cases, including cycles and partial accept                  |
| DEV-5 | Overlay and log forwarding              | Injection attempt in an error message renders as text                   |
| DEV-6 | Module runner                           | Spike S4 suite; no memory growth over 1,000 edits with restart ceiling  |
| DEV-7 | Proxy, HTTPS, base                      | Integration tests                                                       |
| DEV-8 | Multi-app under `forge dev`             | One failing app does not stop others                                    |

## Contract gates

- DEV-1: Start with a broken, unvisited lazy route; a partial snapshot records frontier while a working route and unrelated edits succeed. Requesting the broken route reports its diagnostic without mutating the old snapshot, and production closed static coverage catches it while reporting unknown and external edges. Test on-demand lazy resolution, import promise, namespace, attributes and errors, authorization, snapshot publication and immutable target URL assignment. Attempt direct and transitive server-only imports, source maps with private `sourcesContent`, paths and diagnostics; no private bytes reach the browser.
- DEV-1/DEV-2: Pause transforms and optimizer runs across edits, discovery, cancellation, runtime preparation and shutdown; no obsolete result publishes, pollutes current cache or overwrites diagnostics. Discover a dependency during a run and a lazy request; verify batching, interop, stable old URLs or explicit reload, and last-good on failure.
- DEV-4: Browser-test self and single-dependency acceptance, callback arguments and deterministic order, multiple dispose handlers and persistent data, prune/reintroduction, invalidate propagation, custom events and disconnected sends. Cover thrown and rejected callbacks, failed imports, CSS load failure, cycles, and unsupported acceptance forms.
- DEV-4: The initial native HMR contract excludes dependency arrays and export-level acceptance. Before promoting required parity row V03, specify a versioned extension for those behaviors and pass pinned browser fixtures for arrays, partial exports, re-exports and invalidation. The initial subset alone cannot satisfy that row; this does not introduce Vite plugin compatibility.
- DEV-4: Before claiming immutable URL or singleton guarantees, prove the SCC construction for cyclic graphs and browser-test singleton object identity and URL stability across unrelated generations and lazy imports, and singleton sharing within a newly reloaded page. Exercise multiple-member SCCs with outgoing dependencies, deterministic member assignment before rewriting, final artifact verification, changed dependencies, distinct logical identities and URL collision rejection. Test reload only with a valid representable graph, fail-closed publication otherwise, and no mixed generations.
- DEV-4/DEV-6: Hold old request, runtime and client leases across a configuration-session swap; exercise failed preparation, acknowledgment isolation, old lazy fetches, deadline abort or reload, disconnect grace expiry, stale responses and eventual collection after leases end. Simulate an asynchronously stuck host plugin and verify independent cleanup and incomplete-termination reporting; observe a host-blocking plugin externally without assuming in-process progress. Claim bounded termination only with isolation and supported platform mechanisms.
- DEV-6: Verify Bun runner preparation and drain failures leave last-good serving; HMR cannot roll back app side effects. Keep the existing 1,000-edit resource gate.

**Risks:** unbundled request waterfalls, bundled rebuild cost and watcher reliability. Measure fixture L and representative small/large apps before selecting any bundled mode; see [development research](../../research/DEVELOPMENT.md#measurement-plan). Full bundled dev remains later, not a presumed solution.
**Exit gate:** Phase 5 browser suite on Chromium, Firefox, and WebKit plus the contract gates above. Vite plugin compatibility is deferred.
