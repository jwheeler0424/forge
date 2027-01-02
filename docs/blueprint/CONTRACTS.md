# Cross-Engine Contracts, Draft V1

Status: design specification, not an implemented or validated API. This document governs the engine specifications. Phase 0 experiments and conformance fixtures may require revisions before public stability. Existing illustrative interfaces are subordinate to these contracts when they conflict.

## Ownership and versions

System owns the common types and data conventions below. Each provider owns its service interfaces and provider-specific types, including graph, build and task types; their specifications must use these shared conventions without this document defining their internals. Consumers depend on provider interfaces, never provider storage or implementation. Public APIs become stable only after at least two independent consumers and contract tests exercise them.

A provider advertises capability name and major pairs; a consumer declares the exact majors it accepts and whether each capability is required. Negotiation succeeds for a requirement only when an advertised pair matches an accepted major. A missing or incompatible required capability fails before dependent work starts; an optional one is omitted only when explicitly declared optional. Duplicate or conflicting offers and ambiguous provider ownership are diagnosed. Minor-version compatibility and selection among multiple accepted majors remain for review.

## Common vocabulary

```ts
type EnvironmentId = string;
type SessionId = string & { readonly __sessionId: unique symbol };
type GenerationId = string & { readonly __generationId: unique symbol };
type SourceId = string;
type ModuleId = string;
type Digest = string;

interface CapabilityOffer {
  name: string;
  major: number;
}
interface CapabilityRequirement {
  name: string;
  acceptedMajors: readonly number[];
  required: boolean;
}
interface EnvironmentSpec {
  id: EnvironmentId;
  role: string;
  consumer: "browser" | "server";
  runtime: "browser" | "bun" | "custom";
  conditions: readonly string[];
  defines: Readonly<Record<string, string>>;
}
interface Generation {
  session: SessionId;
  id: GenerationId;
  sequence: number;
}
interface Span {
  source: SourceId;
  startByte: number;
  endByte: number;
}
interface Diagnostic {
  code: string;
  severity: "error" | "warning" | "info";
  message: string;
  primary?: Span;
  related: readonly { span: Span; message: string }[];
  notes: readonly string[];
  help?: string;
  origin: { engine: string; extension?: string };
}
type Outcome<T> =
  | { kind: "ok"; value: T; diagnostics: readonly Diagnostic[] }
  | { kind: "error"; diagnostics: readonly Diagnostic[] }
  | { kind: "cancelled" };
interface OperationContext {
  generation: Generation;
  signal: AbortSignal;
}
interface ModuleKey {
  environment: EnvironmentId;
  identity: ModuleId;
  query: string;
  attributes: Readonly<Record<string, string>>;
}
type SourceMap =
  | { kind: "map"; bytes: Uint8Array }
  | { kind: "identity" }
  | { kind: "unavailable" };
```

Identifiers are opaque to consumers: the owning provider defines creation, validation and scope. Environment IDs identify environments within an application plan; source IDs identify immutable source snapshots, and module IDs identify modules according to their owning resolver. A module key includes environment, identity, raw query and attributes. An environment's role is provider-defined; conditions preserve their declared order and defines are part of the compilation identity. A custom runtime requires a separately negotiated adapter; provider-specific settings remain with that provider. Spans are half-open UTF-8 byte ranges into the identified immutable snapshot; a caller converts to UTF-16 for editor protocols. `ModuleKey.query` retains ordering, duplicates, escaping and empty values; the adapter that owns a query may declare a canonical equivalence explicitly. File identity records logical and physical paths separately: symlink resolution and case handling are policy, not universal string lowercasing.

System issues an opaque session identity and an opaque generation identity unique within that session; neither a session ID nor a process ID is assumed globally unique. Generation identity is for equality only, not ordering. `sequence` is a non-negative safe integer, strictly increasing when generations are created within a session; it is not comparable across sessions or reused within one. Compare the session and generation identities to establish sameness within their issuing owner. When identities cross that scope or are persisted, associate them with their owner and immutable release as applicable; a bare session, generation, snapshot or process ID cannot identify a global object. Digests encode algorithm and schema version; they are not authorization tokens.

`SourceMap` describes the relation from output positions to the preceding input: `map` contains a validated encoded map, `identity` asserts unchanged positions, and `unavailable` makes no positional claim. An absent input map is represented by `unavailable`, not identity. Composition propagates `unavailable` unless the complete mapping can otherwise be established; a transformation may claim `identity` only when positions are unchanged. Consumers must not silently treat an unavailable map as identity.

## Operation and lifecycle rules

- System issues immutable source revisions through host-mediated registration; original, virtual and intermediate generated bytes have verified origin/map ancestry and scoped lifetime. Plugins cannot invent a source identity. Graph captures and compiler relocation must use the [cross-engine engineering contract](./ARCHITECTURE.md#13-cross-engine-engineering-contract).
- One application generation successfully publishes exactly one immutable manifest/snapshot set; intermediate discovery views do not extend it in place. Equal generation identities alone do not prove a common capture catalogue. Build/dev coordinators own discovery-round eligibility, exact expected-publication checks and pin transfer; newly published discovery uses a fresh generation and a qualified client transition.
- Services return `Outcome` for expected input and capability errors; a rejected promise represents a host defect or transport failure and is converted to an attributed error diagnostic at the boundary. An error result contains at least one error diagnostic; an ok result has no error diagnostics. Cancellation is a distinct outcome, not success; diagnostics emitted before cancellation may be reported separately and are not represented by the cancelled variant. Diagnostic spans refer to available immutable snapshots; missing locations are omitted rather than fabricated.
- Inputs and returned snapshots are immutable. Resource handles declare an owner and `close()`; close is idempotent and cleanup proceeds even when another resource fails. Forge-controlled publication and cache commits must reject results from cancelled or superseded generations, with the generation check coordinated with the commit so cancellation or supersession cannot race it. Cancellation cannot undo external effects already performed by arbitrary tasks, processes or plugin code. A commit already completed before cancellation is not rolled back; the publication boundary defines its linearization point.
- Within one application build, graph, route and build snapshots carry the same generation. A build may publish only when all required environment outputs, metadata, references and validation belong to its validated snapshot. A [composition revision](./engines/topology/SPEC.md) instead pins independently qualified unit releases, whose build generations may differ; it is not a build generation. Without composition, an in-flight request pins its published generation until its stream finishes or is aborted. With composition, dispatch and rendering hold leases for the selected revision and each selected unit release through completion or abort, including response body completion; selected release artifacts must match their own build snapshots. Release each lease exactly once on every exit, including failure before a response exists.
- A plugin can read undeclared inputs, so cache correctness requires a declared fingerprint and dependency set or conservative cache disabling; static environment analysis is advisory, never proof of complete runtime dependencies.
- Do not assume rename-over-directory is atomic across operating systems. Stage immutable generation directories on the same filesystem and atomically replace a small active-generation pointer where supported; if unavailable, fail publication without deleting the last good generation.

## Trust boundaries

Application configuration and plugins are executable, trusted user code, not sandboxed. Route discovery that executes application code is opt-in. Browser requests, remote cache responses, archives, source maps and plugin-returned data are untrusted at their respective boundaries. Validate sizes, types and allowed paths before use. File authorization must bind the actual operation to an authorized root and object, not just check a path with `realpath` before reopening it: use platform-supported root-relative, handle-based traversal and no-follow or equivalent controls, verify the opened object as needed, and retain the handle through use. Writes, renames and deletion must protect the parent and target against replacement races; reject operations when equivalent protections cannot be provided. Platform-specific symlink, junction and hard-link policies and the exact mechanisms require review and tests. Bind dev services to loopback by default and validate HTTP Host and WebSocket Origin.

## Test obligations

Every engine spec lists its own functional and failure cases. Before implementation, turn each accepted contract into runnable contract tests and measure performance against a recorded baseline. Language standards and the semantics of integrated frameworks govern correctness; pinned tool fixtures are comparison inputs and become equivalence oracles only for explicitly adopted contracts. Under [D-002](./DECISIONS.md#d-002-independent-product-reference-informed-capabilities--accepted), native Forge support does not imply replicas of Vite or Turborepo interfaces, defaults or artifacts. Any promised interoperability or compatibility is scoped by capability, environment, operating system, peer version and evidence. No draft interface or upstream observation alone proves support. Record implementation progress and qualifying evidence in [IMPLEMENTATION_PLAN.md](../../IMPLEMENTATION_PLAN.md).