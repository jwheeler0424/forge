# Graph Engine Specification, Draft V1

## Objective and boundary

Resolve imports and maintain immutable, environment-specific module snapshots. This module graph is independent of the workspace package graph and the task execution graph: imports, package declarations and task dependencies are different relationships. The graph records dependencies; the compiler produces language facts and the linker decides output placement. Shared rules are in [CONTRACTS](../../CONTRACTS.md).

## Interface

```ts
interface ResolveRequest {
  specifier: string;
  importer?: ModuleKey;
  environment: EnvironmentId;
  attributes: Readonly<Record<string, string>>;
  kind: "import" | "require" | "dynamic" | "url";
}
type Resolution =
  | { kind: "module"; key: ModuleKey; consulted: readonly SourceId[] }
  | { kind: "external"; specifier: string; reason: string; consulted: readonly SourceId[] }
  | { kind: "missing"; candidates: readonly string[]; consulted: readonly SourceId[] };
type SnapshotId = string;
interface BoundaryPolicy {
  id: string;
  owner: string;
  environments: readonly EnvironmentId[];
  deniedModulePatterns: readonly string[];
  reason: string;
}
interface GraphEdge {
  importer: ModuleKey;
  specifier: string | null;
  kind: ResolveRequest["kind"] | "css-import" | "css-url" | "css-composes" | "reference" | "worker";
  attributes: Readonly<Record<string, string>>;
  span?: Span;
  occurrence?: number;
  cssConditions?: { layer: "none" | "anonymous" | { name: string }; supports?: string; media?: string };
  target: Resolution | { kind: "unknown"; reason: string } | { kind: "frontier"; reason: string };
}
interface SnapshotModule {
  key: ModuleKey;
  sourceId: SourceId;
  source: Uint8Array;
  product: { kind: "script"; compiled: CompileProduct } | { kind: "css"; css: Uint8Array; map: SourceMap; exports: Readonly<Record<string, string>> } | { kind: "asset"; mediaType: string };
}
interface SnapshotAsset {
  key: ModuleKey;
  sourceId: SourceId;
  bytes: Uint8Array;
  mediaType: string;
  digest: Digest;
}
interface GraphSnapshot {
  id: SnapshotId;
  generation: Generation;
  environment: EnvironmentId;
  coverage: SnapshotCoverage;
  entries: readonly ModuleKey[];
  nodes: readonly ModuleKey[];
  edges: readonly GraphEdge[];
}
interface SnapshotModules {
  readonly snapshot: GraphSnapshot;
  get(key: ModuleKey, context: OperationContext): Promise<Outcome<SnapshotModule>>;
  getAsset(key: ModuleKey, context: OperationContext): Promise<Outcome<SnapshotAsset>>;
  close(): Promise<void>;
}
interface GraphService {
  resolve(request: ResolveRequest, context: OperationContext): Promise<Outcome<Resolution>>;
  snapshot(request: SnapshotRequest, context: OperationContext): Promise<Outcome<SnapshotModules>>;
}
interface SnapshotRequest {
  entries: readonly ModuleKey[];
  environment: EnvironmentId;
  coverage: SnapshotCoverage;
}
type SnapshotCoverage = { kind: "partial"; defer: "lazy" } | { kind: "closed" };
```

`SnapshotAsset` contains its module key, source ID, captured bytes, media type and digest. Each edge preserves original specifier, edge kind, attributes, source span where available and resolved target or explicit unresolved status. A null specifier and unknown target represent a computed import or require whose target is not statically established; do not silently omit it. Literal CommonJS `require` facts use require resolution conditions. Only calls resolved to the applicable CommonJS loader binding are dependency edges; a lexically shadowed or otherwise local `require` is not. Unknown dynamic require is diagnosed unless the linker can preserve it as a runtime external under the explicit external policy and runtime; preservation still leaves task input evidence unknown unless a complete runtime dependency contract exists. CSS occurrences retain their authored order and conditions; unknown conditions remain opaque and cannot justify optimizations. Environment conditions, aliases, package manifests, symlink policy and resolution mode participate in cache identity. Cross-environment reference edges do not automatically make private source reachable from the browser.

Record every resolution input, including consulted manifests and configuration, external decisions, absent higher-priority candidates, relevant directory membership and watches even when a lower-priority candidate resolves. Keep missing candidates and a watchable ancestor when the candidate or its parent does not yet exist. Create, delete, rename, config changes and watch overflow trigger re-resolution or conservative rediscovery; failed resolution retains recovery watches with the previous published snapshot. A task input report must carry this evidence and indicate unknown if any required candidate set, absence, external dependency, plugin input or watch coverage cannot be established. Incomplete evidence must not authorize task cache reads or writes.

Each request selects one environment and coverage mode. A `partial` snapshot follows eager dependencies of its requested entries; dev includes previously visited invalidated nodes selected for an update among those entries. It may stop before resolving or compiling an unvisited literal lazy dependency: retain its known importer, specifier and edge facts as a `frontier` target with a reason. Computed targets that cannot be established remain unknown. Frontier means deliberately unvisited, not missing, validated or safe. To visit an unresolved frontier, resolve its recorded edge in the relevant session and environment, then request the resulting module as an entry in a new snapshot; report resolution failure without mutating the old snapshot. A `closed` snapshot traverses all statically resolvable local edges reachable from its entries, including lazy edges; report unknown and external edges explicitly, and diagnose missing required local dependencies rather than silently treating them as frontier. Closed coverage is not a claim of complete runtime reachability or complete task input evidence.

`SnapshotId` is an opaque, session-unique identity for one exact snapshot, including its coverage and frontier, not an ordered generation or a content digest. Separate snapshots in the same generation have different IDs, even when their entries overlap. `CompileProduct` is owned by the [compiler](../compiler/SPEC.md): its code, composed map state, import/export facts, directives and watch inputs belong to this exact script and snapshot. Source bytes, transformed bytes, maps, asset records and facts are owned immutable values; callers cannot mutate the provider's copies. Byte spans identify the corresponding captured source. The provider returns a diagnostic for a key outside the captured nodes, wrong environment, mismatched session/generation or closed handle; it never follows frontier edges or falls back to live filesystem reads on access. Transforms must capture their declared inputs and any maps before the snapshot becomes usable. If an input cannot be captured consistently, fail or retry snapshot creation rather than mixing revisions.

The caller owns and closes `SnapshotModules` after all consumers finish; close is idempotent. The provider retains the captured data while the handle is open, including across newer snapshots, cancellation of other operations and source edits. Consumers pin the handle for the duration of linking or serving and identify it by both generation and snapshot ID.

## Invariants and acceptance

Updates create a new snapshot; failures retain the previous published snapshot and enough watches for recovery. Boundary violations report the full import chain after transformations. Differential tests cover conditional exports, CJS/ESM, virtual and query variants, alias precedence, symlinks, case-sensitive filesystems and import attributes. Random edit sequences must produce the same graph as a clean rebuild, including after failed resolution. Pin an old snapshot while editing inputs and creating another in the same generation; verify its source, maps, facts and edges stay unchanged, IDs differ, and a mismatched or closed handle fails explicitly.

Request a partial snapshot with an untouched broken lazy route: the working entry succeeds, the edge remains frontier, and accessing an uncaptured key fails. Request that route in a new snapshot and verify its diagnostic without changing the old snapshot. A closed request over the same entries must visit the lazy route and report its failure; separately verify explicit unknown and external edges and that neither mode implies complete runtime or task input evidence.

Test creation of a formerly absent higher-priority candidate, missing parent creation, deletion and rename, external resolution changes, watcher overflow and recovery after failure. Confirm literal require edges, shadowed local calls and unknown computed require are distinct; incomplete resolution or observation remains unknown in the build task report and bypasses both cache directions.