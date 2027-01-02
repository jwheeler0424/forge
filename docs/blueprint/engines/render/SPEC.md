# Render Engine Specification, Draft V1

## Objective and boundary

Coordinate framework-owned rendering, streaming and server references across compatible client, server and RSC generations. Forge does not implement React Flight or replace framework authorization.

## Interface

System owns `Generation` and `Outcome` ([shared contracts](../../CONTRACTS.md)); assets owns `AssetRef` ([asset specification](../assets/SPEC.md)); topology owns the proposed `CompositionRevision` and `ReleaseRef` ([topology specification](../topology/SPEC.md)). Route IDs are from the routing snapshot, not evidence that dispatch has occurred. The following shapes are proposed, not implemented interfaces.

```ts
interface FrameworkRenderInput {
  owner: string;
  protocolMajor: number;
  value: unknown;
}
interface CompositionAssetGroup {
  release: ReleaseRef;
  generation: Generation;
  environment: EnvironmentId;
  snapshot: { owner: string; id: string };
  manifest: ArtifactRef;
  schemaMajor: number;
  producer: { owner: string; version: string };
  assets: readonly { id: string; ref: AssetRef; roles: readonly ("style" | "preload" | "script")[] }[];
}
type RenderRequest = {
  request: Request;
  signal: AbortSignal;
  dispatch: FrameworkRenderInput;
} & (
  | { generation: Generation; assets: readonly AssetRef[]; composition?: never }
  | { generation?: never; assets?: never; composition: {
      revision: CompositionRevision;
      selectedReleases: readonly ReleaseRef[];
      assetGroups: readonly CompositionAssetGroup[];
    } }
);
interface RenderAdapter {
  capabilities: readonly ("ssr" | "stream" | "prerender" | "rsc" | "server-functions")[];
  render(request: RenderRequest): Promise<Outcome<Response>>;
}
```

The host hands the original request and the pinned release's framework-owned routing and render artifacts to the version-qualified framework adapter. The framework performs matching and dispatch, including middleware, redirects, errors, loaders and actions. For delegated rendering it passes the actual dispatch result as `RenderRequest.dispatch` to the selected renderer under an explicitly negotiated, versioned protocol owned by the framework integration. The opaque value preserves the actual request and middleware contexts needed by that renderer; it is not reconstructed from static route candidates or serialized as arbitrary functions. A separately qualified framework may render directly instead, retaining those contexts inside its own supported integration. The [adapter plan](../adapter/SPEC.md) declares which path applies. Static route candidates are advisory only: do not fabricate matched routes or turn candidates into an execution chain. A framework response that does not render is returned as dispatched.

For a single application without composition, acquire a lease on its requested published generation before resolving routes, manifests or assets; its existing flat asset list remains scoped to that build. For composition, acquire one revision lease and a lease for each selected unit release before using its artifacts. The revision pins the selected releases, their per-environment build products and derived dispatch and browser composition route artifacts; verify each against its own release and build, not against another unit's generation. Each asset group binds its local asset IDs and references to the exact release, generation, environment, owner-qualified snapshot, manifest identity, schema and producer version. Resolve IDs only within that group, validate each reference, its roles and generation against the pinned manifest and product, preserve declared CSS and asset ordering, and reject missing, duplicate within-group, stale, swapped, cross-release or cross-snapshot bindings. Colliding local IDs across distinct groups are valid and remain distinct. A URL or digest alone does not establish ownership. Different releases may have different generations; never compare their generations for equality as a composition-wide requirement. `ArtifactRef` is owned by topology and `EnvironmentId` by the shared contracts. The response owner holds all applicable leases through body completion, error or cancellation, and releases each exactly once on every exit, including failures before a response exists. A response without a body releases after completion; disconnect and host shutdown abort outstanding work. Superseding a build or activating a new revision does not invalidate in-flight leases.

Before headers are committed, render failures may select an error status; afterwards they may only terminate or report through the supported renderer protocol. Propagate client cancellation and stream backpressure through the host and adapter to upstream producers; bound buffering and stop work on abort rather than draining an abandoned stream. Unsupported streaming, cancellation or protocol behavior must be diagnosed during capability selection, not silently replaced with a different renderer.

## Security and publication

Browser, SSR and RSC outputs publish only as a validated set with matching reference manifests. The [build spec](../build/SPEC.md) defines producer versions, source/export and target identities, environment snapshots and exact chunk references, and rejects missing, stale or swapped mappings before publication. Schema versions and framework/adapter/renderer version tuples remain explicit compatibility gates, not a claim of broad interoperability. Request leases protect in-flight server work, but do not protect later browser asset fetches: immutable URLs require the independent retention policy in the asset specification. A server function ID identifies a registry entry and is never authorization: each framework adapter documents authentication, CSRF, input limits and dispatch semantics, and rejects unknown or stale references according to its supported protocol. Do not rely on filename-only scans or sentinel scans as proof of confidentiality; enforce graph boundaries and inspect generated output and maps as additional tests.

For supported composed SSR, keep each independently built host and remote's server, browser, CSS and reference products pinned to their respective releases throughout the stream and hydration; serialize a non-secret revision identity and use the revision's browser composition and each producing release's assets. Missing or incompatible metadata fails before headers when possible; after commitment abort or use the qualified framework error boundary, never silently hydrate with newer products. Client-only remotes and frames do not imply SSR or host hydration support. A prior browser can make backend or server-function requests after activation or rollback: the [topology policy](../topology/SPEC.md) and qualified delivery adapter determine dispatch, retention and compatibility across revisions. Serve a retained compatible endpoint only where that policy and contract allow it; otherwise return an explicit supported failure or reload outcome, never silently dispatch incompatible requests or trust a client-supplied revision as authority. Retention and compatibility are bounded operational and application obligations, not a promise that every old client works.

## Acceptance

Test streaming shell and late errors, cancellation before and after headers, disconnect, slow readers and bounded buffering, lease release on every exit, generation switches during streams, old asset fetches, CSP nonce, hydration, prerender collisions and bounds, actions, unknown IDs, middleware order and server-code isolation. Exercise real request data, middleware-provided context, redirects, errors, actions and non-render responses through framework dispatch even when static routing is partial; verify the delegated renderer receives the original dispatch and contexts, and separately exercise qualified direct-framework rendering without serializing functions. Compose independently built host and remote releases with different generations through SSR and hydration, switch revisions during a stream and verify old revision and release leases remain valid; also test a single application without composition. Use colliding session-local asset and snapshot IDs from different producers or releases to verify group qualification, and reject missing, stale, swapped, cross-release, cross-environment and cross-snapshot assets and reference mappings and incompatible producer or framework/adapter/renderer version tuples. Have an old browser contact a backend after activation and after rollback: verify policy-selected compatible delivery where supported and explicit failure or reload for unavailable or incompatible versions. Differential fixtures use pinned version tuples. Ordered arbitrary React streaming is not claimed without an upstream-capability proof.