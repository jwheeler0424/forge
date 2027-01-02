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
Workspaces from root `package.json`; internal edges from all dependency fields; external versions from `bun.lock` resolved per package. Caret dependencies traverse script-less packages. Cycles are reported with the full path. A persistent dependency requires a declared readiness probe and a readiness edge; a completion edge to a persistent task is an error. Readiness does not finalize outputs.

## Hashing
- **Global:** hash schema version, Forge and Bun versions, OS and architecture for tasks that declare platform outputs, root config, root dependency closure, global inputs and env.
- **Task:** global, dependency task hashes, input file digests and executable bits, package manifest, external dependency closure, command, arguments, env names and values, env mode, output globs.

Encoding is canonical and length-prefixed, hashed with blake3 using an established library, with golden vectors. A schema change is a deliberate, versioned event. Default inputs are git-tracked and untracked-not-ignored files; without git, all files except ignored patterns. Unknown or undeclared inputs, including pass-through environment values that may affect output, disable both cache reads and writes and propagate uncertainty to dependent keys. JIT inputs are captured after prerequisites complete. Lookup, execution and store must use the same complete, stable input view; use an immutable execution snapshot or equivalent proof that also detects change-and-revert. A pre/post digest check alone is insufficient; without such proof, run uncached and explain why.

## Scheduling
Ready queue ordered by critical path with a reviewed fairness policy; concurrency and resident limits use System's shared admission rules, not independent multiplication by logical CPUs. `--continue=never|dependencies-successful|always`. Persistent tasks transition from not-ready to ready when their probe succeeds and back on probe loss, exit or cancellation. Readiness starts eligible dependents but does not signal completion; loss stops or blocks them until a fresh readiness transition. Residents retain their finite resident reservation through exit and cleanup; readiness can release only a separately accounted startup reservation, not resident resources. Persistent tasks are never cached. Cancellation kills supported process groups, waits for cleanup and reports terminal states; the run remains open while persistent processes remain active. Output events list known concrete paths, not a guarantee of stable live outputs. Cancellation cannot roll back arbitrary task side effects.

## Cache
Artifact: tar+zstd of outputs plus log and manifest; normalized metadata. Store only after exit code 0 and proof that execution used the keyed input view. Restore validates the response and every archive entry, rejects unsafe paths, links, special files and budget overruns, and stages on the target filesystem. It touches only task-owned outputs, preserving unrelated files. Reject overlapping or aliased output roots unless an explicit exclusive owner and ordering cover all writers and readers.

Acquire cross-process locks for canonical affected roots, with ancestor/descendant overlap exclusion and deterministic ordering, then recheck ownership and use race-resistant containment throughout restore. Under those locks, journal the transaction durably and preserve prior owned state before installing manifest paths. Record completion before reporting a hit; recover incomplete transactions under the same locks before allowing another restore or consumer access. Fail closed when locks, containment or recovery cannot be assured. Per-file or pointer replacement may be atomic where supported, but directory replacement and visibility across multiple roots are not universally atomic; outside processes ignoring Forge locks can observe intermediate state. Worktrees share the main worktree cache unless a directory is set.

## Remote (D-028)
Target Turborepo v8 HTTP interoperability only after testing against a pinned reference server, including its authentication, archive and signature versions. Use established libraries for signing and verification. Forge task keys and archive formats are not assumed to produce cross-tool cache hits. Support independent local and remote read/write policies; remote failures degrade to local with a warning. Storage adapters: `cache-s3`.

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
