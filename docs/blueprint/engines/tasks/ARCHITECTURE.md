# Tasks Engine: Architecture

Crate `forge-task` (graphs, hashing, filtering); TypeScript `tasks/` (scheduling, processes, cache I/O).

## Configuration

```ts
interface TaskConfig {
  dependsOn?: string[];        // "^build", "build", "pkg#build"
  inputs?: InputSpec[];        // "$default", "$root/…", "!…", { mode: "jit" | "dependencyOutputs", globs }
  outputs?: string[];
  env?: string[];              // affects hash
  passThroughEnv?: string[];   // available, not hashed
  cache?: boolean;
  persistent?: boolean;
  interactive?: boolean;
  interruptible?: boolean;
  with?: string[];
  ready?: { port: number } | { http: string } | { log: string };
  outputLogs?: "full" | "new-only" | "errors-only" | "hash-only" | "none";
}
```

## Planning
Workspaces from root `package.json`; internal edges from all dependency fields; external versions from `bun.lock` resolved per package. Caret dependencies traverse script-less packages. Cycles are reported with the full path. Depending on a persistent task is an error unless it declares `ready`.

## Hashing
- **Global:** hash schema version, Forge and Bun versions, OS and architecture for tasks that declare platform outputs, root config, root dependency closure, global inputs and env.
- **Task:** global, dependency task hashes, input file digests and executable bits, package manifest, external dependency closure, command, arguments, env names and values, env mode, output globs.

Encoding is canonical and length-prefixed, hashed with blake3, with golden vectors. A schema change is a deliberate, versioned event. Default inputs are git-tracked and untracked-not-ignored files; without git, all files except ignored patterns. Files changing during a run invalidate that task's store step.

## Scheduling
Ready queue ordered by critical path; concurrency default = logical CPUs; `--continue=never|dependencies-successful|always`; cancellation kills process groups; persistent tasks do not consume slots after ready.

## Cache
Artifact: tar+zstd of outputs plus log and manifest; normalized metadata. Store only after exit code 0 and a second input check. Restore: verify digest (and signature if remote) → check every entry with `SafePath` → reject links leaving the package, absolute paths, device files, and size or count overruns → extract to staging → swap. Worktrees share the main worktree cache unless a directory is set.

## Remote (D-028)
Turborepo v8-compatible HTTP, token from environment only, HMAC-SHA256 over length-prefixed version, hash, team, length, and body; 32-byte minimum key; `local:rw,remote:rw` policy syntax; remote failure degrades to local with one warning. Storage adapters: `cache-s3`.

## Selection
`--filter` with names, paths, `{dir}`, `[git range]`, `...`, `^`, `!`, tags; `--affected` evaluates changed files against task inputs. A shallow clone that cannot compute the range selects everything and warns.

## Watch
Changed files → affected tasks → cancel interruptible, rerun downstream. Outputs written by tasks do not retrigger their producer.

## Prune
Emit a minimal workspace for one target: packages, pruned lockfile, referenced global files, split manifest layer for Docker caching.

## Observability
Stream or grouped logs, NDJSON, `--dry[=json]`, `--graph`, `--summarize`, Chrome trace, `forge why <pkg#task>` diffing the last two hash records.

## Toolchains
`toolchain` adapters describe packages, commands, and inputs for non-JS ecosystems; Cargo first, after 1.0.
