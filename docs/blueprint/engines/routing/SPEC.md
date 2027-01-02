# Routing Engine Specification, Draft V1

## Objective and boundary

Build inspectable route graphs and generate framework-specific artifacts while preserving the original framework runtime's matching and dispatch behavior. Initial dialects are TanStack Router, React Router, Hono and Express; opaque dynamic registrations remain explicitly opaque.

## Interface

The system-owned identifiers, `ModuleKey`, `Span`, `Diagnostic`, `OperationContext` and `Outcome` follow [shared contracts](../../CONTRACTS.md). Routing owns the following types; the adapter plan supplies route sources, not alternative definitions.

```ts
type RouteSourceSpec =
  | { kind: "files"; root: string; include: readonly string[]; exclude: readonly string[] }
  | { kind: "module"; entry: ModuleKey; exportName?: string }
  | { kind: "virtual"; id: string; owner: string };
interface RouteGraphRequest {
  dialect: string;
  dialectVersion: string;
  sources: readonly RouteSourceSpec[];
  environment: EnvironmentId;
}
interface RouteGraphSnapshot {
  id: string;
  generation: Generation;
  dialect: string;
  dialectVersion: string;
  routes: readonly RouteRecord[];
  completeness: "complete" | "partial";
  dependencies: readonly SourceId[];
}
interface RouteRecord {
  id: string;
  parent?: string;
  source: { id: SourceId; span?: Span; module?: ModuleKey };
  rawPattern: string;
  methods: readonly string[] | "*" | "unknown";
  order?: number;
  behaviors: readonly { kind: string; reference?: ModuleKey }[];
  certainty: "static" | "introspected" | "opaque";
}
interface RouteMatchRequest { method: string; path: string }
interface RouteMatchCandidate {
  routeId: string;
  params: Readonly<Record<string, string | readonly string[]>>;
  certainty: "certain" | "possible";
  explanation: string;
}
interface RouteMatch {
  candidates: readonly RouteMatchCandidate[];
  completeness: "complete" | "partial";
}
interface GeneratedFile {
  path: string;
  content: Uint8Array;
  owner: string;
  sourceDependencies: readonly SourceId[];
}
interface RouteDialect {
  discover(request: RouteGraphRequest, context: OperationContext): Promise<Outcome<RouteGraphSnapshot>>;
  match(graph: RouteGraphSnapshot, request: RouteMatchRequest): Outcome<RouteMatch>;
  generate(graph: RouteGraphSnapshot, context: OperationContext): Promise<Outcome<readonly GeneratedFile[]>>;
}
```

Each route snapshot ID is unique within its session and identifies an immutable route graph; publication compares it together with its session-qualified generation. A route retains source identity, parent, raw dialect pattern, parsed representation where provable, methods, registration order, behavior references and certainty. File sources include discovery roots and patterns; module sources identify an environment-specific entry; virtual sources are resolved by their named owner. Missing sources and unknown owners are diagnostics. Discovered source snapshots and external configuration are dependencies; separately track directory watches and absent candidate paths needed for recovery.

`match` is static analysis, not runtime dispatch: it returns candidates in provable precedence order, captured parameters where known, explanations and completeness. Opaque registrations or unsupported dynamic conditions produce possible candidates or a partial result, never a certain absence, winner or middleware chain. Malformed input and unsupported dialect semantics return an error diagnostic, not an empty match. The adapter defines the supported input path, decoding, case, trailing slash, optional, splat and method rules for its pinned version; query and fragment handling must be explicit. Runtime adapters and the framework govern actual middleware, redirects, method handling and dispatch. A partial graph cannot certify absence of collisions or unreachable endpoints. Arbitrary dialect behavior is not assumed expressible by a universal rank table.

For application requests, the host pins the published generation and hands the original request and that generation's routing/render artifacts to the version-qualified framework adapter. The framework matches and dispatches, including middleware, redirects, errors, loaders and actions, and supplies its actual request data and dispatch result to its renderer; non-render responses pass through. Static candidates are never promoted to matched routes or a runtime execution chain. See the [render spec](../render/SPEC.md) for lease and response lifetime and the [build spec](../build/SPEC.md) for artifact validation. Support is gated by tested framework, adapter and renderer version tuples, not by a broad dialect compatibility claim.

## Generation and security

Generate TypeScript route declarations and framework-required manifests deterministically for supported dialect/version pairs. `GeneratedFile` paths are relative to an owned output root; generation validates paths, ownership and collisions, and records source dependencies. Stage and publish only for the matching generation; never overwrite a user-authored file without explicit ownership. Unsupported or incomplete input must be diagnosed when it cannot produce sound artifacts. Execute route configuration only in an explicitly trusted isolated process with documented side effects; isolation is not a security sandbox. Dynamic registrations are not executed merely by passive inspection.

## Acceptance

Compare upstream route generation, static candidate claims, runtime matching and types across static, dynamic, pathless, nested, index, encoded, malformed, optional, splat, duplicate and conflict cases. Exercise opaque and conditional registration, partial results, source watches, output ownership, collisions, cancellation, edits and recovery. Integration fixtures hand real requests to the framework and verify middleware order, redirects, errors, actions and request data, including partial static graphs and generation switches without fabricated matches or mixed artifacts. Express `next('route')`, Hono registration order, React Router framework middleware and TanStack ranking are distinct tests; a type-only test is not runtime parity. Qualify each capability against pinned version tuples; untested combinations remain unsupported.