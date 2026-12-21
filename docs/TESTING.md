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

Start with Router and Start before promoting the remaining frameworks. The [Router app](../examples/tanstack-router/README.md) has an explicit `bun run test:conformance` command for browser bundle output and real Router memory-history scenarios. Missing dependencies fail the command rather than silently skipping coverage. It is not a browser E2E suite. Start remains a contract fixture until a real app can pass the required gates.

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
