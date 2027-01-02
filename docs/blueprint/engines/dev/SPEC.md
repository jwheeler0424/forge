# Dev Engine Specification, Draft V1

## Objective and boundary

Serve transformed modules and application requests with incremental updates using Forge-owned graph and linker services, hosted by Bun. It is not a production server or a Vite plugin host.

## Interface

```ts
interface DevOptions {
  host: string;
  port: number;
  allowedHosts: readonly string[];
  allowedOrigins: readonly string[];
  base: string;
}
interface DevGeneration {
  generation: Generation;
  snapshots: readonly { environment: EnvironmentId; snapshot: SnapshotId }[];
}
interface DevHandle {
  readonly url: URL;
  readonly current: DevGeneration;
  close(): Promise<void>;
}
interface DevService {
  start(plan: ApplicationPlan, options: DevOptions, context: OperationContext): Promise<Outcome<DevHandle>>;
}
```

The host validates Host and origin, maps only authorized graph/public files, resolves and transforms requests in their environment, and associates a session-scoped HMR channel with clients. `current` reads the currently published generation and its graph-owned snapshot IDs, not the generation captured when the handle was created. Requests pin the relevant immutable snapshot and generation until their streams finish or abort. A disconnected client reconciles generations before accepting new updates.

## Incremental snapshots

Follow the [capture/publication state machine](../../ARCHITECTURE.md#13-cross-engine-engineering-contract): a generation successfully publishes exactly one immutable snapshot set. Discovery can create intermediate snapshots, but extending a published view creates a fresh generation and compares the exact expected source publication. Lazy requests identify their source session/generation/importer; they cannot silently import against latest state. Qualify closure/URL reuse or an ordered client transition before admitting newly discovered imports; otherwise return an explicit stale/error outcome or reload. This policy still requires browser proofs for promise semantics, TLA and singleton identity.

Dev requests immutable, environment-specific **partial** graph snapshots under the [graph coverage contract](../graph/SPEC.md#interface): requested entries include invalidated previously visited nodes needed for an update, eager dependencies are followed, and deferred lazy edges remain explicit frontier. Discovery extends a view only through a new snapshot and publication; absence does not mean a module was validated or is safe. A watch transaction captures its inputs, invalidates affected visited nodes, evaluates boundaries, and atomically publishes a coherent update for its covered graph or retains last-good output. It applies the atomicity and lease principles of the [build publication protocol](../build/SPEC.md), not a requirement to validate the entire application graph in dev. Production requests closed coverage, including statically resolvable lazy dependencies, with unknown and external edges reported; a partial dev snapshot does not satisfy production validation or prove complete runtime reachability.

An unvisited broken lazy route must not prevent startup or updates to an unrelated working route. When that route is requested, report its diagnostic explicitly to the requester and terminal; do not serve stale or incomplete output as success. Previously working routes and the last-good generation remain available. Client resolution, transforms, maps, assets, diagnostics and lazy discovery must enforce the client/server boundary before returning bytes: filesystem permission or an undiscovered graph edge never authorizes private server code or secrets for browser delivery.

A deferred literal dynamic import cannot require a final target URL before its frontier is visited. A possible lowering routes its invocation through an authorized session-scoped lazy resolver, which resolves and captures the target in a new snapshot, publishes a valid manifest, then imports the assigned immutable URL. It must preserve the observable import promise, namespace, attributes and error behavior; unsupported cases fail with a diagnostic rather than serving an invented URL. This lowering and its interaction with snapshot and browser identity require tests before it is relied upon.

Every transform and optimizer job is bound to its input snapshot, environment and configuration. Deduplicate only identical work. A result finishing after invalidation, cancellation, supersession or shutdown must not update current caches, manifests, diagnostics or published generations; an already pinned request may finish only against its original consistent snapshot. Retry or report a stale request when its pinned inputs cannot be served consistently. Publication checks the captured identities again atomically, including after asynchronous runtime preparation.

## Runtime and updates

The Bun host owns each server runtime instance and its generation. Prepare and validate a replacement before routing new requests to it; in-flight requests stay pinned to their old instance. After a successful switch, drain the old instance and close its listeners and resources; at the configured drain deadline abort remaining work and terminate an isolated runner where the platform supports it. A failed or cancelled preparation leaves the last-good instance serving. Shutdown is idempotent and initiates independent cleanup of watchers, sockets, processes and retained instances without waiting serially for a failing or hanging cleanup; report failures and incomplete cleanup when execution permits. A stuck plugin running in the host cannot generally be preempted and may block the host's cleanup and reporting entirely. A bounded termination guarantee requires process isolation and a supported termination mechanism, neither of which is assumed on every platform. Application code and tasks can perform external side effects while starting or stopping: Forge cannot generally roll those back, and must report startup or cleanup failures rather than claim transactional rollback.

A configuration change prepares a new session before an atomic routing swap. A failed preparation retains the old session. After a successful swap, old requests, runtimes, manifests, content and clients keep their existing leases while draining; new work uses the new session and cannot treat old session IDs or acknowledgments as its own. Notify old clients to reload into the new session; at the configured drain or grace deadlines abort remaining requests and expire old client leases so resources can eventually be reclaimed after remaining leases end. Reload or abort is not guaranteed to complete for an unreachable client or unpreemptible host plugin; report incomplete cleanup and do not claim bounded reclamation without isolation and supported termination.

HMR messages carry protocol version, session, source generation, target generation and snapshot identities. The server sends at most one update at a time to a client at its expected source generation. The client acknowledges only after all imports, lifecycle callbacks and CSS swaps succeed; an acknowledgment is scoped to the session and update, and duplicate or late acknowledgments cannot advance it twice. While disconnected, updates are not applied speculatively. On reconnect, resume only if session, retained source generation and an ordered update chain are provably valid; otherwise reload. A timeout, protocol mismatch, missing update, failed import or callback, unknown boundary, unsafe cycle, or unreconciled generation requests a full reload rather than claiming success. A server-only change requiring a restart switches the prepared runtime and reloads affected clients. A reload is not a rollback of arbitrary application side effects.

### Native browser API

The following is Forge's initial API, not a promise of Vite plugin or HMR API compatibility. It is present only in dev modules; applications guard access in code shared with production.

```ts
type HotModule = Readonly<Record<string, unknown>>;
type HotHandler = (module: HotModule) => void | Promise<void>;
type HotEventHandler = (data: unknown) => void | Promise<void>;
interface ForgeHot {
  readonly data: Record<string, unknown>;
  accept(callback?: HotHandler): void;
  accept(dependency: string, callback: HotHandler): void;
  dispose(callback: (data: Record<string, unknown>) => void | Promise<void>): void;
  prune(callback: (data: Record<string, unknown>) => void | Promise<void>): void;
  invalidate(reason?: string): void;
  on(event: string, callback: HotEventHandler): void;
  off(event: string, callback: HotEventHandler): void;
  send(event: string, data: unknown): void;
}
// import.meta.hot: ForgeHot | undefined
```

- `accept()` marks the current module as a self boundary; its optional callback receives the newly evaluated module namespace. `accept('./dep', callback)` accepts one statically resolvable direct dependency, relative to the registering module, and receives that dependency's new namespace. The compiler recognizes literal specifiers; unsupported or unresolved forms are diagnostics, not silent acceptance. Arrays and export-level acceptance are not in the initial contract.
- Registrations belong to one evaluation of the logical module. Before replacing it, call its dispose handlers once in registration order, awaiting each; the same mutable `data` object is exposed to its next evaluation in that browser session. Old accept and event registrations are removed before new ones take effect. For a dependency boundary, the unchanged importer's callback remains registered; updating the dependency does not implicitly rerun the importer or rebind its existing static imports.
- For an update of multiple modules, dispose replaced modules in reverse dependency order, then import the new graph, then invoke applicable accept callbacks in dependency order; use canonical module ID as a deterministic tie-breaker for independent disposal and callback operations, and registration order for callbacks on one module. Native ESM controls evaluation order within each import graph, including top-level await; Forge must not reorder its static imports to impose callback order. If a cycle prevents a safe ordering or evaluation identity, reload. CSS is swapped only after the replacement sheet loads; on failure retain the old sheet and reload.
- When a previously loaded logical module becomes unreachable and is removed from the active graph, dispose it once, then call its prune handlers once with the same data, remove its registrations and discard that data. A later reintroduction starts with fresh data. Pruning is delivered as part of the ordered update, not as an unsequenced independent notification.
- `invalidate(reason)` declines the current boundary and propagates toward importers for the same update; repeated invalidation, a dead end, or an unsafe cycle reloads. If called during a callback, do not acknowledge the update until propagation succeeds; callbacks already executed are not rolled back.
- `on` registers and `off` removes the matching handler for an application-namespaced event; handlers run in registration order and are awaited. `send` sends JSON-serializable data over the authenticated session; invalid data or a disconnected channel throws, with no offline delivery promise. Reserved Forge events cannot be sent by application code. Handler rejection is reported and triggers reload when it occurs during an update; otherwise report it without advancing any update.

## Generation retention

Publish an immutable generation-specific manifest mapping each environment-qualified logical module identity (including semantic query and import attributes) to an immutable URL. URL assignment is a proposed, unproven scheme, not a claim that final emitted bytes can recursively determine their own import URLs:

1. Construct the resolved graph and its strongly connected components (SCCs). For each member, build a deterministic canonical input from its logical identity and transformed output with internal import targets represented symbolically by member identity, not final URLs. Include all output-affecting inputs and import metadata; represent outgoing imports by the already assigned dependency component and target member identities, processing the condensation graph dependency-first.
2. Derive a component identity from the ordered canonical member inputs and outgoing dependency identities; deterministically assign distinct member URLs from that identity and each member's logical identity before rewriting any imports in the SCC. Never merge distinct logical identities solely because their bytes match; do not inject a generation or timestamp into an otherwise unchanged identity.
3. Rewrite imports using the assigned URLs, produce final artifacts, and verify separately that every reference and artifact matches the staged manifest. Before publication, reject any URL already bound to different bytes; a retired URL must never later serve different bytes. Chunks, maps and assets are immutable too.

This scheme is not proven collision-free or sufficient to preserve browser singleton identity for every graph. Its canonicalization, dependency propagation, collision handling, cycles and final-artifact verification require proof and tests before guarantees are claimed. In particular, changed dependency identities can change importer URLs even when source is unchanged. For equivalent canonical inputs and dependency identities, retaining exact URLs across generations and lazy imports is a target that must be demonstrated by cyclic graph proof and singleton reload/browser tests. Object identity is per page: a reload creates a new module map and must preserve consistent singleton sharing within the new page, not object equality with the old page. When safe HMR is not established, diagnose and reload only if a valid immutable replacement graph can be represented and verified; otherwise reject publication and retain last-good. Reload alone cannot make an unrepresentable graph valid.

Retain active manifests and all manifests pinned by requests, running instances and connected clients that have not acknowledged moving away. On disconnect retain the client's generation for a configured grace period; reconnect within it reconciles before updates. Garbage collection removes an unpinned manifest only after its grace period and all leases expire, and removes content only when no retained manifest, request, runtime or client lease references it. A collected URL returns an explicit stale-module response, never different bytes; the HMR/bootstrap client reloads to the current manifest. Already disconnected pages or native dynamic imports may instead fail until they reload. Browser ESM module-map entries cannot be unloaded by Forge; reload releases the page's module state. There is no unlimited availability guarantee for abandoned clients. Retention and quotas must not delete assets still referenced by live leases; on resource exhaustion reject or defer new publication with a diagnostic rather than silently break pinned clients.

Browser source maps and their `sourcesContent`, paths and diagnostics are client-visible data: publish only authorized client sources, sanitize private paths and exclude server sources and secrets, including embedded content. Server maps stay server-side; missing or unsafe mapping is omitted with a diagnostic rather than exposed. LAN exposure does not weaken these rules.

## Failure and acceptance

An invalid requested module yields an authorized source-mapped diagnostic and does not replace a working generation. Unknown HMR semantics cause an explicit reload when valid URLs exist. Browser tests cover self and single-dependency accept, callback namespaces and order, dispose/data persistence, prune and reintroduction, invalidate, events, failures, duplicate/late acknowledgments, reconnect and cycles. Before claiming URL or singleton guarantees, prove the cyclic graph construction and browser-test unchanged singleton object identity across unrelated edits and lazy imports, plus singleton sharing after reload, changed imports and cycle fallback. Exercise SCCs with multiple members and outgoing dependencies, deterministic assignment, final rewrites, distinct logical identities, URL collisions and failure to construct valid URLs. Test request races, edit/delete/rename/create, atomic saves, missed watcher events, CSS updates, server process cleanup, proxy and base paths on supported platforms. Hold an old request and browser lease across publication and a configuration-session swap, fetch its lazy chunks, then test deadline abort or reload, disconnect grace expiry, stale responses and eventual collection when cleanup completes. Test unvisited broken lazy routes, their requested diagnostics, private-code and source-map leakage, failed runtime preparation, drain deadlines, HMR handler failure and late transform/optimizer results after cancellation or shutdown. Simulate a hanging asynchronous host plugin: independent cleanup proceeds and incomplete termination is reported. Also test a host-blocking plugin from an external supervisor without assuming in-process progress; test bounded termination only with isolation and supported platform mechanisms. Reject hostile Host, Origin, file paths and socket credentials. A user-exposed server must warn that app code executes with user permissions.