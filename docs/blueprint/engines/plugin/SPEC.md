# Plugin Engine Specification, Draft V1

## Objective and boundary

Provide Forge-native extension hooks for resolution, loading, transforms, HTML, development and output observation. Vite plugin compatibility is explicitly outside this phase. Plugin code is trusted, but its results are validated.

## Interface

```ts
import type {
  EnvironmentId, ModuleKey, OperationContext, Outcome, SourceId, SourceMap,
} from "@forge/contracts";

type HookFilter = {
  environments?: readonly EnvironmentId[];
  includeIds?: readonly IdPattern[];
  excludeIds?: readonly IdPattern[];
};
type IdPattern = { kind: "exact" | "glob"; value: string };
type WatchInput =
  | { kind: "file"; path: string }
  | { kind: "directory"; path: string; recursive: boolean };
type PluginInstanceId = string;
interface EmittedArtifactRef { readonly id: string; readonly generation: OperationContext["generation"] }
interface ArtifactPlaceholderId { readonly generation: OperationContext["generation"]; readonly __placeholder: unique symbol }
interface CssUrlHandle { readonly id: string }
interface HtmlUrlHandle { readonly id: string }
type ArtifactPlacement =
  | { kind: "js-literal"; startByte: number; endByte: number }
  | { kind: "css-url"; node: CssUrlHandle }
  | { kind: "html-url"; node: HtmlUrlHandle };
interface ArtifactReference {
  occurrence: string;
  placeholder: ArtifactPlaceholderId;
  placement: ArtifactPlacement;
  origin: { kind: "new" } | { kind: "carried"; occurrence: string };
}
interface RemovedArtifactReference { occurrence: string; }
interface EmittedAsset {
  ref: EmittedArtifactRef;
  owner: PluginInstanceId;
  environment: EnvironmentId;
  name: string;
  mediaType: string;
  bytes: Uint8Array;
}
interface PluginEmissionSnapshot {
  generation: OperationContext["generation"];
  assets: readonly EmittedAsset[];
  placeholders: readonly { id: ArtifactPlaceholderId; ref: EmittedArtifactRef; owner: PluginInstanceId }[];
  close(): Promise<void>;
}
type HookResult<T> = { kind: "pass" } | { kind: "handled"; value: T };
type HookHandler<Request, Result> = (
  request: Request, context: HookContext,
) => Outcome<HookResult<Result>> | Promise<Outcome<HookResult<Result>>>;
interface LifecycleContext extends OperationContext {
  command: string;
}
interface HookContext extends LifecycleContext {
  environment: EnvironmentId;
  addDependency(source: SourceId): void;
  watch(input: WatchInput): void;
  emitAsset(asset: { name: string; bytes: Uint8Array; mediaType: string }): Outcome<EmittedArtifactRef>;
  artifactReference(ref: EmittedArtifactRef): Outcome<ArtifactPlaceholderId>;
  cssUrl(bytes: Uint8Array, startByte: number, endByte: number): Outcome<CssUrlHandle>;
  htmlUrl(html: string, startByte: number, endByte: number): Outcome<HtmlUrlHandle>;
  placeReference(placeholder: ArtifactPlaceholderId, placement: ArtifactPlacement): Outcome<ArtifactReference>;
  carryReference(reference: ArtifactReference, placement: ArtifactPlacement): Outcome<ArtifactReference>;
  duplicateReference(reference: ArtifactReference, placement: ArtifactPlacement): Outcome<ArtifactReference>;
  removeReference(reference: ArtifactReference): Outcome<RemovedArtifactReference>;
}
interface ResolveRequest {
  specifier: string;
  importer: ModuleKey | null;
  environment: EnvironmentId;
  kind: "import" | "require" | "dynamic" | "url";
  attributes: Readonly<Record<string, string>>;
}
type ResolveResult =
  | { kind: "module"; key: ModuleKey }
  | { kind: "external"; specifier: string; reason: string };
interface LoadRequest { key: ModuleKey; }
interface LoadResult { source: SourceId; bytes: Uint8Array; mediaType: string; map: SourceMap; references: readonly ArtifactReference[]; }
interface PluginDescriptor {
  name: string;
  apiMajor: 1;
  order: "pre" | "normal" | "post";
  cache: { kind: "fingerprint"; value: string } | { kind: "uncacheable" };
  hooks: readonly HookRegistration[];
  start?(context: LifecycleContext): Outcome<void> | Promise<Outcome<void>>;
  dispose?(): void | Promise<void>;
}
interface TransformRequest {
  key: ModuleKey;
  bytes: Uint8Array;
  mediaType: string;
  inputMap: SourceMap;
  references: readonly ArtifactReference[];
}
interface TransformResult {
  bytes: Uint8Array;
  map: SourceMap;
  references: readonly ArtifactReference[];
  removedReferences: readonly RemovedArtifactReference[];
  dependencies: readonly SourceId[];
  watches: readonly WatchInput[];
}
interface HtmlRequest { id: string; html: string; references: readonly ArtifactReference[]; }
interface HtmlResult { html: string; references: readonly ArtifactReference[]; removedReferences: readonly RemovedArtifactReference[]; }
interface DevRequest { event: string; payload: unknown; }
interface OutputRequest { id: string; bytes: Uint8Array; }
type HookRegistration = { filter?: HookFilter } & (
  | { kind: "resolve"; handler: HookHandler<ResolveRequest, ResolveResult> }
  | { kind: "load"; handler: HookHandler<LoadRequest, LoadResult> }
  | { kind: "transform"; handler: HookHandler<TransformRequest, TransformResult> }
  | { kind: "html"; handler: HookHandler<HtmlRequest, HtmlResult> }
  | { kind: "dev"; handler: HookHandler<DevRequest, void> }
  | { kind: "output"; handler: HookHandler<OutputRequest, void> }
);
```

The import is an illustrative ownership boundary, not a claim that a package exists. Plugin owns the hook types; shared types come from System. A filter matches only listed environments when present; an absent list matches all and an empty list matches none. ID patterns are case-sensitive, with exclusions winning; absent includes match all and empty includes match none. Exact patterns match the complete identifier. Glob patterns are anchored to the complete identifier: `*` matches zero or more non-`/` characters, `?` one non-`/` character, and `**` zero or more characters including `/`; backslash escapes the next character, and other glob syntax is rejected. IDs are matched as supplied, without filesystem case folding or query normalization. For resolve the identifier is the specifier, for load and transform `key.identity` (not query or attributes), for HTML and output the request ID, and for dev the event name. Plugins inspect the full request when those other fields matter. Unsupported or malformed filters are rejected, not ignored.

The host calls resolve and load in deterministic plugin order (`pre`, `normal`, `post`, then effective registration order) until handled; `pass` continues and an error stops the operation. Transform and HTML handlers run in that order, with each handled value feeding the next; `pass` leaves the input unchanged. Dev and output are observations, run in order, and cannot replace the observed value. Hook errors and cancellation stop subsequent hooks. Handler results, including maps and resolved keys, are validated before use. A load result identifies the immutable snapshot for its bytes; its map relates those bytes to an earlier source when one exists. `inputMap` maps the incoming transform bytes to the earlier source; a handled result's map maps its bytes to those incoming bytes and is composed in call order. `pass` is the explicit no-op. Each hook receives environment, command, generation, cancellation and scoped dependency reporting; reported dependencies and watches are associated with that invocation, including a passing or failing invocation so edits can trigger recovery.

`watch` paths are workspace-root-relative, forward-slash paths validated under System's filesystem policy. A file watch includes an absent file and its creation, modification, removal or replacement. A directory watch includes an absent directory and its creation or removal and watches direct children, or all descendants when recursive; the host watches an existing ancestor as needed. Events invalidate the invocation and schedule recomputation, including after failure; coalescing is allowed but losing a relevant change is not. Watch registration is not permission to read a path and does not replace immutable `SourceId` dependencies for bytes actually consumed.

A plugin owns the `virtual:<plugin-name>/` namespace. Its resolve hook returns a `ModuleKey` with that identity in the request environment and preserves the request's query and attributes; its load hook returns bytes and an immutable `SourceId` for that key. The host rejects namespace ownership conflicts and invalid or cross-environment keys. Virtual IDs are never filesystem paths; virtual content, dependencies, watches, query and attributes participate in graph and cache identity.

The load source ID comes from System's host-mediated source registration for those exact bytes, not from a plugin-invented string. The registry and its hook-context access must be defined in the early integrated contract proof. Register intermediate transformed bytes as new revisions before downstream consumers use them; host translation to the [compiler relocation carrier](../compiler/SPEC.md) accounts for artifact occurrences across native compilation. Opaque JS/CSS/HTML handles do not cross the native boundary as object pointers.

`emitAsset` is a tool-time host operation: it copies the supplied bytes at the call boundary, validates name and media type, and stages the immutable capture under the current session/generation, environment and emitting plugin instance. Later mutation of the input buffer cannot change it. The returned reference is opaque and can be used only by its issuing instance in that generation and environment. `artifactReference` creates an opaque placeholder ID bound to that reference and owner, not a URL or text to concatenate. The plugin host owns these types and seals a complete `PluginEmissionSnapshot` after all emitting resolve, load, transform and HTML hooks have settled and before linking; emissions outside an active eligible invocation, after sealing, or from dev/output observation hooks fail. The snapshot pins owned byte copies until its idempotent close; the caller retains it through linking and validation. Empty snapshots are explicit. No live plugin, filesystem or mutable buffer read is permitted to reconstruct emissions.

Each reference is an explicit occurrence associated with one result's exact bytes or HTML, not a global string search. `placeReference` creates a new host-issued occurrence for an owned placeholder and placement. A JS placement is a half-open UTF-8 byte range covering an entire parsed string literal expression in the returned bytes. CSS and HTML placements use opaque host-issued `CssUrlHandle` and `HtmlUrlHandle` nodes for a parsed URL value in that exact result, including individual `srcset` candidates; host APIs create and validate these handles against the result, context and generation. The host checks boundaries, syntax, media type, overlapping placements and ownership. Only the issuer may create a placeholder; later plugins may carry an existing occurrence forward through host APIs, but cannot mint a reference to another owner's emission. Repeated occurrences are separate placements and may share one placeholder ID. Dynamic expressions, concatenations, runtime-generated strings, unbound handles and other ambiguous placements are errors, never guessed or replaced textually.

Load and handled transform/HTML results supply the complete occurrence list for their output; `pass` preserves the input list. Occurrence IDs are host-issued and invocation-scoped; each input occurrence is accounted for by a carried output or an explicit removal. `carryReference`, `duplicateReference` and `removeReference` provide provenance, including duplication by a later plugin without issuing a foreign placeholder. A handler that silently drops, duplicates without declaring, or cannot unambiguously relocate an existing occurrence fails. Placeholder IDs have no string representation to embed in output. The host renders each registered occurrence as a complete target-language literal or structured CSS/HTML URL value with context-appropriate escaping, never injecting raw URL text into source. It produces the rewrite map and composes it with the existing load/transform/link map chain; unavailable maps remain unavailable unless the complete mapping is established. Build and assets consume the sealed snapshot and occurrence metadata under their contracts; unknown, missing, foreign, stale or unresolved IDs and collisions fail before publication. Emissions are provisional and discarded on failure, cancellation or supersession. Arbitrary plugin filesystem, network or other side effects are outside these host operations and cannot be rolled back.

Cached hook results that emitted assets or referenced placeholders may be reused in a new generation only if the cache captures complete emission bytes, owner, environment and occurrence provenance, and the host reissues and validates all references and handles for that generation and its exact output revisions. Otherwise disable that reuse; never carry an old generation's opaque IDs into a new snapshot.

## Semantics and validation

Reject duplicate names, unsupported API majors, malformed filters and invalid returned maps. Resolution preserves the graph request's environment, import kind and attributes; a handled module or external becomes the corresponding graph resolution, and all-pass delegates to the next resolver. The host serializes lifecycle calls and calls to a given plugin instance in effective order; it awaits each result before continuing. Cancellation is cooperative: signal the handler, stop scheduling further hooks, discard late results and prevent Forge-controlled publication or cache commits. A timeout can stop waiting for an asynchronous result once the host can run, but cannot preempt synchronous JavaScript running in the host; host plugins are trusted and cannot be sandboxed, and arbitrary plugin effects are not rolled back. Stateful or undeclared dependencies disable affected cache reuse unless the plugin supplies a complete fingerprint and dependency set. Invoke `start` once for each selected plugin instance before its other hooks; an absent `start` counts as successful initialization. On start failure or cancellation, do not call later starts or hooks; dispose only successfully initialized instances once in reverse initialization order, including a start that succeeds after cancellation when it eventually settles. On hook failure or close, do the same after in-flight calls settle; never race disposal with a still-running call on that instance. A timed-out call may never settle, so cleanup and close cannot be guaranteed to finish; report the stuck plugin and do not reuse it. Collect attributed cleanup errors without skipping other disposers or replacing the primary error. Close is idempotent and repeated calls do not repeat disposal.

## Acceptance

Contract tests cover first-match and ordering, exact and glob filter inclusion and exclusion, missing-file and directory creation and removal, virtual modules with queries and environments, byte capture despite buffer mutation, repeated JS/CSS/HTML references and escaping, transform and rewrite map composition including unavailable maps, missing, stale and foreign IDs, ambiguous or dynamic positions, invalid names and collisions, no-op transforms, invalid results, errors, cooperative cancellation, no late emissions or outputs, partial initialization and cleanup, duplicate names, cache invalidation and no Forge-controlled publication after a failed hook. Tests must not assert preemption of synchronous hooks or rollback of external effects. The API remains draft until stable exported types are exercised by at least two independent consumers and these tests, including a separate application package without private imports. Vite plugin compatibility is explicitly deferred beyond the initial framework milestone; native hooks do not imply Vite API or peer compatibility.