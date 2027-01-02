# Plugin Engine: Architecture

## Contract

The authoritative draft hook types, results, filters, lifecycle, staged asset emission and context are in [SPEC](./SPEC.md). Additional APIs for configuration or HMR decisions require an explicit contract before they are exposed; they are not implied by this overview. Vite plugin compatibility is deferred beyond the initial framework milestone and is not implied by the native API.

## Semantics

| Hook              | Mode                      | Notes                                                          |
| ----------------- | ------------------------- | -------------------------------------------------------------- |
| `resolve`, `load` | first handled result wins | Explicit `pass` continues                                      |
| `transform`       | sequential chain          | Shared `SourceMap` distinguishes map, identity and unavailable |
| lifecycle         | sequential                | Disposers run in reverse order                                 |

Order: `pre`, `normal`, `post`; within an order, adapter plugins precede user plugins and declaration order breaks ties. Forge transforms occupy an explicitly declared position in that effective order. `forge plugins` prints the effective order per environment.

## Virtual modules
Public IDs are `virtual:<plugin>/<name>`; the owning plugin resolves and loads them without filesystem resolution. Environment, query, attributes, content, dependencies and watches participate in graph identity and invalidation.

## Emitted assets
The host captures emission bytes and owner at the call boundary, seals a generation-scoped snapshot before linking, and exposes opaque placeholder IDs plus explicit occurrence positions. Transforms carry or explicitly remove occurrences; literal-aware JS and structured CSS/HTML rewrites compose maps and escape the final URL. The [assets](../assets/SPEC.md) and [build](../build/SPEC.md) contracts materialize, validate and publish those captures, not textual placeholder searches. Cancellation blocks Forge-controlled late results and publication, not arbitrary plugin side effects.

## Filtering
The spec's exact and anchored glob ID patterns and environment filters may be compiled into the kernel without changing their semantics. A missing filter matches all inputs. Missing file and directory watches must detect later creation; future filter forms require a versioned contract and evidence before use.

## Caching
The descriptor declares a complete fingerprint or `uncacheable`; a fingerprint must account for relevant plugin version, options and implementation as well as declared dependencies. Non-serializable or undeclared inputs without a defensible fingerprint disable affected cache reuse, with a diagnostic.

## Isolation and errors
Calls are attributed and timed; a timeout can stop waiting only when the host can run and cannot preempt synchronous JavaScript. Trusted host plugins are not sandboxed. Thrown errors become `FORGE_PLG_HOOK` diagnostics. One plugin instance per build; environment-specific state must be keyed by environment ID. Lifecycle calls are serialized, and initialized instances dispose once in reverse order even when cleanup fails.
