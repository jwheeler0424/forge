# Assessment of the Existing Forge Codebase

Basis: all files in `docs/` and `tasks/`, the root README and NOTES, and a reading of the core source (plugin host, bundler, cache, task runner, graph, topology compiler, dev server, route plugins, compiler entry points). The large TanStack Start modules were surveyed by size and documentation, not read line by line.

## What exists

| Area                                       | Location                                                 | Size               | Assessment                                       |
| ------------------------------------------ | -------------------------------------------------------- | ------------------ | ------------------------------------------------ |
| CLI                                        | `bin/forge.ts`                                           | ~1,100 lines       | Monolithic; imports framework internals directly |
| TanStack Start support                     | `src/plugins/tanstack-start*.ts`, `tanstack-flight-*.ts` | >9,000 lines       | Deep, well-tested, narrowly bounded              |
| TanStack Router                            | `src/plugins/tanstack-router*.ts`                        | ~1,160 lines       | Useful discovery and naming logic                |
| Start compiler                             | `crates/forge-start-compiler`                            | ~10,000 lines Rust | Strong Oxc usage; framework-specific             |
| Compiler tests                             | `crates/forge-start-compiler/tests`                      | ~6,300 lines       | Valuable behavior corpus                         |
| Core (plugin, graph, cache, tasks, config) | `src/`                                                   | small modules      | Prototypes of the right concepts                 |
| Fixtures                                   | `tests/apps`                                             | 19 frameworks      | Most prove registration, not support             |

## Keep (as design input or test corpus)

- Rust + Oxc, `unsafe_code = "forbid"`, exact version pins.
- Zero runtime npm dependencies.
- Plugin phases `pre`/`normal`/`post`.
- Workspace task planning: caret dependencies that pass through script-less packages, cycle reporting.
- Generation-based hot swap, and "keep the last good generation" on failed rebuilds.
- Fail-closed diagnostics and the privacy rule that server source must never reach browser output.
- The TanStack Start, Flight, middleware, and CSS HMR test suites.
- Honest, bounded support claims backed by executable gates.

## Do not carry forward

| Problem                                  | Evidence                                                              | Replacement                                          |
| ---------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------- |
| Core is not framework-agnostic           | `bin/forge.ts` imports Start build, React Refresh, and Flight modules | Adapters behind contracts                            |
| Framework support by reconstructing code | Opaque-middleware plan; long lists of rejected shapes                 | Per-environment graphs and native ESM linking        |
| No real environment model                | Graph edges carry a `kind`; build options carry `target`              | D-013                                                |
| Transform hooks see only id and code     | `plugin-types.ts`                                                     | Hook filters, environment, source maps, dependencies |
| Subprocess compiler transport            | `forge-start-compiler` CLI                                            | D-005                                                |
| Framework plugins that are placeholders  | `react-router.ts` returns an empty route list                         | Routing engine and dialects                          |

## Defects found during review

These are in the legacy code. They are recorded here and not changed by this documentation work.

1. **Path traversal on cache restore (security).** `ContentCache.restore` returns file names taken from the remote payload, and `WorkspaceTaskRunner.runCached` writes `${packageRoot}/${path}` without validating them. A malicious or compromised remote cache can write outside the package.
2. **Unauthenticated remote artifacts (security).** `HttpRemoteCache` performs no integrity or signature verification, and a remote hit takes precedence over the local entry.
3. **Binary outputs corrupted.** The task runner reads outputs with `.text()` and stores strings.
4. **Dev server does not validate `Host` (security).** Origin is checked for the WebSocket upgrade only; HTTP requests are open to DNS rebinding.
5. **Over-broad restart matching.** `SingletonAnalyzer.matches` also uses `includes(pattern)`, so a pattern `db` matches any path containing those letters.

Fix 1, 2, and 4 in the legacy code if it will be used before it is replaced.

## Documentation drift

`old/docs/ARCHITECTURE.md` describes a v1.0 design that the code only partly implements, and `tasks/todo.md` and `tasks/full-tanstack-parity-todo.md` disagree on whether some parity items are complete. The blueprint supersedes both for new work; existing docs continue to describe the legacy package.
