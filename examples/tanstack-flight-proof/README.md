# Forge TanStack Flight proof

Run here with Bun 1.5, Node 24, and Google Chrome:

```sh
bun install --frozen-lockfile --ignore-scripts
bun run test
```

This example pins React, React DOM, and the official Parcel Flight codec to
19.3.1, and TanStack React Start to 1.170.1 (`react-start-rsc` 0.1.70).
Bun owns all three Start builds and serves the emitted browser ESM. No Vite,
Rsbuild, or Parcel bundler runs. The provider encodes under `react-server`;
normal Start SSR decodes the bytes and renders HTML through the installed
TanStack server adapter. The browser hydrates from Start's `$RSC` payload and
uses the same client adapter to decode Flight on client-side navigation.

## Public renderable entry

Point `tanstackStart.flight.entry` at an app-relative provider module:

```tsx
import { renderServerComponent } from "@tanstack/react-start/rsc";

export const renderFlight = () => renderServerComponent(<FlightPage />);
```

Export either `renderFlight` or a default server component. The default-export
form keeps the existing raw Flight provider. Both are public, prop-free route
data and run only in the isolated RSC graph. The route still loads them using
`forge-start:flight`.

Forge binds the public import to the same pinned `dist/esm/renderServerComponent.js`
that the package's `dist/esm/index.rsc.js` re-exports, without pulling the
consumer decoders into the RSC graph. During SSR the official
implementation sees the real Start router context and uses its own replay
stream and SSR proxy. For the existing navigation endpoint, Forge reads the
stream from the official value and sends it to the TanStack browser adapter.

## Public composite proof

A named `renderFlight` provider can also export `renderComposite`, returning
`createCompositeComponent(...)` from `@tanstack/react-start/rsc`. An explicitly
registered Start `createServerFn` can return that handle beside a renderable
result and ordinary data. The same action is exercised by an SSR loader and
by hydrated Chrome over `/_serverFn/`, in production and Forge dev. The route
uses the public `<CompositeComponent src={handle} />` with a named function
prop; the raw Flight endpoint still serves only `renderFlight`.

Forge treats the pinned package's `dist/esm/ClientSlot.js` as a client boundary
only for the composite provider. SSR and Chrome resolve its real `ClientSlot`
export through the same manifest as the application counter, and TanStack's
own slot context invokes the route's function with the Flight argument.

## Hydrated React Server Functions

In the Flight provider, `registerFlightServerFunction` from
`forge-start:flight-functions` registers a uniquely named async handler at
module scope. The
provider can pass the resulting React server reference to a client boundary.
After hydration, Chrome calls it through a same-origin `POST` to
`/_forge/start-flight-action`; the scoped endpoint accepts only registered
handlers and scalar arguments and returns a Flight response (`text/x-component`).
This is separate from `createServerFn` and Start's `getServerFnById` dispatcher.

The provider also automatically registers direct `export async function name(...)`
declarations in reachable app-local `.ts` and `.tsx` modules whose first
statement is `"use server"`. Type-only exports and private helpers are allowed.
Targets use the app-relative source path and export name, so edits to a function
body do not change its ID. Pass the reference as a prop through Flight; importing
the implementation directly from Start SSR or browser code is not supported.
Default exports, exported variables (including async arrows), export lists and
aliases, value re-exports, async generators, inline directives, and package
action discovery are outside this slice.

## Native forms

Opt in with `tanstackStart.flight.nativeForms`, a map from exact document
paths to app-local `use server` targets, for example
`{ "/native-form": "src/native-form-action.ts#increment" }`. The target must
be a direct named async export. In the component, call
`useActionState(nativeFormAction(path), initialState, path)` with the declared
path as the permalink. Attach the route's `POST` with
`nativeFormRouteOptions({ POST })`; the handler must explicitly return
`delegateNativeForm(request, next)` to select the native form behavior. It can
still return its own responses for other POSTs. Forge does not intercept POSTs
globally or change Start's loader and handler ordering.

The delegated request must be same-origin, with React's text-only multipart
form metadata (up to 64 KiB and 128 fields). The previous state and return value
are JSON scalars; validate and authorize the submitted fields in the action.
Forge admits only the declared action, supplies the form state to SSR and
hydration, and does not repeat the mutation when JavaScript starts. The generic
RSC runtime still does not expose action or form-state decoding to app code.

## Generated modules

`createTanStackFlightModules` takes an explicit list of canonical client
source paths, export names, stable IDs, and emitted artifact names. Its Bun
plugin replaces those imports only in the RSC graph with official Parcel
references shaped as `[token, exportName, [token]]`. Both consumer graphs
resolve tokens through a local manifest, not URLs supplied by Flight. The
browser imports Bun artifacts by public URL; SSR imports the sibling ESM
entries by file URL. One decoder/manifest owns each JavaScript realm.

| Virtual                                                                                        | Graph                  | Contract                                                                                                                                                                                                  |
| ---------------------------------------------------------------------------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `virtual:tanstack-rsc-runtime`                                                                 | RSC                    | Parcel `renderToReadableStream`, `createTemporaryReferenceSet`, `decodeReply`; RSC-side stream decoding and the generic `loadServerAction`, `decodeAction`, and `decodeFormState` hooks throw explicitly. |
| `virtual:tanstack-rsc-browser-decode`                                                          | Browser                | Parcel `createFromReadableStream` and `createFromFetch` through the browser manifest.                                                                                                                     |
| `virtual:tanstack-rsc-ssr-decode`                                                              | SSR                    | Parcel `createFromReadableStream` and TanStack `setOnClientReference`. Emits `{ id, deps: { js, css } }` once per token per decode, including warm imports, without claiming to be Rsbuild.               |
| `virtual:tanstack-rsc-hmr`                                                                     | Browser                | Production `setupRscHmr` no-op.                                                                                                                                                                           |
| `#tanstack-start-plugin-adapters` and `virtual:tanstack-start-plugin-adapters/{client,server}` | Corresponding consumer | Real TanStack adapter factory output as `pluginSerializationAdapters`, with `hasPluginAdapters = true`. Server initialization installs `__RSC_SSR__`.                                                     |

The generator rejects duplicate boundaries, IDs, artifacts, and export
names, out-of-root source paths, unsafe asset paths, and known virtuals in
the wrong graph. The consumers reject unknown tokens, nonempty wire import
maps, and a conflicting Parcel loader. The Chrome test uses genuinely encoded
negative payloads and checks that the unknown URL is never requested.

## Verification and limits

[The Start integration tests](./start.test.ts) check real SSR and Chrome
hydration, client navigation without a document reload, request-scoped assets,
shell streaming, cancellation, and
dev rebuilds that retain the last good generation on failure. They also check
ordinary RPC, coexisting renderable and composite RPC results with a named slot
and a stateful client child, and the separate hydrated React Server Function call.
Successful dev rebuilds trigger a full document reload; neither RSC-specific hot
updates nor state-preserving HMR are supported.