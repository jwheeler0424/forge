# System Engine: Architecture

## Modules

| Module               | Responsibility                                                             |
| -------------------- | -------------------------------------------------------------------------- |
| `cli/`               | Argument parsing, command registry, exit codes                             |
| `system/config`      | Discovery, host evaluation, data snapshot, dependency tracking, provenance |
| `system/env`         | Mode, `.env` layering, public/private split                                |
| `system/diagnostics` | Collect, dedupe, render (pretty, JSON, NDJSON)                             |
| `system/trace`       | Spans; Chrome trace export                                                 |
| `system/fs`          | `SafePath`, atomic write, watch, glob                                      |
| `system/store`       | Blobs, action manifests, eviction, locking                                 |
| `system/process`     | Spawn, process groups, signals, readiness                                  |
| `system/kernel`      | Locate, load, and version-check the addon                                  |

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
- The owning Bun host evaluates trusted executable Forge config once per session and retains callable plugin functions and adapter instances there. A separate immutable validated data snapshot records provenance; dependency tracking occurs during that same evaluation, never a second import or child pass. Tracked changes request a fresh session and evaluation; a failed candidate is disposed without becoming current. Where dependency discovery is incomplete, watch conservatively and disable affected cache reuse. Separately supervised route config follows the routing contract; neither child-process isolation nor host execution is a security sandbox.
- When a validated session becomes current, coordinate the switch with lease acquisition, retain the old session and its leases for existing work, stop new admissions to it, and drain or explicitly abort before closing its resources. A stuck synchronous host plugin cannot be interrupted by an in-process timeout; report incomplete cleanup through an independently responsive supervisor when available. Any host termination policy must account for other sessions and their work.
- Validation uses a Forge schema module (`object`, `string`, `union`, …) that yields the type and the error path. Unknown keys are errors with a nearest-name suggestion.
- Every resolved value records its origin for `--explain`.

## Environment files
`.env`, `.env.local`, `.env.<mode>`, `.env.<mode>.local`, later wins, process environment wins over files. Values are read, never written. Only `PUBLIC_*` (configurable) is exposed to browser environments.

## Paths
`SafePath` is constructed only from a root plus a relative path and rejects `..`, absolute segments, NUL, Windows device names, alternate data streams, and realpath escapes. Internal identifiers use forward slashes; comparison is case-insensitive where the file system is.

## Kernel loading
Resolve the platform package, load, call `abiVersion()`, compare to the host's expected major. Failure produces `FORGE_SYS_KERNEL` with platform, searched paths, and remedy. There is no silent JavaScript fallback.

## Store
`cas/<2>/<digest>` and `actions/<2>/<key>.json`. Writes are temp-and-rename; eviction and pin acquisition must be coordinated so live data is not collected. Enforce bounded configurable quotas, garbage-collect unpinned data, and reject new admission when sufficient space cannot be reclaimed because live data is pinned. Pins include the applicable active, rollback, in-flight and browser retention obligations; exact policies and mechanisms remain proposed. Blobs are verified on read when they came from a remote.

## Process supervision
Each spawn has a distinct opaque process ID within its issuing owner, independent of the session's config snapshot and of the OS PID, and its own process group (job object on Windows). Neither process nor session IDs are assumed globally unique; cross-owner and persisted references associate the owner and release as applicable. Shutdown: signal, wait a grace period, kill the group. A persistent child may declare readiness as a TCP port, HTTP status, or output pattern.

## Errors
Codes `FORGE_SYS_*`. Crashes print version, platform, command, and trace path, and never print environment values.
