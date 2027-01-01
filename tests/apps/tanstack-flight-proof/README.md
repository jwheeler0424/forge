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
characters, valid Dates, Maps, Sets, runtime-supported standard typed arrays
(including `Float16Array` where available), or nested plain objects and
dense arrays of these values. Shared references are supported, but cycles,
`undefined`, other class instances, accessors, symbol properties, and object
keys containing `:` or named `__proto__`, `constructor`, or `prototype` are not.
Ordinary `$forge` keys are supported. Objects and arrays must have enumerable
data properties only, except for array `length`; arrays cannot have extra
properties. Rich values cannot have custom properties; typed arrays must cover
their entire non-shared buffer and cannot share that buffer with another captured
view. Every path, including paths through shared references, is limited to
depth 64 (capture root at depth 0). The
compiler allows at most 32 captures. Binding checks their shape and limits
their Parcel text encoding to 16 KiB. Each call additionally allows up to 32
ordinary scalar arguments (`null`, booleans, strings, or finite numbers, including `-0`).
For captured actions, `text/plain` requests have a 32,767-byte body limit.
Multipart requests have a 65,536-byte total body limit, including multipart
overhead and fields. Capture and ordinary-argument portions have separate
16,384-byte limits; for ordinary Flight models, each portion is measured as a
re-serialized JSON array. A request can satisfy both portion limits and still
exceed its total body limit. Actions without captures have a 16 KiB
`text/plain` body limit. These limits count bytes, including encoding overhead.

Before Parcel decoding, the endpoint parses UTF-8 JSON and validates the model,
including supported capture values and reference markers, argument types,
counts, and sizes. It rejects invalid data; this is not application-level
validation. Action and native-form request body reads time out after 10 seconds
or on request abort (HTTP 408); oversized bodies return HTTP 413. The read
timeout does not limit action execution.

**Captured values are transmitted to the browser and are untrusted when returned.**
Do not include secrets or rely on captures for authorization. Validate all
inputs against application rules and authorize each action on the server.
Mutable bindings, arbitrary captured values, and captures in action parameter
defaults are unsupported. Inline declarations are not direct-import targets. See the
[Chrome action tests](./start.test.ts) and [lowering tests](./modules.test.ts).

## Native forms

With Flight and the default Start entries, React forms can use registered
actions without `nativeForms` or route configuration. The
[automatic form test](./automatic-native-form.test.ts) covers direct form
actions and `useActionState(action, initialState, permalink)`, with JavaScript
disabled and after hydration, using file-level and provider-registered actions.
Stateful forms support bounded rich state as described below; captured action
targets are not supported.

To opt a registered action into strict bounded result projection and
next-submission validation for hydrated stateful calls, register its stateful
reference in the provider before rendering or binding:

```tsx
import type {} from "@designersimage/forge/flight-functions";
import { statefulFlightAction } from "forge-start:flight-functions";
import { increment } from "./native-form-action"; // A file-level "use server" export

const statefulIncrement = statefulFlightAction(increment);
const boundIncrement = statefulIncrement.bind(null, "counter");
```

The type-only package import exposes the virtual module declaration to
TypeScript; import the runtime function from `forge-start:flight-functions`.
For provider-registered actions, wrap the result of
`registerFlightServerFunction` instead. Wrap at module scope before the action
registry is sealed, then bind the returned reference. Already-bound references
and captured actions are unsupported; even a capture-free inline action first
encountered after sealing cannot register an alias. The alias has a distinct
action ID ending in `:forge-state`. Keep that ID and the fixed-argument count
stable across rendering and hydration; `nativeForms` still maps the original
export. The alias and its registry entry are not authentication or authorization.

Ordinary forms may use `action.bind(null, ...args)`. The action receives zero
to 32 bound arguments followed by the submitted `FormData`. Automatic and
explicitly delegated forms are tested without JavaScript and after hydration
with primitive arguments and validated rich values including Date and Map.
These are bounded supported values, not arbitrary objects or server references.
An ordinary bound submission has no `$ACTION_KEY`, does not restore form state,
and does not replay the mutation during rendering or hydration.

On unmapped paths, a route `POST` or `ANY` handler runs first. Its terminal
response wins; after `next()`, Forge inspects a multipart POST before the
loader only when there is no response and the original request remains unread
and unlocked. A replacement request or consumed or locked body is not
automatically dispatched. Forwarded context is preserved. Ordinary
multipart requests pass through, including when inspection reaches its 64 KiB
or 10-second limit before recognizing an action. Recognized forms require a
same-origin request, text and file fields, at most 64 KiB (65,536 bytes) total, at most 128
fields, and field names at most 256 characters. Oversized recognized forms
return 413; stalled or aborted recognized reads return 408. The read timeout
does not limit action execution.

Names beginning with `$ACTION_` are reserved for React metadata and are not
passed to recognized actions; do not use them for application fields. Ordinary uploads
that are not recognized as action forms pass through unchanged. The sealed
action registry is app-wide, not a per-route allowlist: an action ID is not
authentication or authorization. React keys, bound arguments, previous state, and submitted
fields are also untrusted. Authenticate and authorize each action and validate
its inputs and prior state on the server; returned state is embedded in HTML
for hydration and must not contain secrets.

Uploaded files are ordinary form fields, distinct from binary form state.
Actions receive the parsed multipart files, not necessarily the original
client-side `File` metadata: for example, the original `lastModified` is not
preserved by multipart normalization.

The [codec tests](./modules.test.ts) use actual React-generated state keys with
and without permalinks, including queries and fragments, and check malformed
keys. The [automatic form test](./automatic-native-form.test.ts) covers
query-bearing permalinks, numeric `-0`, and a state containing a Date, Map,
Set, bigint, and `NaN` through SSR and hydration. Its separate hydrated binary
case checks a File and shared reference, Blob, and typed array across two
submissions. A key is opaque and does not authorize a route.

The form-state codec supports `undefined`, scalars including bigint and
non-finite numbers, nested plain objects and dense arrays, valid Dates, Maps,
Sets, standard typed arrays, and bounded Blobs and Files, including shared
references. It rejects cycles, functions, symbols, accessors, custom class
instances, sparse arrays, custom rich-value properties, partial or shared
typed-array buffers, and object keys containing `:` or named `__proto__`,
`constructor`, or `prototype`. Object and array properties must be enumerable
data properties, except array `length`. The graph limit is depth 64 and 16,384
visited values, with at most 131,072 encoded bytes and 300 characters per
bigint decimal representation. Typed arrays and individual Blobs or Files are
limited to 16,384 bytes; Blobs and Files total at most 65,536 bytes, with MIME
type and file name at most 256 characters. Serialization overhead and the
separate multipart request limit also apply.

Incoming projected binary metadata requires a canonical lowercase printable ASCII
Blob MIME type (including for Files; an empty type is allowed) and a well-formed
Unicode File name. Malformed input, including names with unpaired surrogates,
is rejected before action invocation. For compatibility, the v1 codec decoder
still accepts legacy string names with unpaired surrogates; File constructors may
normalize them differently across runtimes. No new v1 name representation is used.

In production SSR on Bun, Flight-decoded references use a hybrid form encoder
when no custom `encodeFormAction` is supplied. One to 32 inspectable, supported
bound values can use the graph encoder, for either `useActionState` or an
ordinary bound action. For `useActionState(action.bind(null, ...fixed), initialState)`,
previous state counts toward that limit, leaving at most 31 fixed arguments.
The action receives fixed arguments, previous state, then submitted `FormData`;
React's form-state tuple records the fixed-argument count. Use a stable server
reference with the same action ID and fixed-argument count across rendering and
hydration. The encoded graph is limited to 32,768 bytes in addition to the
codec and multipart limits above. Native state validation also applies graph
limits to React's form-state tuple, including its metadata.
The [automatic form test](./automatic-native-form.test.ts) exercises File and
typed-array state, shared references, and a transition to binary state without
JavaScript, then hydration and an enhanced submission, for automatic and mapped
forms; it also covers that transition for an action with one fixed argument.
The [codec tests](./native-form-codec.test.ts) cover multiple fixed arguments and
restored arity, and ordinary multi-bound binary graphs through registered and
mapped dispatch.

Unbound actions use direct action metadata; graphs that cannot be inspected or
encoded fall back to React-compatible encoding.
Fallback does not guarantee a usable progressive form: React's tested binary
initial-state fallback requires JavaScript, and native validation still rejects
binary values in React's native metadata. Bounded nested `undefined` is supported
in native metadata; the codec tests cover a large state round trip through
registered and mapped dispatch. Root `undefined` previous state is tested
without JavaScript, through hydration, and in an enhanced submission.
Direct-import references and other paths may use
different encoders. Flight can turn a server-supplied `File` into a `Blob`,
losing its name and `lastModified` before form encoding. The separately
installed encoder in the [graph encoder proof](./native-form-codec.test.ts)
and the automatic cases do not establish general parity.

For hydrated Flight calls with two arguments ending in `FormData`, Forge marks
the request for bounded form-state projection, even when previous state is
scalar. Unmapped calls use the Flight action endpoint; a matching explicitly
mapped form uses its mapped path. Unmarked multipart calls use ordinary Flight,
including unmarked calls with scalar arguments. The marker selects a transport
path, not authorization or proof that a call came from a form, and does not
itself opt an action into strict stateful handling. Ordinary calls of this shape
and `useActionState` calls are indistinguishable. For an ordinary action, if
bounded result inspection cannot complete or projection is unsupported, Forge
falls back to ordinary Flight. A directly detected invalid File name fails with HTTP 500, but
opaque or over-budget fallback results cannot guarantee File-name validation.
Fallback can lose File metadata, including the name and `lastModified`, invoke
accessors, or fail serialization after mutation. The [form codec tests](./native-form-codec.test.ts)
exercise rich values and Bun/Chrome codec interoperability; the browser fixture
covers the narrower state listed above, not every codec type end to end.

Hydrated calls, including pre-bound `useActionState`, can project multiple
bounded arguments before the final `FormData`. The
[codec tests](./native-form-codec.test.ts) exercise projected File and Blob
arguments and shared identity through both the Flight endpoint and mapped
dispatch. Without the stateful alias, the response uses ordinary Parcel Flight
rather than bounded result projection, and can lose File metadata or shared
identity, or fail serialization after mutation. Even after a successful
submission, that loss can cause the next submission to fail. With the alias,
both single-state and multi-argument projected calls require bounded result
inspection and encoding; unsupported or oversized results fail rather than
falling back. Forge conservatively checks the next native and enhanced
submission, including fixed arguments and multipart overhead reserves of at
least 1,024 bytes where applicable. The
codec tests cover repeated binary results and oversized failures through mapped
and unmapped dispatch; the [automatic form test](./automatic-native-form.test.ts)
covers mapped and unmapped pre-bound binary state through native submission,
hydration, and an enhanced submission. These arguments are distinct from ordinary
uploaded file fields and from native graph encoding.
For projected captured calls, capture and ordinary-argument portions have
separate 16 KiB budgets in addition to the 64 KiB total multipart limit.
Enhanced captured calls do not make captured references valid native form targets
or eligible for the stateful alias.

Previous state is validated before the action runs, but returned state is
validated or serialized afterward. The preflight for a returned state's
subsequent native submission includes the fixed arguments, is conservative,
and reserves multipart overhead.
An invalid, oversized, or unserializable result can fail the response after the
action has already mutated data; failure does not imply rollback. Design
mutations and retries accordingly.

For compatibility, opt in to an explicit map with
`tanstackStart.flight.nativeForms` from exact document paths to app-local
`use server` targets, for example
`{ "/native-form": "src/native-form-action.ts#increment" }`. The target can
resolve through supported static forwarding to a defining action. In the component, call
`useActionState(nativeFormAction(path), initialState, path)` with the declared
path as the permalink. Attach the route's `POST` with
`nativeFormRouteOptions({ POST })`; the handler must explicitly return
`delegateNativeForm(request, next)` to select the mapped form behavior. It can
still return its own responses for other POSTs. Automatic dispatch applies to
unmapped paths as described above.

Native delegated requests must be same-origin, with multipart text and file
fields and React metadata (at most 64 KiB, or 65,536 bytes, 128 fields, and 256
characters per field name). Stateful and ordinary bound arguments follow the
progressive restrictions above; validate and authorize all submitted inputs.
Forge admits only the declared action and dispatches it before the loader. For
stateful forms it supplies React's `formState` to SSR and hydration without
repeating the mutation; ordinary bound forms do not use form-state replay.
The [native form test](./start.test.ts) submits with JavaScript disabled, verifies
the POST response HTML, then checks hydration and a subsequent enhanced submit.
The generic RSC runtime still does not expose action or form-state decoding to
app code.

The deferred native form case independently gates GET and POST, submits with
JavaScript disabled, then hydrates the same POST document. It checks form-node
identity, CSS, state, and no mutation replay in the default conservative mode.

A separate stock Start handler test streams the pending shell before its
suspended form resolves. Once resolved, that fixture's form is in hidden HTML
and remains invisible without JavaScript. The Forge Flight form fixture instead
waits for its gated render before returning the document.

Provider action capability is classified per build. When a request invokes an
action-capable provider before HTML rendering, Forge waits for the full React
render to improve visibility of suspended forms without JavaScript. Other requests can
stream their shell. Mapped paths and restored form state always wait. Direct
consumer action references, direct provider imports, and `loadFlight` uses that
are not provably direct route loader calls retain build-wide buffering. In
particular, a provider can be invoked during a suspended render, after the
streaming decision; a late request marker cannot retract an emitted shell. The
selected action-capable builds, restored form state, and mapped paths also use
React's `progressiveChunkSize: Infinity` for large boundaries. This does not
guarantee no-JavaScript visibility for every response: React resource and
`ViewTransition` counterexamples remain. In isolated stock React tests, consuming
an early shell can emit hidden deferred content that requires JavaScript to
become visible, while waiting for `allReady` before consuming the simple tested
stream avoids that outcome. The separate Flight stream still streams.

Opt into upstream-style HTML streaming with:

```ts
tanstackStart: {
	flight: {
		entry: "src/flight-provider.tsx",
		streaming: "upstream",
	},
},
```

The accepted explicit values are `"buffered"` and `"upstream"`; omission from
the merged configuration defaults to `"buffered"`, the conservative behavior
described above. Configuration layers merge recursively, so a higher-precedence
layer that omits `streaming` retains a lower layer's setting. Explicitly set
`streaming: "buffered"` in the higher-precedence layer to reset `"upstream"`.

In upstream mode, non-bot requests can receive the shell before suspended content,
including forms, resolves, even for action-capable providers, mapped paths, and
restored form state. Requests recognized as bots by the installed `isbot` and
Forge-managed prerender requests wait for `allReady`. React uses
`progressiveChunkSize: Infinity`, but a streamed form may remain hidden without
JavaScript. Conservative mode improves visibility but does not guarantee it for
every response.

React's streamed boundary reveal uses inline scripts. Set the router's `ssr.nonce`
and a matching CSP when required, and permit the scripts and client assets needed
for reveal and hydration. Blocked or disabled scripts can leave content hidden or
the page unhydrated. After the shell is committed, a later rendering error cannot
change the HTTP status; React can instead emit an error/recovery instruction in
the stream.

The upstream-mode [integration test](./start.test.ts) checks an early
action-capable shell, bot waiting, a hidden form without JavaScript, nonce-bearing
scripts, hydration and submission, cancellation, and a renderer error after a 200
shell. These fixtures do not establish full streaming or framework parity.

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
shell streaming in an action-free case, cancellation, and
dev rebuilds that retain the last good generation on failure. They also check
ordinary RPC, coexisting renderable and composite RPC results with a named slot
and a stateful client child, and the separate hydrated React Server Function call.
These fixtures do not prove full HTML streaming in every case. The isolated
[packed-package smoke test](../../../tests/release-e2e.test.ts) has passed on Linux
and Windows for Router and Start build-and-serve paths; it does not establish
complete platform or framework parity or full Linux framework and browser gates.

Verified CSS-only dev updates can replace one or more emitted stylesheets
without losing client state. Forge parses the candidate sheets with Bun before
publication, and the browser applies them as one batch after all replacements
load. Parser errors retain the last good generation; links that cannot be safely
replaced fall back to a document reload. See the [CSS transaction tests](../../../tests/start-flight-css-hmr.test.ts)
and [Chrome CSS tests](../../../tests/start-flight-css-hmr.chrome.test.ts). Ordinary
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
path. See the [handler and middleware bounds](../../../docs/CONFIGURATION.md#tanstack-start-server-handlers-and-middleware)
for the proven dynamic handler and static middleware shapes. The
[imported middleware fixture](../tanstack-start/native-imported-middleware.test.ts)
also verifies isolated actions with target-specific browser and SSR resolution
across React, Vue, and Solid; the provider keeps the original server import.
The React browser-mapping case also verifies a bounded cyclic side-effect graph
through the middleware, barrel, and effect module, preserving target-specific
effect order and identity. Opaque or mutable middleware, unresolved or
ambiguous re-export cycles, duplicate references, and unproven private server
import graphs remain rejected. These proofs do not establish support for arbitrary
cycles or opaque mixed
client/server graphs. Dev watches resolved graph dependencies and relevant
package manifests, retains the last good generation on failure, and can recover
when a missing candidate within the admitted app or package boundary appears.
After a successful graph change, stale files and unrelated siblings no longer
trigger rebuilds. The [route split fixture](../tanstack-start/native-auto-route-components.test.ts)
separately verifies grouped local main, error, pending, and not-found components
with matched SSR preloads and stylesheets and styled browser navigation. It
also exercises inactive stylesheet prefetch and activation for verified route
assets, as well as targeted retry, cascade, and nonce-only CSP cases. An unknown
or ambiguous style nonce cannot be inferred from a script nonce, and stylesheet
loading can fail under CSP. Unprovable asset graphs or stylesheet order fall
back to eager output.
Transform and runtime cases also cover explicit loader/component groups, a
separate loader group with local component closures, and a private pure
multi-binding declaration owned entirely by one split closure. Effectful,
unused, eager-shared, or cross-group siblings prevent that declaration from
moving as a unit; separately shared declarations and imports can stay eager
to preserve effects and identity. Private arrays of primitive literals owned
by a component closure can move with it; arrays with holes, spreads, calls, or
nested values, or whose identity escapes or is shared, and other unsafe shapes
fall back conservatively rather than moving as private closure dependencies.
Imported route components stay eager to preserve their identity and preload
behavior. TypeScript enums or namespaces,
and `Route` uses other than supported hook calls, force conservative fallback
for local splitting. Ambiguous or unsupported closures remain eager; a failed
explicit group keeps all groups eager. Arbitrary route-property
splitting is not supported. The [compiler tests](../../../crates/forge-start-compiler/tests/analysis.rs)
cover stable middleware selectors, including proven short-circuits such as
`true || globalThis.mustNotRun` and `false && globalThis.mustNotRun`. An eagerly
evaluated dynamic alias remains unstable despite a later short-circuit. The
mixed middleware fixture checks that a getter-based unstable predicate is
rejected before it or application code runs; arbitrary dynamic middleware is
not supported.