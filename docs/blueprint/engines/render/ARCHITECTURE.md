# Render Engine: Architecture

## Contracts

```ts
interface ServerEntry { fetch(request: Request, ctx?: RequestContext): Response | Promise<Response> }

interface FrameworkAdapter {
  plan(ctx): AppPlan;                       // see adapter engine
}

interface UiRenderer {                      // provided by ui adapters
  renderToStream(tree, options: {
    nonce?: string; signal: AbortSignal; bootstrap: AssetRef[];
    onShellError(error): Response; waitFor: "shell" | "all";
  }): Promise<{ stream: ReadableStream; allReady: Promise<void> }>;
}

interface DocumentAssets { styles: AssetRef[]; preloads: AssetRef[]; scripts: AssetRef[] }
```

## Request flow
Match route → run the dialect's execution model → render with the matched asset set → decide status and headers → stream with backpressure → abort and clean up on disconnect.

## Server functions
Built on compiler passes `replace-call` and `register-references`.
- ID: keyed hash of project-relative module path and export name, stable across environments of one build.
- Client and SSR receive references; the server environment holds implementations and an explicit generated registry. No dynamic lookup from request data beyond that registry.
- The framework's serializer, middleware, and CSRF checks are used unchanged. Where a framework provides none, the adapter must require same-origin and non-simple content types.

## RSC
Three environments: `rsc` (`react-server` condition), `ssr`, `client`. The graph records `reference` edges at `use client` and `use server` boundaries; client and server reference manifests are derived from the link result. Server modules never enter `client`.

## Prerender
Invoke the built handler with an explicit URL list, optionally crawling same-origin links. Bounded pages, redirects, bytes, and time; no credentials; collisions fail; publication is atomic.

## Limits
Configurable request timeout, maximum buffered bytes, and render concurrency, with safe defaults.

## Dev
The same `ServerEntry` is loaded through the module runner; errors map to source and render the overlay.

## Privacy gate
Every production build scans browser outputs and maps for server-only module paths. A hit fails the build.
