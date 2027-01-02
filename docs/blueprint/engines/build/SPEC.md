# Build and Linker Specification, Draft V1

## Objective and boundary

The Forge-owned Rust linker consumes resolved environment graphs and emits executable artifacts using Oxc compiler components. Oxc provides parsing, analysis and code generation; Forge must implement linking and chunk planning. Bun is the primary server execution target, not a linker fallback.

## Interface

```ts
interface LinkRequest {
  generation: Generation;
  snapshot: SnapshotId;
  environment: EnvironmentId;
  entries: readonly ModuleKey[];
  format: "esm" | "cjs";
  sourceMaps: "none" | "external" | "hidden";
  optimize: boolean;
  runtime: "bun" | "browser" | { kind: "custom"; provider: string; capability: CapabilityRequirement };
  externalPolicy: "reject" | "preserve-supported";
  referenceClaims: readonly ReferenceClaim[];
  pluginReferences: readonly PluginReferenceInput[];
}
interface LinkAsset {
  generation: Generation;
  snapshot: SnapshotId;
  request: AssetRequest;
  product: AssetProduct;
  bytes: Uint8Array;
}
interface PluginReferenceInput {
  generation: Generation;
  snapshot: SnapshotId;
  environment: EnvironmentId;
  document: { kind: "module"; key: ModuleKey } | { kind: "html"; id: string };
  source: SourceId;
  bytes: Uint8Array;
  references: readonly ArtifactReference[];
}
interface ReferenceClaimEndpoint {
  environment: EnvironmentId;
  snapshot: SnapshotId;
  source: SourceId;
  module: ModuleKey;
  exportName: string;
}
interface ReferenceClaim {
  owner: string;
  producerVersion: string;
  schemaMajor: number;
  generation: Generation;
  role: string;
  id: string;
  source: ReferenceClaimEndpoint;
  target: ReferenceClaimEndpoint;
}
interface OutputChunk {
  path: string;
  content: Uint8Array;
  imports: readonly string[];
  dynamicImports: readonly string[];
  modules: readonly ModuleKey[];
  map?: Uint8Array;
}
interface LinkProduct {
  generation: Generation;
  snapshot: SnapshotId;
  environment: EnvironmentId;
  chunks: readonly OutputChunk[];
  assets: readonly LinkAsset[];
  pluginAssets: readonly PluginAssetProduct[];
  referenceEndpoints: readonly { claim: ReferenceClaim; side: "source" | "target"; endpoint: ReferenceEndpoint }[];
  entries: Readonly<Record<string, string>>;
  externals: readonly { specifier: string; reason: string }[];
}
type PublishResult =
  | { kind: "published"; generation: Generation; snapshots: readonly SnapshotId[] }
  | { kind: "superseded"; active: Generation | null };
interface ReferenceEndpoint {
  environment: EnvironmentId;
  snapshot: SnapshotId;
  source: SourceId;
  module: ModuleKey;
  exportName: string;
  chunk: string;
  outputExport: string;
}
interface ReferenceArtifact {
  owner: string;
  producerVersion: string;
  schemaMajor: number;
  generation: Generation;
  role: string;
  references: readonly { id: string; source: ReferenceEndpoint; target: ReferenceEndpoint }[];
}
interface ValidatedManifestInput {
  generation: Generation;
  routeSnapshots: readonly { owner: string; schemaMajor: number; snapshotId: string; environment: EnvironmentId; completeness: "complete" | "partial"; artifact: string; digest: Digest }[];
  css: readonly { owner: string; schemaMajor: number; entry: ModuleKey; orderedAssets: readonly string[] }[];
  references: readonly ReferenceArtifact[];
  runtimeEntries: readonly { role: string; artifact: string }[];
}
interface PublishRequest {
  plan: ApplicationPlan;
  products: readonly LinkProduct[];
  expectedActive: Generation | null;
  manifest: ValidatedManifestInput;
}
interface LinkerService {
  link(request: LinkRequest, modules: SnapshotModules, assets: readonly LinkAsset[], emissions: PluginEmissionSnapshot, pluginAssets: readonly PluginAssetProduct[], context: OperationContext): Promise<Outcome<LinkProduct>>;
  publish(request: PublishRequest, context: OperationContext): Promise<Outcome<PublishResult>>;
}
```

`SnapshotId`, `SnapshotModules` and `GraphSnapshot` are owned by the [graph](../graph/SPEC.md); `AssetRequest`, `AssetProduct` and `PluginAssetProduct` by [assets](../assets/SPEC.md); and `PluginEmissionSnapshot` and `ArtifactReference` by [plugin](../plugin/SPEC.md). Build owns the reference claims and link inputs above. `ValidatedManifestInput` contains the complete generation-bound route snapshot IDs, CSS ordering and asset associations, client/server reference mappings, and server runtime entries, with the producing adapter and schema major for each. The caller supplies the pinned graph provider and every resolved graph asset's request and captured bytes, including inline assets, for this snapshot; compare graph asset bytes and identity to graph-owned captures before linking. Asset identities, paths, bytes and watch inputs must belong to that same generation and input capture; unavailable, inconsistent or mislabeled inputs are errors, never live reads during linking. The linker reads each reachable script's captured source, compiler code, map and facts through the provider and uses the captured CSS and asset records for non-script edges. The entries must be included in that snapshot, and request, provider and context session/generation, snapshot and environment must agree. The caller retains the provider until linking finishes.

Each portable route artifact contains the versioned route snapshot data needed by a qualified topology validator and is bound to the stated owner, schema, generation, snapshot, environment, completeness and digest. Validate its availability and correspondence before publishing. A partial or opaque route artifact cannot prove disjointness; topology requires an independently enforceable ingress partition or rejects the composition. Exact artifact encoding and producer interface remain a TOP-0 review gate.

The caller also pins the sealed plugin emission snapshot from the same session/generation through linking and validation, even when empty. Assets materializes its complete captures once under its contract; the caller supplies the products, which the linker verifies against the snapshot. Each environment's link product includes its own emissions, including unreferenced emissions, without pretending they are graph captures. `pluginReferences` is the complete set of host-tracked occurrences in each exact captured document revision: source ID and bytes bind the positions to that revision; module inputs must match the pinned snapshot's captured module or compiler output, and HTML inputs must match the pinned entry capture. Carry occurrences through compilation, transforms and link/code generation using literal-aware host operations and compose their maps. Resolve placeholder IDs via the sealed snapshot and matching asset products, obtain URLs from assets for the actual referencing output path, render complete JS literals and structured CSS/HTML URL values with context-specific escaping, and reject ambiguous, computed, missing, stale, foreign, overlapping or untracked occurrences. Resolve output placement and naming without circular URL/hash dependencies, or diagnose an unsupported cycle. Never scan output for magic strings or inject raw URLs. Match emission ownership and environment, retain one output for repeated uses, and verify bytes, digest, path and manifest membership before publishing. Any collision, failed hook, cancellation or supersession before the pointer switch discards provisional Forge-controlled outputs; late hook results cannot add assets or publish.

Cross-environment `referenceClaims` are distinct from plugin asset placeholders. Discovery supplies the producer/version/schema, generation, role, ID and both immutable source/module/export/environment/snapshot identities before link; chunk paths and output exports are not yet known. Each link emits endpoints only for the claim sides in its environment and snapshot, with actual output chunk and export. The publication coordinator combines both sides into the versioned `ReferenceArtifact` and validates the complete required claim set against its producer's schema and the actual products. Missing or duplicate sides and unexpected claims fail. Do not feed already-resolved final chunk targets back as a prerequisite to calculating those chunks.

Each reference artifact records its producer and version, schema major and generation. Each reference ID maps its immutable source IDs, modules and exports across source and target endpoints, with both environment and snapshot identities and the exact emitted chunk path and output export for each endpoint. Roles and endpoint meaning are producer-defined and versioned, not inferred from filenames. Validate the required reference set against the producer's versioned schema and negotiated capability, the captured sources, modules and exports, and the actual link products: reject missing, stale, swapped, duplicate, unresolved or misdirected IDs, environments, snapshots, chunks or exports before publication. A path existing in some other product is not sufficient. Schema majors and producer versions are compatibility gates, not a promise that arbitrary versions interoperate.

Built-in link targets are Bun and browser. A custom runtime requires an explicitly identified provider and a required capability negotiated under the [shared contracts](../../CONTRACTS.md); an unqualified, missing or incompatible provider fails before linking. Runtime-specific external handling must be supported by that selected target.

`Outcome.ok` returns the complete product, including all preserved externals and their reasons; `Outcome.error` contains diagnostics and no product, and `Outcome.cancelled` contains no product. Reject mismatched identities, missing data, unresolved required imports, conflicting output paths and unsupported module semantics before publication. Production linking traverses the complete reachable graph, including statically discoverable dynamic imports even when unvisited during development. Linking resolves imports and re-exports, constructs symbol references and module strongly connected components, preserves ESM live bindings and dynamic-import timing, CommonJS cycle behavior, top-level-await dependency ordering and independent parallel evaluation, and observable side-effect execution and order across chunks. If those semantics cannot be represented, diagnose the case instead of silently changing it. It partitions dynamic entries and shared dependencies, emits cross-chunk references and composes maps. Tree shaking must retain observable side effects. Computed dynamic imports and CommonJS whose semantics cannot be represented are preserved as runtime externals only when `externalPolicy` permits and the chosen runtime supports them; otherwise they are diagnosed. Development's demand-driven behavior and update contract are described in the [dev spec](../dev/SPEC.md); an unvisited development route is not evidence that production may omit it.

## Commit protocol

Create an immutable staged generation, validate chunks, reference maps and asset ownership, then switch the active manifest pointer. The adapter-owned [`ApplicationPlan`](../adapter/SPEC.md) lists environments and entries without an optionality flag. Publication requires products for every declared environment and entry, with all metadata present, mutually consistent and in the context generation, before staging a single manifest; an environment with no representable product fails explicitly. The publication coordinator serializes cancellation and supersession registration with the final eligibility check and compare-and-publish operation. Under the same lock or equivalent linearizable transaction, check that the complete product set is validated, the context is not cancelled or superseded, and the active pointer equals `expectedActive`; atomically compare and replace that pointer as the publication linearization point. A cancellation or supersession registered first prevents publication; one registered after the pointer switch cannot undo it, and the call reports `published`, not `cancelled`. A pointer mismatch returns `superseded`; validation or storage failures return `Outcome.error`, and cancellation before the switch returns `Outcome.cancelled`. A crash with an uncertain response is reconciled against the durable pointer and manifest, not retried as an unconditional publish.

Keep the prior generation if any step before the pointer switch fails; never promise a universally atomic directory replacement. Stage on the pointer's filesystem and require an atomic pointer replacement supported by the platform; fail closed if unavailable. The versioned build manifest records generation, snapshot ID, environment, entries, chunks, CSS, assets, references and target runtime. Published generations remain immutable and are retained while active, pinned by in-flight requests or runtime instances, or needed by supported browser sessions; garbage collection follows the retention policy in the [dev spec](../dev/SPEC.md) where applicable.

## Deployment topology

Publishing all required environments of one application as one validated generation is distinct from independently deploying and releasing backend and frontend topology units. The [topology composition revision](../topology/SPEC.md) pins independently qualified unit releases, whose build generations may differ; it is not a build generation, and the application pointer does not atomically release independent deployments. The topology plan accounts for routes, assets, transport, version contracts, mixed process and deployment boundaries, compatibility and rollout. A monolith build, a service bundle, or emitted route metadata alone does not establish interchangeable behavior, arbitrary transport equivalence or independent microfrontend deployment. Version tuples remain explicit compatibility gates; qualify each supported topology and tuple against end-to-end fixtures before claiming support.

## Acceptance

Run semantic differential fixtures for ESM and CommonJS cycles across dynamic chunks, live bindings, dynamic-import timing, top-level-await dependency ordering and parallel independent branches, export-star ambiguity and side-effect execution and order on supported Bun and browser targets. Include an unvisited dev route whose dynamic dependency must appear in the complete production graph, and assert unsupported semantics or external policies diagnose. Verify source maps, deterministic naming, Windows path behavior, crash recovery, chunk identity, CSS ordering and private-source exclusion. Exercise custom runtime capability negotiation. Reject missing, stale and swapped reference IDs, source/export mappings, environment/snapshot identities and exact chunk/export targets, including same-generation but different-snapshot inputs and incompatible producer/version tuples. Race two publishers, cancellation and supersession on both sides of the pointer switch; verify exactly one eligible winner and the documented outcome, including crash reconciliation. Prove old pinned products remain available. Do not claim arbitrary ESM/CJS parity until those cases are supported and measured.

An end-to-end native plugin fixture emits mutable input bytes, references one emission repeatedly in JS, CSS and HTML, and verifies captured output bytes, escaped URLs with non-root and relative bases, composed maps and complete asset/build manifests. Reject missing, stale, foreign and cross-environment references, ambiguous dynamic/code-generated positions, unsafe filenames and plugin/graph/public/chunk collisions. Cancel or supersede during hooks, materialization, linking and immediately before publication; verify no late emissions, cache commits, output writes or manifest activation, discard provisional staging, and retain the prior generation. External side effects of arbitrary plugin code are not asserted to roll back.