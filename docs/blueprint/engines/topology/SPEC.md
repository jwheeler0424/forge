# Topology Engine Specification, Draft V1

Status: proposed design, not an implemented API or verified compatibility claim. [Shared contracts](../../CONTRACTS.md) and [decisions](../../DECISIONS.md) govern if this draft conflicts. See [architecture](./ARCHITECTURE.md), [plan](./PLAN.md), and [research](../../research/TOPOLOGY.md).

## Objective and boundary

Describe, validate and compose independently published frontend and backend releases in a single process, separate processes, or an arbitrary mixture of declared placements. A topology graph contains units, placements, ownership and protocol edges; it is not the environment-scoped [module graph](../graph/SPEC.md), the workspace/task graph, or a routing graph. Build and routing providers own their snapshots and semantics; topology references their immutable products. A build generation is session-qualified and is not a globally ordered release or composition revision.

The engine plans and validates; qualified delivery and deployment adapters stage artifacts, activate a composition and run it. Emitting a plan does not deploy. The existing [build spec](../build/SPEC.md) controls per-build publication; the composition protocol below is a separate, proposed deployment contract. Request/response edges require explicitly qualified adapter contracts; no single request model applies to every transport.

## Proposed data contracts

The following TypeScript shapes are design sketches, not exported declarations or a settled wire format. Shared `Generation`, `EnvironmentId`, `ModuleKey`, `Digest`, `CapabilityOffer`, `CapabilityRequirement`, `OperationContext` and `Outcome` are defined in [CONTRACTS](../../CONTRACTS.md); shared types are referenced, not redefined. A host implementation supplies them in scope. All IDs below are opaque strings, scoped by their named owner; `ReleaseRef` identifies immutable bytes, not a mutable tag. URLs are absolute after validation. `PolicyRef` denotes a versioned, immutable adapter-owned policy document, not a secret or an assertion that the policy is enforced.

```ts
type UnitId = string;
type PlacementId = string;
type CompositionId = string;
type RevisionId = string;
type PolicyRef = { owner: string; schemaMajor: number; uri: string; digest: Digest };
type ReleaseRef = { unit: UnitId; release: string; manifestUri: string; manifestDigest: Digest };
type ArtifactRef = { uri: string; digest: Digest; mediaType: string; size: number };
type SnapshotRef = { owner: string; generation: Generation; id: string; environment: EnvironmentId };
type RouteSnapshotRef = SnapshotRef & {
  schemaMajor: number; completeness: "complete" | "partial"; records: ArtifactRef;
};
type Endpoint = { unit: UnitId; name: string };

interface UnitRelease {
  schemaMajor: number;
  ref: ReleaseRef;
  buildSnapshots: readonly SnapshotRef[];
  buildManifest: ArtifactRef;
  kind: "frontend" | "backend";
  entries: readonly { name: string; artifact: ArtifactRef; role: string }[];
  assets: readonly ArtifactRef[];
  routeSnapshots: readonly RouteSnapshotRef[];
  releaseDependencies: readonly ReleaseRef[];
  offers: readonly CapabilityOffer[];
  requires: readonly CapabilityRequirement[];
  policyRefs: readonly PolicyRef[];
}
type Placement = {
  id: PlacementId;
  kind: "process" | "deployment" | "static-origin";
  targetAdapter: string;
  units: readonly UnitId[];
  runtimePolicy: PolicyRef;
};
type FrontendBinding =
  | { kind: "path"; unit: UnitId; origin: string; prefix: string; routePolicy: PolicyRef }
  | { kind: "remote"; host: UnitId; unit: UnitId; slot: string; loader: string; contract: PolicyRef; css: PolicyRef }
  | { kind: "frame"; host: UnitId; unit: UnitId; slot: string; origin: string; sandbox: PolicyRef; messages: PolicyRef };
type EdgeProtocol =
  | { kind: "http"; version: string; contract: PolicyRef; delivery: PolicyRef }
  | { kind: "rpc"; protocol: string; version: string; contract: PolicyRef; delivery: PolicyRef }
  | { kind: "queue"; protocol: string; version: string; contract: PolicyRef; delivery: PolicyRef }
  | { kind: "in-process"; contract: PolicyRef; delivery: PolicyRef };
interface Edge { from: Endpoint; to: Endpoint; protocol: EdgeProtocol; authorization: PolicyRef; trace: PolicyRef }
interface RouteClaim {
  unit: UnitId; origin: string; methods: readonly string[] | "*";
  pathSpace: PolicyRef; delegation?: PolicyRef;
}
interface TopologyPlan {
  schemaMajor: number;
  composition: CompositionId;
  placements: readonly Placement[];
  releases: readonly ReleaseRef[];
  frontends: readonly FrontendBinding[];
  edges: readonly Edge[];
  routes: readonly RouteClaim[];
  capabilities: readonly CapabilityRequirement[];
  activationPolicy: PolicyRef;
}
interface CompositionRevision {
  schemaMajor: number;
  composition: CompositionId;
  revision: RevisionId;
  plan: TopologyPlan;
  resolvedReleases: readonly ReleaseRef[];
  dispatch: ArtifactRef;
  browserComposition: ArtifactRef;
  derivedOutputs: readonly { name: string; artifact: ArtifactRef }[];
}
type ValidatedRevisionRef = {
  composition: CompositionId; revision: RevisionId; schemaMajor: number;
  content: ArtifactRef;
};
type ActivationResult =
  | { kind: "activated"; revision: RevisionId }
  | { kind: "conflict"; active: RevisionId | null };
interface TopologyService {
  validate(plan: TopologyPlan, releases: readonly UnitRelease[], context: OperationContext): Promise<Outcome<ValidatedRevisionRef>>;
  activate(revision: ValidatedRevisionRef, expectedActive: RevisionId | null, context: OperationContext): Promise<Outcome<ActivationResult>>;
}
```

`UnitRelease` is a validated projection of an independently published manifest. Its `ref.manifestDigest` identifies the complete manifest bytes excluding any self-referential digest field; the serialization rule is an unresolved wire-format choice. `buildSnapshots` lists every contributing owner-, session/generation- and environment-qualified snapshot, including server and client environments for SSR; `routeSnapshots` lists every applicable route snapshot with the same qualification. Each route snapshot references immutable, portable published records, including the routing provider's dialect and version, raw patterns, methods, order, certainty and completeness, sufficient for its qualified comparison adapter to reproduce the published analysis. A session-local ID alone is not portable evidence. Every entry and asset must be listed by the referenced build manifest or explicitly supplied and validated by its producing adapter. The manifest includes server/client entry and reference mappings, ordered CSS and artifact origins via its entries and policy references. A release must have complete build products for all its declared environments; each snapshot is checked against its producing session and environment, and releases from different builds may have different generations. The composition revision fixes the selected release set and derived routing and browser outputs, but is not itself a build generation. All output references resolve to immutable, retained bytes. A process containing several units is normally rebuilt and released as one deployable group; logical units sharing it cannot claim independent binary deployment without a qualified dynamic-loading boundary.

Each `releaseDependencies` entry is an exact dependency on another selected immutable release, not a mutable version range. The directed graph has selected releases as vertices and requiring-release to required-release edges. Validation rejects missing or mismatched dependencies, self-dependencies and cycles, including cycles across otherwise independently published releases. No member of a cycle may be promoted alone or as a group until a separately specified and qualified joint atomic compatibility scheme defines and proves safe group promotion; ordinary pointer CAS alone is not that scheme. Dependency compatibility and the graph are checked again for rollback.

`validate` checks schema versions, identities, exact release/manifest digests, allowed origins and paths, ownership, referenced policy schemas, adapter capabilities, placement, dependency graph, route overlap, compatible contracts and all output references before producing a revision. It stores the complete revision as immutable bytes in an authorized durable store and returns a reference to those exact bytes. The content digest and schema bind the composition and revision identities, plan, exact resolved release set, dispatch and browser outputs, and every other required derived output, including deployment descriptors and checks where applicable; names in `derivedOutputs` are unique. A revision ID is never reused within its composition. A durable validation record binds the reference to the authoritative validation result. The content reference is an identifier, not authorization or proof of validation by itself. Required capability names and accepted majors follow the shared negotiation rules; unavailable required capabilities fail, explicitly optional ones may be omitted, and ambiguous offers fail. Negotiation of application protocol schemas, framework/runtime and singleton dependencies is separate and adapter-owned: pin versions and prove compatibility; a shared major alone is not proof. More than one acceptable major requires an explicit deterministic selection policy or fails, pending shared-contract resolution. Plans are data-only; neither schema strings nor user-provided URLs authorize fetching arbitrary destinations.

## Route ownership

Claims partition origin, method and path space, including assets, API and navigation. The routing provider owns dialect semantics; topology must not invent a universal router rank. Use a qualified path-space adapter to normalize and compare case, encoded paths, separators, trailing slash, methods, wildcards and prefixes consistently with the actual ingress. For route-level proof, it consumes the exact immutable published route records for every applicable snapshot, not an ephemeral snapshot ID or a newly discovered graph. Missing, inaccessible, mismatched or unsupported records cannot prove disjointness; reject activation unless a separately owned ingress partition is enforceable at the actual ingress and excludes the unproven space. A nested prefix is accepted only with explicit delegation establishing the winner and remainder handling; duplicate or overlapping claims without proven disjointness/delegation fail with both owners. Unknown methods, opaque/dynamic registrations or partial route snapshots cannot prove non-overlap; reject activation unless an explicitly owned, enforceable ingress partition excludes the unknown space. Runtime dispatch must match the validated partition; never silently resolve a conflict by order. Navigation fallback applies only inside its owner and must not swallow API or asset misses.

## Frontend composition

- **Path:** ingress dispatches a navigation namespace to a release's document and owned assets. Direct links, reloads, base URLs, redirects and client-side fallback remain correct under its mount. A path mount alone is not in-page composition.
- **Remote:** a host loads a separately released remote into a declared slot through a qualified loader and mount/unmount contract, with explicit error boundary, data/event API, framework and shared-dependency compatibility. Import maps or Module Federation are possible adapters, not equivalent or adopted by default. Remote code runs with host page privileges; CSS modules and naming conventions reduce collisions but do not sandbox code or global styles.
- **Frame:** an embedded document has an explicit `sandbox` token set, allowed origin, navigation/permissions policy and versioned message schema. Same-origin plus permissive sandbox tokens can eliminate isolation; choose a different origin and least privilege where isolation is needed. Verify message source and exact origin, schema and limits; opaque-origin frames need a separately reviewed channel bootstrap, never origin `null` as identity. Frames own their documents and assets; their rendering is not host hydration.

The composition pins exact frontend release and asset URLs before responding. An SSR adapter must pin one composition revision, server release, client entry, references, CSS and remote versions across the whole stream and hydration; serialize a non-secret revision identity into the document, serve its pinned immutable assets and keep them available for the supported browser-session window. On missing or mismatched metadata, fail before streaming when possible; after headers or partial stream, abort or render the framework's explicit error boundary, never silently hydrate with newer bytes. A client-only remote or frame is not advertised as SSR/hydration capable. Import maps cannot retroactively remap already resolved imports; active documents retain their chosen mapping. Service workers, CDN caches and back/forward history must preserve pins or trigger a deliberate reload/error, never a mixed revision.

Each release names asset base URLs and ordered CSS, resolves CSS URLs/fonts, dynamic imports and preloads against the producing release, and rejects collisions or inaccessible references. Immutable public versioned assets may use long-lived cache headers; mutable composition discovery and HTML need revalidation or no-store according to sensitivity. Personalized HTML must not leak via shared caching. Retention covers active and rollback revisions, in-flight streams, browser sessions, caches and deployment propagation; expiration and eviction policy are operational inputs, not guarantees by HTTP caches.

Pinned documents can issue new API, loader, action and server-function calls long after their initial response, including after forward activation or rollback. For the entire supported active-browser lifetime, the activation policy must either provide qualified version-aware routing from each pinned client revision to retained compatible backend releases and contracts, or establish compatibility of every reachable active client with the backend serving each call. The same gate covers both forward activation and rollback, including clients served during propagation; inability to enumerate or bound active clients or prove compatibility fails activation. Revision-aware routing must validate and authorize the revision selection, retain its backend and dependencies, preserve authentication and authorization, and fail explicitly if the pin is unavailable or invalid. A client-supplied revision is not authority to access a backend. Never silently reselect the latest revision for a pinned client's calls. A forced expiration or reload is valid only when explicitly enforced before calls and included in the supported lifetime policy; it must not silently send incompatible calls to the current backend.

## Backend boundaries and effects

Each unit has a placement and named endpoints; edge protocol and serializer, request/response or message schema, version and error mapping are explicit. In-process request/response calls use the same validated contract and serialization behavior as the *specific* network request/response adapter when parity is claimed, including headers, identity, streams, cancellation and errors to the qualified extent. Direct function calls or shared-memory state do not automatically satisfy that contract. Placement changes do not preserve scheduling, failure domains, transaction boundaries or performance by assertion.

HTTP and RPC may represent synchronous requests; a queue is asynchronous delivery with acknowledgement, redelivery, ordering, durability and dead-letter behavior determined by the chosen broker contract. No automatic translation between HTTP, RPC and queue or promise of equivalent side effects is allowed. A bridge is an explicit application-owned unit with separately qualified contracts and failure behavior.

Every edge's delivery policy defines an end-to-end deadline, per-attempt timeout, cancellation, bounded retries/backoff and retryable outcomes. A timeout or disconnect after dispatch has an **unknown outcome**: cancellation is best effort, not rollback. Retries of side-effecting operations require an explicit stable per-intent idempotency key and receiver-owned durable atomic deduplication scoped to operation, principal and payload, with retention and replay/conflict behavior. Where effects cross transactional boundaries, specify an application-owned reconciliation/outbox strategy; no general exactly-once effect is promised. Queue delivery policy additionally states acknowledgement point, retry limits, ordering/partition scope, poison-message handling and dead-letter/recovery ownership. Default to no automatic retry absent an explicit qualified policy. Preserve declared side effects and authorization in all placements; compare only behaviors a fixture specifies as equivalent.

## Activation, rollback and coexistence

1. A producer publishes a complete immutable release manifest and all referenced artifacts under versioned identities. Publishing alone never changes a running composition.
2. A composition owner selects exact release refs, including unchanged units, validates the complete set and obtains an immutable validated revision reference binding dispatch and browser composition outputs. It stages those exact bytes and checks availability, compatibility and required readiness without deleting the active revision. There is no requirement to rebuild other units merely because one release changed.
3. Activation accepts only that reference, never a caller-supplied revision body. The authorized adapter retrieves the stored bytes and validation record, verifies identity, schema and digest, and authoritatively revalidates the exact release set, derived outputs, dependencies, compatibility with active browser revisions, availability, readiness and all current eligibility policies before switching. Missing, substituted, mutated, unvalidated, revoked or stale data fails without switching. Mutable eligibility facts and cancellation/supersession must be fenced or otherwise coordinated with the final eligibility check and CAS so they cannot invalidate it in the gap; if the adapter cannot provide this guarantee, fail closed. The adapter performs one durable linearizable compare-and-swap of the authoritative revision pointer to the full validated reference, conditional on `expectedActive`. The pointer change is the linearization point. If cancellation wins, return cancelled; if the switch wins, return activated even if cancellation arrives later. A stale expected pointer returns conflict; storage or validation failures return error without switching. If the deployment cannot provide this primitive, fail closed for this activation mode.
4. Routers and renderers retrieve the exact referenced revision from the authorized store, verify its schema, identity and content digest and load all required outputs before serving it; inaccessible or mismatched content fails closed, never falls back to latest. They acquire one revision for each request and keep it through completion or abort, subject to the pinned browser-call policy above. Distributed propagation is not instantaneous: each serving instance must load a complete revision before serving it and retain the prior one while draining; deployments must define acknowledgement, routing and availability gates before claiming a global cutover. The CAS is atomic only for the authoritative pointer, not a globally simultaneous serving switch. A crash with uncertain response is reconciled against the authoritative pointer before retry.
5. Rollback activates a newly validated revision selecting retained prior releases, using the same compare-and-swap and readiness checks. Already served documents and in-flight work continue pinned to their old revision; rollback does not undo database writes, emitted messages or external effects. Contract, data and message compatibility across old and new consumers, workers and producers is an application obligation; block rollback when it cannot be established. Garbage collection waits for the full retention horizon and drains, including rollback and browser sessions.

## Trust, health and failure

The manifest and adapter boundaries accept untrusted external data: validate schema, sizes, digests, origins, references and ownership, and enforce destination allowlists and handle-bound file access per shared contracts. Digests identify content, not authority; authenticate publishers and authorize activation separately. Do not let browser input select internal hosts. Cross-origin module, font and API requests must satisfy actual Fetch/CORS rules, including credentialed origins and preflight; CORS is not authorization. CSP must permit exactly the required script, style, connect and frame sources and remote `frame-ancestors`; it does not establish trust in loaded code. Each receiving backend authenticates and authorizes independently, with explicit credential delegation, audience, CSRF and cookie policy. Do not expose server credentials in browser manifests.

Propagate validated W3C trace context for HTTP, and adapter-defined mappings for queues/RPC; never use trace IDs as identity or put secrets or personal data in trace fields. Record composition/release IDs, route owner, endpoint, outcomes and latency without sensitive payloads. Distinguish process liveness, startup and readiness; readiness gates required dependencies according to policy, while optional unavailable remotes use declared fallback. Do not make a remote dependency failure automatically fail liveness and trigger restart storms. Define bounded health checks and explicit behavior for unavailable routes, partially streamed responses, unavailable assets, and recovery. No fallback may cross a security or version boundary silently.

## Acceptance matrix

All rows are **planned, unverified**. Each becomes a supported capability only after a pinned end-to-end fixture passes on its declared platform, runtime, browser, adapter and framework tuple; no row certifies arbitrary combinations.

| ID  | Frontend                           | Backend placement/edge                                | Required proof                                                                                               |
| --- | ---------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| T1  | Single document                    | One process, in-process request/response              | Dispatch, auth, serialization and effects; compare T2 only for declared contract                             |
| T2  | Single document                    | Separate HTTP service                                 | Same declared cases as T1 plus actual network timeout and unknown outcome                                    |
| T3  | Path-mounted independent documents | Monolith with in-process boundary                     | Direct/reload/deep link, assets, route conflicts, isolated release selection                                 |
| T4  | Path mount                         | Separate HTTP services                                | Independent frontend release, new composition, rollback and old browser assets                               |
| T5  | In-page remote                     | Monolith                                              | Actual host/remote slot interaction, lifecycle, CSS/dependency conflict and failure boundary                 |
| T6  | In-page remote                     | Separate services                                     | Independent remote publish without host rebuild; activate, SSR/hydrate pinned releases, rollback/coexistence |
| T7  | Sandboxed frame                    | Monolith or service                                   | Cross-origin policy, constrained messaging, navigation and blocked permissions                               |
| T8  | Path + remote + frame              | Mixed process and HTTP service, explicit queue worker | One user flow through all boundaries; queue semantics and replay independently verified                      |
| T9  | Any applicable mode                | Qualified RPC or queue edge                           | Actual selected adapter/protocol, version failure, deadlines, duplicate delivery, authorization and recovery |

For each applicable T1-T9 fixture, explicitly exercise unsupported capabilities, ambiguous providers, missing release/assets, mismatched manifests, route overlaps and opaque registrations. Include SSR releases with multiple environment and route snapshots, cross-session records, missing or tampered route artifacts, and an enforceable ingress partition versus an unenforced claim. Reject missing dependencies, self-cycles and multi-release cycles on both promotion and rollback. Attempt activation with an unvalidated or substituted revision, mutated bytes or derived outputs, changed release set, wrong schema/digest, revoked validation and eligibility changed between revalidation and CAS; assert the pointer does not switch. Race publishers/activators and cancellation before and after the pointer switch; inject storage failure, stale compare, crash and recovery, failed readiness, partial stream, unavailable remote and old-session asset access. Test old browser API, loader, action and server-function calls after both forward activation and rollback: prove version-aware routing to retained compatible backends or reject activation without complete lifetime compatibility, and reject unavailable or unauthorized pins without selecting latest. Test per-intent duplicate submissions, concurrent retries and uncertain commit, broker redelivery and poison messages without claiming exactly once. Exercise cross-origin CORS preflight, CSP denial, auth/CSRF, trace propagation, cache variation, redirects, Windows paths, and recovery. Record executable fixture commands, dependency and upstream versions, platform and results when implemented; no fixture exists or has been run as part of this draft.

## Unresolved choices

Composition control-plane ownership and persistent CAS backend; release/manifest serialization and discovery; ingress partition language and normalization; pin/retention durations and garbage collection; optional capability fallback; remote loader and framework/version matrix; CSS isolation mechanism; queue broker semantics and trace mapping; policy schema and secrets ownership; rollout acknowledgement and multi-region consistency; deployment adapter support and conformance budgets. These require owner and cross-engine review, not silent defaults.
