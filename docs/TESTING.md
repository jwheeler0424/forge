# Testing

## Scripts

```bash
bun run test:all
bun run test:unit
bun run test:e2e
bun run build
bun --check
```

## Unit and Edge Suites

`tests/exhaustive-edge-cases.test.ts` covers configuration, plugins, boundaries, graph, cache, and task failures.

`tests/vite-turborepo-e2e.test.ts` covers Vite/Turborepo compatibility behavior.

`tests/framework-matrix.test.ts` covers framework registration and 19 example fixtures.

`tests/release-e2e.test.ts` covers HMR, watch, CLI, build, migration, and package build behavior.

## HMR Testing

Test:

- WebSocket open
- WebSocket close
- Cross-origin upgrade rejection
- Update payload
- Restart payload
- Error payload
- Watch coalescing
- Client removal

## Cache Testing

Test:

- Same input/key reuse
- Changed file content
- Changed environment
- Changed tool version
- Cache miss
- Cache hit
- Output restoration
- Persistent task cache bypass

## Task Testing

Test:

- Topological order
- Parallel limit
- Duplicate tasks
- Unknown dependencies
- Dependency cycles
- Task failure exit codes
- Package working directories

## Framework Testing

An example qualifies only when a real app exercises the supported framework version through Forge. Contract fixtures and file-existence checks remain useful, but they do not prove framework support. Record each capability as verified, not applicable with a reason, or open; do not skip a failed gate to claim support.

| Level                      | Required evidence                                                                                                                                                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Unit                       | Config and diagnostics, route/entry generation, transforms and source maps, boundary classification, duplicates and invalid inputs. Use table-driven edge cases.                                                         |
| Integration                | Real framework/runtime imports and plugin output; route add/rename/delete, loader success/failure, invalid imports, dynamic assets and workspace package resolution.                                                     |
| Browser E2E                | Serve through Forge. Check navigation, deep links, not-found/error states, hydration or resume where applicable, edit/reload and recovery after compile errors. Exercise SSR, streaming and server calls when supported. |
| Production and release     | Build, start or serve the emitted output, assert HTTP and asset behavior, and use packed Forge in an isolated install. Run supported runtime ranges on Linux and Windows before promotion.                               |
| Regression and performance | Retain a test for each fixed failure. Track representative startup, rebuild and resource budgets; add concurrency, repeated-edit and artifact-isolation cases where applicable.                                          |

Start with Router and Start before promoting the remaining frameworks. The [Router app](../tests/apps/tanstack-router/README.md) has an explicit `bun run test:conformance` command for browser bundle output and real Router memory-history scenarios. Missing dependencies fail the command rather than silently skipping coverage. It is not a browser E2E suite. The [Start app](../tests/apps/tanstack-start/README.md) has real build-and-serve coverage, but has not passed every qualification gate.

### Selected Linux Gates

On Linux x86_64, the Start compiler tests passed with Rust 1.98.1 (103 passed). The following selected Bun 1.5.0 tests passed; run the first three commands from their respective example directories and the last from the repository root:

```bash
bun test --no-env-file ./conformance.spec.ts -t '^(?!renders and typechecks a Vue SFC companion)'
bun test --no-env-file ./runtime.test.ts -t '^(Forge rejects .* Vue SFC scripts|Forge supplies the Vue Start default entries|Forge CLI builds and starts the Vue fixture|builds and renders with the official Vue Start production server)'
bun test --no-env-file ./runtime.test.ts -t '^(compiles Solid JSX separately|builds and renders with the official Solid Start production server|Forge links Solid file routes|Forge CLI builds and starts Solid Start)'
bun test --no-env-file ./tests/tanstack-native.test.ts ./tests/tanstack-rust-transport.test.ts
```

The commands cover Router non-browser (5), Vue Start (7), Solid Start non-browser (4), and TanStack native/transport (32). These are selected gates, not unrestricted framework qualification or complete suite results.

The [Router browser conformance suite](../tests/apps/tanstack-router/browser-conformance.spec.ts) also passed three tests with Chromium 156.0.8078.159 in an isolated Linux container. Selected Start browser tests passed for React (4), Vue (5), and Solid (4), using Bun 1.5.0 and Rust 1.98.1. The temporary test snapshots configured `/usr/bin/chromium` with `--no-sandbox`; these were not runs of the unmodified browser configuration.

Subsequent unfiltered runs in an isolated Linux x86_64 `oven/bun:1.5.0` container with Rust 1.98.1 and Chromium 156 passed these suites (commands shown from the repository root):

```bash
bun test --no-env-file ./tests/apps/tanstack-router-non-react/conformance.spec.ts
bun test --no-env-file ./tests/apps/tanstack-start-vue/runtime.test.ts
bun test --no-env-file ./tests/apps/tanstack-start-solid/runtime.test.ts
bun test --no-env-file ./tests/apps/tanstack-start/browser-conformance.spec.ts
bun test --no-env-file ./tests/apps/tanstack-start/browser-chunks.spec.ts
```

Respectively, these passed 10 tests / 108 assertions, 12 / 97, 8 / 71, 3 / 11, and 1 / 26. The read-only container used a writable tmpfs snapshot and a temporary Chromium `--no-sandbox` launcher. Dependencies were reused, not freshly installed; root Bun types were initially missing and were copied into the temporary snapshot. These are suite-specific results, not qualification of all Linux frameworks, runtime versions, or edge cases, and not full parity.

The earlier isolated [packed-package smoke](../tests/release-e2e.test.ts) passed on Linux and Windows for TanStack Router and Start build-and-serve paths. Other Linux browser gates and complete framework suites remain unverified; these results do not establish full parity.

## RSC Testing

Test:

- `use client`
- `use server`
- Server Action extraction
- Client/server import bleed
- `.client.*` imports
- `.server.*` imports
- Flight stream chunks

## Package Testing

Test:

- `package.json` bin mapping
- Zero runtime dependencies
- Tarball pack contents
- Local project install
- `bunx` resolution
- Global package resolution
- CLI `--version`
