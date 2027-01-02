# Assets Engine Specification, Draft V1

## Objective and boundary

Resolve and publish non-code resources, HTML entries and worker entrypoints without serving arbitrary workspace files. Asset naming is separate from route matching.

## Interface

System owns `ModuleKey`, identifiers, `OperationContext` and `Outcome` as defined in [shared contracts](../../CONTRACTS.md). Assets owns `AssetProduct` and `AssetRef`; consumers must not substitute a path or digest for the reference.

```ts
interface AssetRequest {
  importer: ModuleKey;
  specifier: string;
  usage: "url" | "raw" | "inline" | "worker" | "wasm" | "html" | "css-url";
}
interface AssetProduct {
  id: string;
  digest: Digest;
  mediaType: string;
  outputPath?: string;
  inlineBytes?: Uint8Array;
  watchInputs: readonly SourceId[];
}
interface AssetRef {
  generation: Generation;
  url: string;
  digest: Digest;
}
interface PluginAssetProduct {
  emission: EmittedArtifactRef;
  owner: PluginInstanceId;
  environment: EnvironmentId;
  product: AssetProduct;
  bytes: Uint8Array;
}
interface AssetService {
  resolve(request: AssetRequest, context: OperationContext): Promise<Outcome<AssetProduct>>;
  materializePlugins(snapshot: PluginEmissionSnapshot, context: OperationContext): Promise<Outcome<readonly PluginAssetProduct[]>>;
  pluginUrl(product: PluginAssetProduct, fromOutputPath: string, context: OperationContext): Outcome<string>;
}
```

`AssetRef` and product IDs are local to their producing build; `generation` alone is not a globally unique owner or release identity. The single-application path may use references in that build's scope. Across composition boundaries, the [render contract](../render/SPEC.md) groups asset IDs and references by exact topology `ReleaseRef`, generation, environment, owner-qualified snapshot, immutable manifest identity, schema major and producer version. Validate each ID, reference, URL and digest against the manifest and the producing release's environment-specific build products before use; matching bytes or local IDs do not authorize a substitution. Resolve CSS, fonts, preloads and dynamic imports against the producing release's base and pinned products. The composition revision pins those products and its derived dispatch and browser composition route artifacts; independently built releases need not share a generation. Missing, stale, swapped, cross-release, cross-environment or incompatible bindings fail rather than falling back to another group.

Imports with ambiguous or unsupported query combinations fail explicitly. The full `ModuleKey`, including its ordered query and attributes, participates in resolution; do not identify an asset by a stripped filesystem path. Identical bytes may share stored content without conflating distinct output names or semantics. URL rewriting preserves fragments and base paths; public files retain their declared path and collide deterministically with generated assets. Worker entries have distinct environments and graph boundaries. Missing sources, incompatible media or unsupported transformations return diagnostics, not placeholder assets.

`PluginEmissionSnapshot`, `EmittedArtifactRef` and `PluginInstanceId` are owned by the [plugin engine](../plugin/SPEC.md); `PluginAssetProduct` and materialization are owned by assets. Given the pinned sealed snapshot and matching session/generation, materialize every emission, including unreferenced ones, from its captured bytes, preserving owner, environment and reference identity. Produce the digest, media type and deterministic output path; no filesystem or plugin callback supplies replacement bytes. `pluginUrl` resolves the public URL under the configured base relative to the referencing output path when needed, after output placement is known. Verify all snapshot IDs and placeholder bindings and reject duplicates, missing captures, mismatched owners or generation, and foreign environments. The build supplies references for the matching environment and uses these products for URL rendering and its validated manifest.

An emission name is one nonempty portable filename, not a path: reject separators, absolute or drive-qualified names, `.` or `..`, control characters, NUL, trailing dots or spaces, and reserved Windows device names (including with extensions). Apply configured target-platform filename restrictions before staging; never interpret a name as a URL or permit traversal. Check final output paths across graph assets, all plugin emissions, chunks, maps and public files, including normalized and target-filesystem case-equivalent names. Any distinct producers claiming the same effective path fail deterministically even when bytes match; repeated references to the same emission are not distinct outputs. Sharing underlying content storage does not waive this collision rule.

## Lifecycle and serving

Products are staged for their operation generation and included in the build's validated manifest before publication; cancellation or a failed build cannot publish partial outputs. A published `AssetRef` resolves to the same bytes for its advertised lifetime. Immutable URLs must be content-addressed or generation-qualified and retained independently of server request leases: a client can fetch an old HTML page's assets after its response closes or a new generation becomes active. Deployment declares retention and cache policy, including CDN behavior and rollback; garbage collection may remove an old asset only after that policy's maximum supported client/cache lifetime and all relevant leases expire. If retention cannot be guaranteed, publication must fail or use an explicitly non-immutable delivery policy, never reuse an immutable URL for different bytes. Stable public paths are not implicitly immutable and require an explicit cache policy.

Only manifest-authorized assets under configured roots may be served. Validate decoded paths, query usage and file identity at access time, including traversal, symlink/junction and replacement races; a prior path check alone is insufficient. Apply explicit size and inline limits, correct media types and safe HTML/CSS URL escaping. Raw and inline imports do not bypass environment or private-source boundaries. Source maps and public files follow explicit exposure policy; worker and Wasm loading follow the target's CSP and origin policy.

## Acceptance

Exercise raw and URL imports, font and image URLs from CSS, inline thresholds, public-file collisions, source maps, non-root and relative bases, HTML escaping, `srcset`, workers and Wasm in dev and production. An emitting plugin fixture verifies captured bytes, repeated references, context-aware URL rendering, rewrite map composition, unreferenced emissions, unsafe names, case-equivalent and graph/public/chunk collisions, and missing, stale or foreign IDs. Compose independent producers with colliding local asset and snapshot IDs and different generations; verify each group's release, owner, environment, manifest, producer and schema binding, rejecting stale or swapped products and manifests. Exercise their pinned assets through supported SSR and hydration, including old browser asset access after activation and rollback. Deny path traversal, encoded traversal, symlink/junction escapes and replacement races. Validate every manifest asset exists before generation publication; test cancellation, no late outputs, failed publication, old HTML fetching assets after a generation switch, rollback, retention expiry and CDN/cache policy. Test that immutable URLs never resolve to changed bytes and private files and disallowed maps are not served.