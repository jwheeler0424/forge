# CSS Engine Specification, Draft V1

## Objective and boundary

Own CSS discovery, transformation sequencing, dependencies, cascade-preserving delivery and diagnostics. Under D-016, Lightning CSS `1.0.0-alpha.72` is the planned semantic backend, gated on Phase 0 qualification; it is not an installed dependency or a claim of full parity. Forge retains its lossless tree, graph, cascade, interfaces and custom at-rules. Sass, PostCSS and Tailwind integrations retain their own versioned semantics; the default Sass adapter uses the application's Dart Sass peer (D-017).

## Interface

```ts
type ImportLayer =
  | { kind: "none" }
  | { kind: "anonymous" }
  | { kind: "named"; name: string };
type CssDependency = {
  reference: string;
  source: SourceId;
  span?: Span;
  resolved?: SourceId;
} & (
  | { kind: "import"; layer: ImportLayer; supports?: string; media?: string }
  | { kind: "url" }
  | { kind: "composes"; names: readonly string[] }
  | { kind: "preprocessor" }
);
interface CssRequest {
  key: ModuleKey;
  sourceId: SourceId;
  source: Uint8Array;
  syntax: "css" | "scss" | "sass" | "less";
  mode: "development" | "production";
  targets: readonly string[];
  inputMap: SourceMap;
}
interface CssProduct {
  css: Uint8Array;
  map: SourceMap;
  exports: Readonly<Record<string, string>>;
  dependencies: readonly CssDependency[];
}
interface CssService {
  process(request: CssRequest, context: OperationContext): Promise<Outcome<CssProduct>>;
}
```

`sourceId` identifies the immutable request bytes. Dependencies are ordered occurrences, not a deduplicated set: repeated references retain their source, resolution and import layer, supports and media conditions. An authored occurrence must have a span; a synthetic preprocessor dependency has provenance but may omit its span. Preprocessors report all discovered dependencies; the graph adds import, composition and URL edges without losing occurrence order or conditions. CSS Module identifiers must be identical across client, SSR and hydration for the same source and configuration. Maps use the shared `SourceMap` contract and compose across stages; unavailable is never treated as identity, and a requested map that cannot be produced is diagnosed rather than fabricated.

An unknown at-rule or declaration is preserved when no registered transform owns it; Forge-owned custom at-rules are handled before a semantic backend may normalize them. Lightning CSS's semantic AST is not lossless. Its recovery option can ignore invalid rules or declarations, so transformation must preserve affected authored syntax or emit a diagnostic and withhold the unsafe output, never silently drop it. Backend dependency analysis can remove imports and substitute URL placeholders: reconcile each occurrence, condition, resolved asset and placeholder with Forge's graph, or preserve the original syntax or fail with a diagnostic. Pass explicit environment targets and CSS Modules configuration to the backend and qualify their behavior before use.

## Ordering and validation

Keep authored import occurrences, media/supports/layer conditions and cascade order. Deduplication, splitting or consolidation requires a conservative proof that observable styles do not change; otherwise retain the unsplit output. Undefined custom properties cannot generally be proven statically because inheritance and runtime CSS exist: treat such diagnostics as advisory, not automatic build failures.

## Acceptance

Run WPT-derived parsing cases, Sass/Tailwind pinned differential fixtures, CSS Module composition and URL resolution, browser computed-style comparisons before and after splitting, SSR hydration, CSP nonce and source-map tests. Include repeated conditional imports with anonymous and named layers, placeholder reconciliation, unknown/custom rules, invalid declarations and recovery, map composition and unavailable maps, target lowering and module-name consistency. Failed edits retain the last good CSS generation; no test claims full CSS conformance from one backend benchmark.