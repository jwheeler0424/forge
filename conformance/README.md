# Forge Conformance Experiments

Private, isolated Phase 0 evaluation code. No runtime dependencies are installed
or exported. Production packages, native/WASM artifacts and application bundles
must not import this directory. The canonical progress ledger remains
[IMPLEMENTATION_PLAN.md](../IMPLEMENTATION_PLAN.md).

From the repository root:

```bash
bun check --no-script -p ./conformance/tsconfig.json
bun test --no-env-file --config=./conformance/bunfig.toml ./conformance/preflight/preflight.test.ts ./conformance/s1-protocol/protocol.test.ts ./conformance/s4-runner/runner.test.ts
bun test --no-env-file --config=./conformance/bunfig.toml ./conformance/native-preflight/native-preflight.test.ts
```

Alternatively, run the private package's `check`, `test:portable` and
`test:native` scripts from this directory. `test` includes the native MSVC proof
and currently requires Windows x64 and its installed stable MSVC toolchain.
The other suites are candidates for additional hosts, not qualified cross-OS
claims. Commands explicitly name fresh tests and do not discover `old/` or run
the stale root package entrypoints.

| Experiment                                     | Evidence scope                                                                     | Not established                                                                      |
| ---------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| [Preflight](preflight/README.md)               | Bounded, noninteractive tool/CLI observation with explicit unknowns                | All tool versions, browser availability or platform support                          |
| [Native preflight](native-preflight/README.md) | Real Rust edition-2024 compile, MSVC link, executable result and temporary cleanup | Node-API, ABI, Oxc or S1 qualification                                               |
| [S1 protocol](s1-protocol/README.md)           | Candidate binary codec, positional outcomes, epochs and immutable owned copies     | Actual addon/worker transport, compilation, panics or public ABI stability           |
| [S4 runner](s4-runner/README.md)               | Native ESM observations, restart preparation, pinned requests and child cleanup    | Transform/module-graph integration, source maps, 1,000-edit retention or complete S4 |

Tests use built-in Bun/standard-library APIs. Type checking currently resolves
the already installed `bun-types` from the parent checkout; reproducible
standalone tool/type provisioning remains open. The private manifest does not
modify or repair the root package. Bun removes the empty lockfile because these
precursors have no dependencies; an isolated frozen lockfile is required before
evaluation dependencies are added. Framework/Oxc/CSS
evaluation dependencies, if later added, belong only here and still require
the applicable approval and license review. No experiment authorizes changes
to environment files, migration files or frozen legacy code.