# React Engine Specification, Draft V1

## Objective and boundary

Supply a Forge-native React UI adapter for JSX, refresh, SSR and separately qualified RSC. React and compatible renderer packages are consuming-app peers; no React internals are assumed stable across versions.

## Interface

This plan uses system-owned `EnvironmentSpec`, `Outcome` and `OperationContext` under [shared contracts](../../CONTRACTS.md), plugin-owned `PluginDescriptor` and render-owned `RenderAdapter`. Planning and required capability selection return `Outcome`; an unsupported required feature is an error, not an empty plan or silent compiler substitution.

```ts
interface ReactAdapterOptions {
  include: readonly string[];
  jsx: "automatic" | "classic";
  refresh: boolean;
  compiler: "off" | "on";
  rsc: "off" | "on";
}
interface ReactPlan {
  environments: readonly EnvironmentSpec[];
  plugins: readonly PluginDescriptor[];
  renderer?: RenderAdapter;
}
interface ReactAdapter {
  plan(options: ReactAdapterOptions, context: OperationContext): Promise<Outcome<ReactPlan>>;
}
```

Resolve React, renderer, refresh runtime, compiler and framework peers relative to the consuming workspace. Validate required versions, compatible tuples and a single effective React identity per rendering graph before enabling the relevant capability; report missing, incompatible or duplicate peers with resolution locations. A supported JSX transform does not imply refresh, SSR, streaming, React Compiler or RSC support. Record the pinned peer tuple, environments and tested capabilities in the adapter's qualification; untested combinations remain unsupported.

Apply the React Compiler only where its actual versioned Oxc integration is available and authorized; do not assume an approved `oxc` crate includes all optional React compiler components. An explicitly requested but unavailable compiler fails planning rather than being disabled. Generate environment-appropriate JSX runtime imports. Refresh preserves state only for boundaries accepted by the versioned runtime; incompatible updates remount or reload explicitly. SSR uses the app's React renderer; RSC and server functions require a separately tested compatible React/Flight/framework tuple and reference manifests rather than an unconditional package choice. Enforce client/server graph boundaries, and reject unsupported directives or references rather than treating server code as browser code.

## Acceptance

Test JSX options, missing, incompatible and duplicate peers, compiler availability, refresh with hooks and mixed exports, source maps, hydration, streaming, error boundaries, strict CSP, RSC references and actions against each pinned tuple. Include unsupported capability and cross-environment failure fixtures. Browser state retention and private-code exclusion must be tested, not inferred from compilation; qualifying React alone does not qualify a router or framework.