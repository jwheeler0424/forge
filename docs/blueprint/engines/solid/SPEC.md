# Solid Engine Specification, Draft V1

## Objective and boundary

Support Solid's JSX and rendering through an explicit adapter. Until a Forge-native transform proves parity, the application supplies version-matched Solid compiler peers; adding a runtime dependency requires approval.

## Interface

System owns `ModuleKey`, `SourceId`, `SourceMap`, `OperationContext` and `Outcome` ([shared contracts](../../CONTRACTS.md)); the Solid adapter owns its options and compile product.

```ts
interface SolidAdapterOptions {
  include: readonly string[];
  generate: "dom" | "ssr";
  hydratable: boolean;
  refresh: boolean;
}
interface SolidCompileProduct {
  code: Uint8Array;
  map: SourceMap;
  dependencies: readonly SourceId[];
}
interface SolidAdapter {
  compile(module: ModuleKey, options: SolidAdapterOptions, context: OperationContext): Promise<Outcome<SolidCompileProduct>>;
}
```

Resolve Solid runtime, JSX compiler and requested refresh or renderer peers relative to the consuming workspace; validate their version tuple and effective runtime identity. Record pinned peers and qualify DOM, SSR, hydration, streaming and refresh independently. Missing, incompatible or untested required capabilities produce diagnostics; never silently use a generic JSX transform or switch rendering modes.

Environment determines DOM versus SSR compilation; source ownership must be unambiguous when multiple JSX frameworks coexist, including query and attribute variants in `ModuleKey`. The adapter returns a source map to the compiler pipeline and declares all peers. Refresh is version-scoped and cannot promise state preservation where upstream does not; unsupported edits explicitly remount or reload. SSR and Suspense behavior is bounded by the selected renderer and framework integration, not inferred from a successful transform.

## Acceptance

Compare generated behavior with each pinned official compiler/runtime tuple in browser and SSR fixtures, including reactive updates, hydration, Suspense streaming, imports, map locations and HMR. Test missing and incompatible peers, ambiguous JSX ownership and unsupported capabilities. Router and Start variants have independent qualification. A native replacement requires the same behavioral corpus, not matching generated text alone.