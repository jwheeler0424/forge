# Dev Engine: Architecture

## Request routing
`Host` check → internal endpoints (`/@forge/*`) → proxy → Forge middleware → public files → graph modules and assets → server entry (SSR/API) → SPA fallback for HTML requests only. Vite plugin compatibility is deferred, not a middleware guarantee.

## Module serving
The graph supplies per-environment partial snapshots for requested entries, eager dependencies and explicit deferred lazy frontier; unvisited lazy routes are not a startup validation gate. A proposed session-scoped lazy resolver lowers deferred dynamic imports to on-demand resolution, snapshot publication and import of the resulting immutable URL; preserve import semantics or diagnose unsupported cases. On request, publish a new snapshot only after authorization, resolution and transformation succeed; a broken requested route reports a diagnostic while unrelated last-good output remains available. Production independently requests closed static coverage with unknown and external edges reported. A generation-specific immutable manifest maps logical identities to module, chunk, map and asset URLs. Logical identity includes environment, semantic query and import attributes; it is not just a file path or raw bytes.

As a proposed staging scheme, process the graph's SCCs dependency-first, canonicalizing transformed member inputs with symbolic internal references and outgoing dependency identities. Assign deterministic component and distinct member identities and URLs before rewriting imports, then separately verify final artifacts and references against the manifest and reject URL reuse for different bytes. This avoids defining cyclic URLs recursively in terms of final emitted bytes, but collision handling and singleton identity remain unproven. The cyclic construction requires proof and singleton reload/browser tests before guarantees are claimed. Changed dependency identities can cascade to importers. Unsafe HMR reloads only when a valid replacement graph can be represented and verified; otherwise diagnose and reject publication.

Transform jobs capture snapshot, configuration, resolution and optimizer identities. An invalidation or superseding publication prevents an older result from entering the current cache, diagnostics or manifest even when it finishes late; pinned requests can use only their own coherent snapshot. Compare identities again at the atomic publication point. Retained manifests and content are leased independently: collect content only after every referencing manifest and live lease expires. Collected URLs give a stale response, while an already disconnected native `import()` may fail until reload. The browser's own ESM module map cannot be garbage-collected by the host.

## Dependency pre-bundling
Scan entries for bare imports and use the Forge Rust/Oxc linker to generate browser ESM with shared module identity and appropriate CommonJS interop. Key by environment, lockfile, patches, dependency manifests, relevant config, and mode. Scanning is advisory: transforms and lazy requests may discover additional dependencies. Queue and deduplicate discoveries, stage a replacement from the captured optimizer inputs, and atomically publish metadata and output together. Discoveries arriving during a run remain queued for the next run. Keep last-good on failure; discard stale or cancelled results. Invalidate transforms that reference changed optimizer output and reload clients if previously served dependency identities, shared chunks or interop assumptions cannot remain consistent and valid replacement URLs are available. Otherwise retain exact URLs only when the staged identity and artifact checks support it; reject invalid publication. Linked workspace packages are source. Unsupported dynamic CommonJS behavior must produce a diagnostic rather than silently changing exports.

## HMR
The server walks importers to Forge self or single-dependency boundaries defined in [SPEC](SPEC.md#native-browser-api); an unaccepted path, unsafe cycle or unknown semantics reloads. [Vite's propagation](../../research/DEVELOPMENT.md#identity-and-cycles) is evidence, not the public contract. Illustrative protocol, versioned and authenticated:

```ts
type HmrEnvelope = { protocol: 1; session: string };
type HmrMessage = HmrEnvelope & (
  | { t: "hello"; generation: Generation }
  | { t: "update"; id: string; from: Generation; to: Generation; snapshots: readonly SnapshotId[]; updates: Update[]; prune: string[] }
  | { t: "ack"; id: string; from: Generation; to: Generation }
  | { t: "reload"; reason: string }
  | { t: "error"; diagnostics: Diagnostic[] }
  | { t: "custom"; event: string; data: unknown }
);
```

The client serializes each update, performs disposal, imports, callbacks and pruning in the specified order, and acknowledges only after success. It maintains one in-flight update; duplicate or stale acknowledgments never advance the server. Reconnect resumes only when the session and complete retained update chain are provably valid; otherwise reload. Failure, timeout, invalidation loop or uncertain cycle reloads without claiming application side effects were undone. CSS swaps only after the new sheet loads, retaining the old sheet on failure. `import.meta.hot` is the native API in the specification, not Vite compatibility.

## Server environments (D-014)
A runner child requests modules over IPC and evaluates them with `__forge_import__`, preserving live bindings, cycles, and top-level await. Invalidation clears the changed module and its importers up to an accepting boundary. Restart the runner when: a module with open resources is invalidated without `dispose`, memory exceeds a ceiling, config or env changes, or the dialect requires it. Restarts are cheap because the host keeps the graph and caches.

A configuration-session swap prepares the replacement before routing new work to it. Old requests, clients, runtimes, snapshots and content retain leases while draining; deadlines trigger request abort and client reload or lease expiry, with reclamation only after remaining leases end. Cleanup tasks are initiated independently and incomplete results are reported when execution permits. A host-blocking plugin can prevent cleanup and reporting; in-process plugin execution cannot be forcibly preempted in general. Bounded termination requires process isolation and supported platform mechanisms, which remain to be established.

## Watching
Watch the graph's files plus config globs rather than the whole tree. Events are batched, then confirmed by content hash, which handles atomic saves, renames, and duplicate events. Falls back to polling when configured.

## Security
`Host` allow list (localhost by default), Origin check and random session token for the socket, filesystem allow list, CORS off by default, LAN exposure only with an explicit flag and a warning. The overlay renders messages as text, never HTML.

Authorize every browser-facing module, asset, source map and diagnostic against the client graph boundary, not just a filesystem allow list. Maps may contain original text in `sourcesContent`; sanitize paths and omit any map or embedded source that would disclose private server code or secrets. Server runner maps and traces remain server-side.

## Errors
Stacks are source-mapped; the overlay shows code frame, plugin, and chain; the same diagnostic goes to the terminal.
