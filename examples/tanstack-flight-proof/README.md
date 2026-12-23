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
`createCompositeComponent(...)` from `@tanstack/react-start/rsc`. An automatically
discovered Start `createServerFn` can return that handle beside a renderable
result and ordinary data. An SSR loader and hydrated Chrome exercise the action
in production and Forge dev, with browser calls over `/_serverFn/`. The tests
also cover explicit registration in production. The route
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
handlers, supported captures, and scalar call arguments, and returns a Flight
response (`text/x-component`).
This is separate from `createServerFn` and Start's `getServerFnById` dispatcher.

Reachable app-local `.ts` and `.tsx` modules with a file-level `"use server"`
directive can also define actions. Supported exports include async function
declarations, `const` bindings initialized with async functions or arrows,
default async functions or arrows, and local aliases of supported bindings.
Type-only exports and private helpers are allowed. Import an action directly in
SSR or browser code to get a generated reference, not its implementation, or
pass the reference through Flight. Static forwarding preserves the defining
action's ID, derived from its app-relative file and defining binding (or
`default` for a default expression). A file-level action module can explicitly
forward named exports, including `default`, from a relative `.ts` or `.tsx`
action module. Static app-local re-export chains can expose those references to
consumers. Export stars, invalid or cyclic forwarding, async generators, and
package action discovery are not supported. The [direct import proof](./start.test.ts)
checks that the implementation and its private dependency stay in the provider.

A supported named async function declaration inside a Flight provider function
can start with `"use server"` and be passed to a client boundary as a prop. The
compiler hoists it into the provider. It can use module-scope imports and bind
supported enclosing parameters or preceding local `const` bindings at the
declaration. Captures can be `null`, booleans, strings, numbers (including
`NaN` and infinities), bigints whose decimal representation is at most 300
characters, or nested plain objects and dense arrays of these values. Shared
references are supported, but cycles, `undefined`, class instances, accessors,
symbol properties, and object keys containing `:` or named `__proto__`,
`constructor`, or `prototype` are not. Objects and arrays must have enumerable
data properties only, except for array `length`; arrays cannot have extra
properties. Nesting is limited to depth 64 (capture root at depth 0). The
compiler allows at most 32 captures. Binding checks their shape and limits
their Parcel text encoding to 16 KiB. Each call additionally allows up to 32
ordinary scalar arguments (`null`, booleans, strings, or finite numbers).
For captured actions, the request body is limited to 32,767 bytes, and the
capture and ordinary-argument portions are each limited to 16 KiB when
re-serialized as JSON arrays. Actions without captures have a 16 KiB body
limit. These limits count UTF-8 bytes, including encoding overhead.

Before Parcel decoding, the endpoint parses UTF-8 JSON and validates the model,
including supported capture values and reference markers, argument types,
counts, and sizes. It rejects invalid data; this is not application-level
validation. Action and native-form request body reads time out after 10 seconds
or on request abort (HTTP 408); oversized bodies return HTTP 413. The read
timeout does not limit action execution.

Captured values are transmitted to the client and can be altered when returned;
do not include secrets or rely on captures for authorization. Validate all
inputs against application rules and authorize each action on the server.
Mutable bindings, arbitrary captured values, and captures in action parameter
defaults are unsupported. Inline declarations are not direct-import targets. See the
[Chrome action tests](./start.test.ts) and [lowering tests](./modules.test.ts).

## Native forms

Opt in with `tanstackStart.flight.nativeForms`, a map from exact document
paths to app-local `use server` targets, for example
`{ "/native-form": "src/native-form-action.ts#increment" }`. The target can
resolve through supported static forwarding to a defining action. In the component, call
`useActionState(nativeFormAction(path), initialState, path)` with the declared
path as the permalink. Attach the route's `POST` with
`nativeFormRouteOptions({ POST })`; the handler must explicitly return
`delegateNativeForm(request, next)` to select the native form behavior. It can
still return its own responses for other POSTs. Forge does not intercept POSTs
globally or change Start's loader and handler ordering.

The delegated request must be same-origin, with React's text-only multipart
form metadata (up to 64 KiB and 128 fields). The previous state and return value
are JSON scalars; validate and authorize the submitted fields in the action.
Forge admits only the declared action, dispatches it before the loader, and
supplies React's `formState` to SSR and hydration without repeating the mutation.
The [native form test](./start.test.ts) submits with JavaScript disabled, verifies
the POST response HTML, then checks hydration and a subsequent enhanced submit.
The generic RSC runtime still does not expose action or form-state decoding to
app code.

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

Verified CSS-only dev updates can replace one or more emitted stylesheets
without losing client state. Forge parses the candidate sheets with Bun before
publication, and the browser applies them as one batch after all replacements
load. Parser errors retain the last good generation; links that cannot be safely
replaced fall back to a document reload. See the [CSS transaction tests](../../tests/start-flight-css-hmr.test.ts)
and [Chrome CSS tests](../../tests/start-flight-css-hmr.chrome.test.ts). Ordinary
React Start has separate [SSR/browser CSS Modules coverage](../tanstack-start/native-css-modules.test.ts)
and [loaded-leaf React Refresh coverage](../tanstack-start-react-refresh/refresh.test.ts).
In dev, a route can opt in to provider revisions with `registerFlightRevision`.
Forge verifies a single static text change in a heading, paragraph, or span under
the same Flight generation. The manifest, dependencies, action registries, and
other emitted artifacts must match. Chrome checks that the heading updates on
the original DOM node, with no navigation and no reset of the client counter or
action state. Action code edits, unproven provider edits, and pages without a
matching mounted route still reload. Eligible Flight client leaves have separate
[React Refresh coverage](../flight-browser-reference-proof/forge-refresh.test.ts).

Start file-route handlers and `createServerFn` middleware use a separate compiler
path. See the [handler and middleware bounds](../../docs/CONFIGURATION.md#tanstack-start-server-handlers-and-middleware)
for the proven dynamic handler and static middleware shapes. Those proofs do
not establish support for opaque mixed client/server graphs.