# Forge production Flight reference proof

Run from this directory with Bun 1.5, Node 24, and Google Chrome installed:

```sh
bun install --frozen-lockfile
bun run test
bun run start
```

`start` prints the loopback URL and cleans up its temporary build on Ctrl+C.
Dependencies are local to the example. Bun builds and serves the fixture; neither
Vite, Rsbuild, nor the Parcel bundler runs.

The RSC-only Bun resolver replaces the `counter.tsx` import with two real Parcel
client references. The production React 19.3.1 encoder emits the Flight stream.
The Node SSR graph consumes that stream, loads the real counter module, and renders
HTML. Chrome consumes another response from the same encoder, hydrates that HTML,
and runs the counter's event handler. Both exports share a single native ESM load.
An actual encoded unknown reference rejects before the browser requests its URL.

## Start build integration

Inspected against the TanStack Start example's installed `@tanstack/react-start-rsc@0.1.70`
and `@tanstack/start-plugin-core@1.173.1`. The Vite and Rsbuild sources describe
the virtual-module contract; neither is needed for Forge's build or runtime.

1. In `buildTanStackStart`, make this an opt-in React-only path. Extend the
   `nativePlugin` virtual resolver to distinguish browser, normal Node SSR, and
   RSC/provider graphs. Resolve the specific browser RSC virtual before the
   server-only guard; keep `@tanstack/react-start/rsc` server-only, but allow the
   exact `@tanstack/react-start/rsc/serialization/client` adapter import. Do not
   externalize packages that need the virtuals or the selected React condition.
2. Discover `'use client'` boundaries and their exports before the final build.
   Add each boundary as an entry in `buildClient` and the normal SSR build, with
   splitting so the decoder and components share one React instance per graph.
   Use Bun's entrypoint metadata to associate canonical source paths with emitted
   browser URLs and SSR ESM files; retain each browser entry's JS/CSS dependency
   closure for preloads. Assign deterministic opaque module tokens and publish
   both manifests from the same build. In the RSC graph only, replace boundaries
   with `createClientReference(token, exportName, [token])` stubs, with no wire
   import map. Install the reference helper with public URLs in the browser and
   file URLs in Node SSR before decoding. The fixture uses one known entry name
   and checks that both graphs emitted it.
3. Emit the TanStack virtual contracts below. Replace Forge's empty
   `#tanstack-start-plugin-adapters` virtual with graph-specific implementations
   (upstream Vite uses `virtual:tanstack-start-plugin-adapters/{client,server}`).
   In each enabled graph, call the corresponding
   `@tanstack/react-start/rsc/serialization/{client,server}` factory and expose
   the flat results as `pluginSerializationAdapters` with `hasPluginAdapters`
   true. The server adapter must run in normal SSR to install `__RSC_SSR__`.
4. Put the server-function providers that render RSC in the RSC graph, with
   production React's `react-server` condition, isolated from normal SSR.
   Route those calls from the existing `getServerFnById` resolver to the RSC
   provider using an explicit bridge. Carry Start request context, cancellation,
   and stream/replay behavior across that bridge; a subprocess per request is
   only a proof harness, not a Start lifecycle proposal.

| Virtual module                        | Required Forge implementation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `virtual:tanstack-rsc-runtime`        | In the RSC graph, export Parcel Node `renderToReadableStream`, `createTemporaryReferenceSet`, `decodeReply`, `loadServerAction`, `decodeAction`, and `decodeFormState`. `loadServerAction` needs Parcel's own allowlisted `registerServerActions` manifest; this is separate from Start's `getServerFnById`. Also provide `createFromReadableStream` for the upstream slot/composite contract; it is **not** exported by Parcel's server entry, so validate a compatible RSC-side decoder before enabling that path. |
| `virtual:tanstack-rsc-browser-decode` | Export Parcel `client.browser` `createFromReadableStream` and `createFromFetch` with the browser manifest loader installed.                                                                                                                                                                                                                                                                                                                                                                                          |
| `virtual:tanstack-rsc-ssr-decode`     | Export Parcel `client.node` `createFromReadableStream` and implement `setOnClientReference(callback)`. The SSR loader should notify the callback with `{ id, deps: { js, css } }` for each referenced token in a decode, even when the import is already cached, so Start's request-local asset collector sees it. Do not tag Forge events as `rsbuild`.                                                                                                                                                             |
| `virtual:tanstack-rsc-hmr`            | Export `setupRscHmr` as a production no-op. Development invalidation is separate.                                                                                                                                                                                                                                                                                                                                                                                                                                    |

The isolated tests cover the Flight codec and reference-loading path. The
[TanStack Flight example](../tanstack-flight-proof/README.md) separately covers
the public `renderServerComponent` entry, Start serialization, and dev reloads.
Neither fixture proves RSC-valued Start server functions, composite slots, or
React server actions.