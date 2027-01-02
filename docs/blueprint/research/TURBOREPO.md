# Turborepo: Architecture Study and Parity Matrix

Sources: turborepo.dev docs (caching, configuring tasks, `turbo.json` reference, `run` reference, remote caching) and three source files: `turborepo-hash/src/lib.rs`, `turborepo-cache/src/signature_authentication.rs`, `turborepo-cache/src/cache_archive/create.rs`. The scheduler and SCM crates were not read.

## How Turborepo works

### Graphs
A **package graph** from workspace manifests and a **task graph** from `tasks.*.dependsOn`: `^task` (dependencies' task), `task` (same package), `pkg#task` (explicit). Tasks with no script act as *transit nodes* that carry dependency relationships and hashes. `persistent` tasks may not be depended on; `with` co-schedules them.

### Hashing
Two levels:
- **Global hash:** resolved root task definitions, root lockfile slice, internal packages the root depends on, `globalDependencies`, `globalEnv` values, runtime-affecting flags, pass-through arguments.
- **Task hash:** global hash, dependency task hashes, input file hashes, external dependency hash, package directory, task name, outputs, env names and resolved values, env mode, arguments.

Serialization is canonical Cap'n Proto followed by xxHash64; field order and default values are managed so that adding a field does not change existing hashes. **Lesson:** the hash encoding is a versioned contract with golden tests.

Inputs default to git-tracked files; `package.json`, the config, and lockfiles are always inputs. Microsyntax: `$TURBO_DEFAULT$`, `$TURBO_ROOT$`, `$TURBO_EXTENDS$`, negation. Deferred modes `jit` and `dependencyOutputs` hash after dependencies finish.

### Cache
Outputs and logs are stored; a hit restores files and replays logs. Archives are tar with zstd level 3, normalized metadata (uid/gid/mtime zero) so identical inputs give identical bytes, written to a temp file and renamed. Creation and restore defend against symlink escapes, including Windows junctions. Remote signatures are HMAC-SHA256 over length-prefixed fields (version tag, task hash, team, body length, body); length prefixing prevents field-boundary collisions. The docs describe signing as integrity defence in depth; 32-byte minimum keys are being enforced. Worktrees share the main worktree's local cache. Eviction by age and size is opt-in.

### Execution
Default concurrency 10; `--continue=never|dependencies-successful|always`; strict env mode by default with `passThroughEnv` not affecting hashes; `--filter` (names, directories, `[git range]`, `...` dependency/dependent expansion, `^`, `!`, tags); `--affected`; `--dry[=json]`; `--graph`; `--summarize`; `--profile`; NDJSON logs; TUI; `watch` with `interruptible` tasks; `prune` for Docker contexts; `boundaries`; `query`; Package Configurations with `extends`. The daemon is deprecated for `run`.

## Parity matrix

Level: **R** required for 1.0, **L** later, **N** not planned. Owner is the tasks engine unless noted.

| Capability                                                                 | Level |
| -------------------------------------------------------------------------- | ----- |
| Package and task graphs, `^`/local/`pkg#task`, root tasks, transit nodes   | R     |
| `inputs`/`outputs` globs with default, root, and extends tokens            | R     |
| Global and task hashing with explainable diffs                             | R     |
| Deferred `jit` and dependency-output hashing                               | R     |
| Local cache, log replay, eviction, worktree sharing                        | R     |
| Remote cache v8 API, signing, timeouts, read/write policy per source       | R     |
| Strict/loose env, pass-through, wildcards, negation, framework prefixes    | R     |
| Concurrency, continue modes, cancellation                                  | R     |
| Persistent, `with`, interactive, interruptible, readiness (Forge addition) | R     |
| `--filter` full syntax, `--affected` at task level                         | R     |
| `--dry`, `--graph`, summaries, Chrome trace profile, NDJSON logs           | R     |
| `watch`                                                                    | R     |
| `prune` with lockfile pruning                                              | R     |
| Package configurations and `extends`                                       | R     |
| Boundaries with tags (graph engine)                                        | R     |
| `turbo.json` migration                                                     | R     |
| Terminal UI                                                                | L     |
| Query API                                                                  | L     |
| OpenTelemetry export                                                       | L     |
| Cargo toolchain tasks                                                      | L     |
| Python and Go toolchains                                                   | N     |
| Hosted cache service and login flow                                        | N     |

## Where Forge can do better

- The build engine reports its exact inputs, so `build` tasks need no hand-written `inputs` and cannot under-declare them.
- Env variables read by application code are known from the graph; Forge warns when one is undeclared.
- Task cache and module transform cache share one content store.
- A persistent task can declare readiness (port, HTTP, log line), so dependents can safely wait on a running service.
