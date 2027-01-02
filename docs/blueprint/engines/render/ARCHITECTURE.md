# Render Engine: Architecture

## Contracts

```ts
interface ServerEntry { fetch(request: Request, ctx?: RequestContext): Response | Promise<Response> }

interface FrameworkAdapter {
  plan(ctx): ApplicationPlan;               // see adapter engine
}

interface UiRenderer {                      // provided by ui adapters
  renderToStream(dispatch: FrameworkRenderInput, options: {
    nonce?: string; signal: AbortSignal; assets: RenderAssets;
    onShellError(error): Response; waitFor: "shell" | "all";
  }): Promise<{ stream: ReadableStream; allReady: Promise<void> }>;
}

type RenderAssets =
  | { kind: "application"; styles: AssetRef[]; preloads: AssetRef[]; scripts: AssetRef[] }
  | { kind: "composition"; groups: readonly CompositionAssetGroup[] };
```

`CompositionAssetGroup` is defined in the [render spec](./SPEC.md). Preserve its release and environment bindings when selecting styles, preloads and scripts; do not flatten independently scoped IDs into one list.

## Request flow
Without composition, pin the application's published generation. With composition, pin one revision and each selected unit release, including per-environment build products and the revision's dispatch and browser composition route artifacts. Verify each group's owner, release, generation, snapshot, manifest, producer and schema against its own build rather than equating independent generations. For supported mixed independent SSR and hydration, carry each host and remote's pinned server and client products through the stream and browser; do not replace them with active-revision assets. Hand the original request and pinned routing/render artifacts to the qualified framework adapter → let the framework match and dispatch middleware, redirects, errors, loaders and actions → pass its actual dispatch result and request/middleware contexts to the selected renderer as the versioned opaque protocol object, render directly through the qualified framework, or return a non-render response → stream with backpressure → release all leases on completion or abort. Arbitrary functions are not serialized for the handoff. Static [routing](../routing/SPEC.md) candidates are advisory and never fabricated into matched routes. The [render spec](./SPEC.md) governs lease and response handling.

Later backend and server-function requests from a prior browser are subject to [topology](../topology/SPEC.md) dispatch, retention and compatibility policy after activation or rollback. Route to a retained compatible endpoint only where qualified policy permits; otherwise return an explicit failure or reload outcome. Client revision metadata is not authority, and no universal cross-version compatibility is implied.

## Server functions
Built on compiler passes `replace-call` and `register-references`.
- ID: keyed hash of project-relative module path and export name, stable across environments of one build.
- Client and SSR receive references; the server environment holds implementations and an explicit generated registry. No dynamic lookup from request data beyond that registry.
- The framework's serializer, middleware, and CSRF checks are used unchanged. Where a framework provides none, the adapter must require same-origin and non-simple content types.

## RSC
Three environments: `rsc` (`react-server` condition), `ssr`, `client`. The graph records `reference` edges at `use client` and `use server` boundaries; client and server reference manifests are derived from the link result. Their versioned producer, owner/release-qualified generation and snapshot, environment, source/export and exact target chunk/export mappings are checked against that build's products under the [build spec](../build/SPEC.md) before publication. Missing, stale, cross-release or swapped references fail. Framework, adapter, renderer and producer version tuples remain compatibility gates. Server modules never enter `client`.

## Prerender
Invoke the built handler with an explicit URL list, optionally crawling same-origin links. Bounded pages, redirects, bytes, and time; no credentials; collisions fail; publication is atomic.

## Limits
Configurable request timeout, maximum buffered bytes, and render concurrency, with safe defaults.

## Dev
The same `ServerEntry` is loaded through the module runner; errors map to source and render the overlay.

## Privacy gate
Enforce graph boundaries and inspect browser outputs and maps for server-only modules; a detected leak fails the build. Filename scans alone do not prove confidentiality.
