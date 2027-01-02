# Adapter Engine: Architecture

## Contract and contributions

The authoritative draft descriptor, application plan, merge rules and provider interfaces are in [SPEC](./SPEC.md). Adapters contribute environments, entries, route sources, boundaries, runtime entries, native plugins, a renderer and deploy or cache providers as appropriate. Dev and build engines execute the merged plan; adapters do not own the dev server or scheduler.

Adapter and environment IDs have unique owners. Multiple named routers may coexist, but each source names its router and environment and overlapping dispatch requires an explicit framework integration. An application plan explicitly chooses either direct framework rendering or delegation to one selected renderer with a versioned framework-owned handoff protocol. In the delegated path the actual dispatch result carries request and middleware contexts to the renderer as an opaque object, not serialized arbitrary functions. Duplicate or ambiguous ownership, conflicting boundaries, incompatible protocols and capabilities fail before execution; declaration order is never a conflict resolution policy. Plugin contributions retain adapter and declaration order within the plugin engine's hook ordering.

An application plan is scoped to one application build. A [topology revision](../topology/SPEC.md) may select independently built unit releases with different generations; dispatch and rendering retain leases for the revision and selected releases, or use the standalone application's generation lease when no composition is present. A session-local identity is qualified by its owner and release when referenced outside its issuing scope.

Deploy providers receive a validated published generation and perform target-specific external deployment; cache providers expose opaque byte get/put operations consumed and validated by tasks. Their provider-specific protocols, options and operational semantics require separate contracts and qualification; neither interface promises a particular vendor's compatibility or rollback of external effects.

## Detection and selection
1. Inspect admitted manifests and files without executing project code.
2. If configuration lists adapters, use exactly those; report detected-but-unused as info.
3. Otherwise select unambiguous detections and print them; ambiguity is an error with the config snippet to add.
4. Resolve peers from the app's directory; missing or out-of-range peers produce `FORGE_ADP_PEER` with the install command.

## Conformance kits
Public draft types become stable only after contract tests and at least two independent consumers exercise them. First-party and third-party implementations must pass the relevant conformance fixtures; support is qualified separately by capability, environment and pinned peer versions. Detection alone does not establish support. Vite plugin compatibility is explicitly deferred beyond the initial framework milestone.

## Versioning
The adapter interface major and each named capability major are negotiated independently. Required missing or incompatible capabilities fail, explicitly optional ones may be omitted, and conflicting or ambiguous offers fail unless a provider contract defines named multi-instance selection. Minor-version selection is not yet specified.
