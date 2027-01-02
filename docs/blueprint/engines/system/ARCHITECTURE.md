# System Engine: Architecture

## Modules

| Module               | Responsibility                                                          |
| -------------------- | ----------------------------------------------------------------------- |
| `cli/`               | Argument parsing, command registry, exit codes                          |
| `system/config`      | Discovery, evaluation in a child process, validation, merge, provenance |
| `system/env`         | Mode, `.env` layering, public/private split                             |
| `system/diagnostics` | Collect, dedupe, render (pretty, JSON, NDJSON)                          |
| `system/trace`       | Spans; Chrome trace export                                              |
| `system/fs`          | `SafePath`, atomic write, watch, glob                                   |
| `system/store`       | Blobs, action manifests, eviction, locking                              |
| `system/process`     | Spawn, process groups, signals, readiness                               |
| `system/kernel`      | Locate, load, and version-check the addon                               |

## Contracts

```ts
interface Context {
  root: SafeRoot;
  config: Readonly<ResolvedConfig>;
  diagnostics: DiagnosticSink;
  trace: Tracer;
  store: Store;
  processes: Supervisor;
  kernel: Kernel;
  signal: AbortSignal;
}

interface Store {
  has(digest: Digest): Promise<boolean>;
  read(digest: Digest): Promise<Uint8Array | null>;
  write(bytes: Uint8Array | Blob): Promise<Digest>;
  getAction(key: ActionKey): Promise<ActionResult | null>;
  putAction(key: ActionKey, result: ActionResult): Promise<void>;
}
```

## Configuration
- Discovery: `--config`, else `forge.config.ts`, else `forge.config.json`, searched upward to the workspace root.
- TypeScript config is evaluated in a child Bun process with `--no-install`; the result is returned over IPC. Functions in config (plugins, adapters) require the module to be imported in the host; the child pass records the config file's dependency list for restarts and cache keys.
- Validation uses a Forge schema module (`object`, `string`, `union`, …) that yields the type and the error path. Unknown keys are errors with a nearest-name suggestion.
- Every resolved value records its origin for `--explain`.

## Environment files
`.env`, `.env.local`, `.env.<mode>`, `.env.<mode>.local`, later wins, process environment wins over files. Values are read, never written. Only `PUBLIC_*` (configurable) is exposed to browser environments.

## Paths
`SafePath` is constructed only from a root plus a relative path and rejects `..`, absolute segments, NUL, Windows device names, alternate data streams, and realpath escapes. Internal identifiers use forward slashes; comparison is case-insensitive where the file system is.

## Kernel loading
Resolve the platform package, load, call `abiVersion()`, compare to the host's expected major. Failure produces `FORGE_SYS_KERNEL` with platform, searched paths, and remedy. There is no silent JavaScript fallback.

## Store
`cas/<2>/<digest>` and `actions/<2>/<key>.json`. Writes are temp-and-rename; a lock file serializes eviction only. Blobs are verified on read when they came from a remote.

## Process supervision
Each child has its own process group (job object on Windows). Shutdown: signal, wait a grace period, kill the group. A persistent child may declare readiness as a TCP port, HTTP status, or output pattern.

## Errors
Codes `FORGE_SYS_*`. Crashes print version, platform, command, and trace path, and never print environment values.
