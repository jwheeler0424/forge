# Configuration Reference

## Precedence

Highest to lowest:

1. `--config <path>`
2. Root `forge.config.*`
3. `.config/forge.*`
4. Per-workspace config

Workspace overrides are merged onto the root configuration.

## Supported Formats

| Format        | Behavior                  |
| ------------- | ------------------------- |
| `.ts`, `.mts` | Bun dynamic import        |
| `.js`, `.mjs` | Bun dynamic import        |
| `.json`       | Native JSON               |
| `.jsonc`      | Comments, trailing commas |
| `.toml`       | Bun TOML parser           |

## `ForgeConfig`

```ts
interface ForgeConfig {
  root?: string;
  mode?: "development" | "production";
  envPrefix?: string[];
  plugins?: unknown[];
  hotSwap?: Partial<HotSwapPolicy>;
  topology?: TopologyConfig;
  frameworkScripts?: Partial<Record<"dev" | "build" | "start", string>>;
  tasks?: Record<string, WorkspaceTaskConfig>;
  server?: {
    html?: string;
    entry?: string;
    host?: string;
    port?: number;
    http2?: boolean;
    tls?: { cert: string; key: string };
  };
  cache?: {
    enabled?: boolean;
    dir?: string;
  };
}
```

Unknown extension keys are allowed, but known fields are validated.

## Server

```ts
server: {
  entry: "src/server.ts",
  host: "127.0.0.1",
  port: 3000,
  http2: false,
}
```

The current development server uses HTTP/1.1 and WebSocket HMR. Configure `http2` only for future/explicit topology-adapter integration, not as a current guarantee of HTTP/2 dev WebSockets.

`entry` resolves from the project directory and must default-export either a request handler or an object with a `fetch(request)` method. The module must not start its own server. This serves native Bun applications; it does not compile framework source or hot-reload the entry.

For a browser-only app, set `server.html` to its HTML entry instead of `server.entry`. `forge dev` serves plugin-built output from memory and emits rebuild results on `/_hmr`. `forge build` writes browser output to `dist/`. Automatic browser refresh and paired browser/server builds are not wired up yet.

## React Compiler

Set `reactCompiler: true` in your Forge config to opt into Oxc's [experimental React Compiler](https://oxc.rs/docs/guide/usage/transformer/react-compiler.html) for React 19. Install `oxc-transform-react` as a development dependency in the app. Forge does not install it or require it when the option is omitted or `false`.

```ts
export default {
  reactCompiler: true,
  server: { html: "index.html" },
};
```

Forge compiles application JS, JSX, TS, and TSX before JSX lowering in native browser and monolith builds, and in both browser and SSR bundles for native TanStack Start. It does not transform dependency source, generated server-function modules, or plugin-loaded virtual modules. Microservices builds, delegated framework scripts, and direct, unbundled `server.entry` development use their existing pipeline instead.

## TanStack Start Prerendering

With `tanstackStartPlugin`, set an explicit list of canonical document URLs in `forge.config.ts`:

```ts
tanstackStart: {
  prerenderPaths: ["/", "/posts/first"],
},
```

After a Forge-managed `forge build`, Forge sends an anonymous `GET` with `Accept: text/html` through the built Start handler for each path. The example writes `dist/public/index.html` and `dist/public/posts/first/index.html`, alongside the browser assets. Dynamic routes need concrete URLs; Forge does not enumerate routes or expand patterns. Only list public pages whose loader output is safe to publish.

To discover linked documents, opt in to crawling from those paths:

```ts
tanstackStart: {
  prerenderPaths: ["/"],
  prerenderCrawlLinks: true,
  prerenderMaxPages: 1000,
  prerenderMaxRedirects: 5,
},
```

`prerenderCrawlLinks` defaults to `false` to preserve exact-path behavior; set it to `false` explicitly to disable discovery. When enabled, Forge follows same-origin HTML anchor links and same-origin redirects, resolving relative links against the final URL. Stylesheet links are not crawled. Query strings and fragments are discarded from discovered links. Crawling can publish every reachable public page, so review links and loader data before enabling it. `prerenderMaxPages` is a positive safe integer counting seeds and discovered pages (default 1000); `prerenderMaxRedirects` is a non-negative safe integer per page (default 5). Exceeding either limit fails the build.

Use root-relative seed paths without query strings, fragments, encoded segments, or traversal. With crawling disabled redirects fail; with it enabled unsafe, cyclic, or excessive redirects fail. Non-200 responses, non-HTML responses, output collisions, and pre-existing destination files also fail the build. Use a clean output directory for repeat builds. Prerendering does not remove prior output or roll back pages already written if a later request fails.

The prerender response body size limit is enforced after the React handler yields a response. While `allReady` is pending, the renderer may buffer memory outside that byte limit until timeout, so the limit is not a strict renderer heap cap.

An omitted or empty list does nothing. `forge dev` and `forge start` do not prerender; `forge start` still serves the built request handler. To serve the static files directly, deploy `dist/public` to a host that resolves directory URLs to `index.html`. If you delegate to a framework build script, use that framework's prerender configuration instead.

## TanStack Start Route Stylesheets

With `tanstackStartPlugin`, map a generated lazy route ID to a standalone stylesheet in `forge.config.ts`:

```ts
tanstackStart: {
  routeStylesheets: {
    "/reports": "src/routes/reports.css",
  },
},
```

Do not import that file from application code. Forge publishes one hashed CSS asset for it, includes it in the matched route's SSR manifest, and waits for it when loading the route in the browser. The browser keeps the stylesheet after loading it, so scope selectors to the route's markup.

This option accepts one distinct, dependency-free CSS file under `src/` per generated lazy route. Keep stylesheets with imports, emitted asset dependencies, or shared ownership on the ordinary CSS import path. Forge leaves those imports unchanged and rejects an owned file that's also in the browser graph.

For native React Start production builds, `tanstackStart: { lazyRouteCss: true }` opts ordinary CSS imports into matched-route delivery. Use the default Start entries and router `HeadContent`, one shell stylesheet imported by the root route, and at least two top-level lazy routes that each directly import the same shared stylesheet followed by their own distinct stylesheet. Route styles must be intended to apply only while that route is matched; do not rely on their global effects on other pages or on their ordering relative to manually injected stylesheets.

Forge publishes the original standalone Bun bytes only when it can prove the source ownership and stylesheet order against Bun's full output. If either verification pass cannot establish the split, including for unsupported graphs with CSS dependencies or URL assets, Forge retains the ordinary Bun output rather than partially splitting it. Flight and `routeStylesheets` take precedence over this opt-in. Use a clean build directory when changing an opted-in CSS graph; Forge leaves existing output alone and declines the split if it finds stale CSS files.

For eligible auto-split React routes, verified stylesheet assets can be prefetched without applying the inactive route's styles, then activated when the route renders. The [route split tests](../tests/apps/tanstack-start/native-auto-route-components.test.ts) cover intent preloading, navigation, shared styles, cascade order, failed-load retries, and nonce-only CSP in specific fixtures. A style nonce cannot be inferred when it is unknown or ambiguous; a script nonce alone is not evidence of the style nonce, and stylesheet loading can fail under CSP. This behavior requires a provable asset graph and compatible stylesheet order; unsupported or conflicting cases fall back to eager output rather than promising a general CSS prefetch split.

Ordinary native React Start also supports importing `.module.css` class maps in SSR and browser code. Use the same import for both; the [CSS Modules fixture](../tests/apps/tanstack-start/native-css-modules.test.ts) checks matching scoped classes through hydration, including composed classes. CSS Modules stay on the ordinary import path rather than entering the `lazyRouteCss` split.

## TanStack Start Dev Updates

CSS HMR needs no separate option. Ordinary native Start (including explicitly owned `routeStylesheets`) and Flight can replace one or more emitted stylesheets in a single update when Forge can match the outputs and prove the change is CSS-only. Forge parses candidate CSS with Bun before publishing: Bun may recover some malformed CSS, while a parser error retains the last good generation. The browser loads all replacements before switching them together in the existing link order, preserving app state. A missing or ambiguous link or a failed replacement load triggers a document reload instead of a partial swap. Changed CSS Module class exports and other successful rebuilds that cannot be proved CSS-only also reload unless another in-place update applies. See the [CSS transaction tests](../tests/start-flight-css-hmr.test.ts) and [Chrome tests](../tests/start-flight-css-hmr.chrome.test.ts).

Ordinary native React Start dev can also use React Refresh when the app declares and has installed exactly `react-refresh@0.18.0`. There is no separate Forge flag. This requires the default client entry, with `reactCompiler` off and Flight disabled. The supported boundary is a loaded, isolated `.tsx` leaf under `src/` outside `src/routes/`, with one named component export and no imports other than static imports from `react`. The [Refresh fixture](../tests/apps/tanstack-start-react-refresh/refresh.test.ts) preserves state for a compatible hook signature and reloads for an incompatible one. Flight has separate [eligible leaf Refresh coverage](../tests/apps/flight-browser-reference-proof/forge-refresh.test.ts); unverified edits reload on a successful build.

## TanStack Start Flight Forms

For captured actions called through the Flight action endpoint, `text/plain` requests have a 32,767-byte body limit. Multipart requests have a 65,536-byte total body limit, including multipart overhead and fields. Capture and ordinary-argument portions have separate 16,384-byte limits; for ordinary Flight models, each portion is measured as a re-serialized JSON array. A request can satisfy both portion limits and still exceed its total body limit. These limits count bytes, not characters.

With opt-in React Start Flight and the default Start entries, React forms using a registered Flight action work without `nativeForms` or route configuration. The [automatic form fixture](../tests/apps/tanstack-flight-proof/automatic-native-form.test.ts) covers direct form actions and `useActionState`, both without JavaScript and after hydration, including permalink and no-permalink cases. It uses file-level `"use server"` actions and provider-registered actions. Captured action targets are not supported.

Enhanced calls sent to the shared Flight action endpoint bypass route middleware and Start request context. Route `server` configuration, including route middleware or a `POST` handler, does not protect that endpoint. Each action must authenticate and authorize independently and validate its inputs; native document submissions and explicitly delegated mapped submissions have the separate route behavior described below.

For bounded result projection and next-submission validation on hydrated stateful calls, explicitly opt in on the provider before binding or rendering:

```tsx
import type {} from "@designersimage/forge/flight-functions";
import { statefulFlightAction } from "forge-start:flight-functions";
import { increment } from "./native-form-action"; // A file-level "use server" export

const statefulIncrement = statefulFlightAction(increment);
const boundIncrement = statefulIncrement.bind(null, "counter");
```

The type-only package import makes the virtual module declaration available to TypeScript; the runtime import is from `forge-start:flight-functions`. A provider-registered action can also be wrapped after `registerFlightServerFunction`. Wrap the registered, capture-free action at module scope before the registry is sealed, and bind the returned reference, not the original. Already-bound references and captured actions cannot be wrapped; an inline action first encountered after sealing is too late, even without captures. The wrapper registers a distinct action ID with a `:forge-state` suffix. Keep that ID and the fixed-argument count stable across rendering and hydration; mapping a native form still names the original export. The suffix and registry membership select behavior, not authentication or authorization.

Ordinary forms can also use `action.bind(null, ...args)`, with zero to 32 bound arguments followed by the submitted `FormData`. Both automatic dispatch and explicitly delegated mappings are tested without JavaScript and after hydration. Progressive bound arguments accept validated bounded values, including primitives and supported rich values such as Date and Map; they are not arbitrary objects or server references. Unlike `useActionState`, an ordinary bound submission has no `$ACTION_KEY`, does not restore form state, and does not replay the mutation during rendering or hydration. The Chrome fixture checks route-handler precedence, same-origin and metadata validation, a plain field and a separate file upload.

On an unmapped path, a route's `POST` or `ANY` handler runs first. A terminal response wins; after `next()`, Forge inspects a multipart POST before the loader only if there is no response and the original request is still unread and unlocked. A replacement request, an already consumed or locked body, or a supplied response is not automatically dispatched. Forwarded context is preserved. Ordinary multipart requests pass through, including when inspection reaches its 64 KiB or 10-second limit before recognizing an action. Recognized forms require a same-origin request and accept text and file fields, with at most 64 KiB (65,536 bytes) total multipart body, at most 128 fields including React metadata, and field names at most 256 characters. Oversized recognized requests return 413; a stalled or aborted recognized read returns 408. The timeout does not limit action execution.

Field names beginning with `$ACTION_` are reserved for React metadata and are not passed to recognized actions. Do not use that prefix for application fields; ordinary uploads that are not recognized as action forms pass through unchanged. Forge accepts only actions in the sealed build registry, but that registry is app-wide, not a per-route allowlist. Action IDs, React keys, bound arguments, previous state, and submitted fields are untrusted; none proves authorization. Authenticate and authorize each action and validate its inputs and prior state on the server. Returned form state is included in the HTML for hydration, so do not put secrets in it.

Ordinary uploaded files are form fields, not binary form state. Actions receive files from the parsed multipart request; multipart normalization does not preserve all metadata from the original client-side `File`, including its original `lastModified`. Do not rely on that metadata surviving the upload.

React's form-state key is opaque, not a route authorization check. The [codec tests](../tests/apps/tanstack-flight-proof/modules.test.ts) exercise React-generated keys with and without a permalink, including query strings and fragments, and reject malformed keys. The [browser fixture](../tests/apps/tanstack-flight-proof/automatic-native-form.test.ts) checks query-bearing permalinks, numeric `-0`, and a state containing a Date, Map, Set, bigint, and `NaN` through SSR and hydration.

The form-state codec supports nested plain objects and dense arrays, `undefined`, scalars including bigint and non-finite numbers, valid Dates, Maps, Sets, standard typed arrays, and bounded Blobs and Files. Shared references are supported; cycles, functions, symbols, accessors, custom class instances, sparse arrays, custom rich-value properties, partial or shared typed-array buffers, and object keys containing `:` or named `__proto__`, `constructor`, or `prototype` are rejected. Object and array properties must be enumerable data properties, except array `length`. The state graph is limited to depth 64 and 16,384 visited values; its encoded representation is limited to 131,072 bytes, and bigint decimal representations to 300 characters. Typed arrays and individual Blobs or Files are limited to 16,384 bytes; Blobs and Files total at most 65,536 bytes, with MIME type and file name at most 256 characters. These limits include serialization overhead where applicable, and the multipart request limit applies separately to submitted state and fields.

Incoming projected binary metadata requires a canonical lowercase printable ASCII Blob MIME type (including for Files; an empty type is allowed) and a well-formed Unicode File name. Malformed input, including names with unpaired surrogates, is rejected before action invocation. For compatibility, the v1 codec decoder still accepts legacy string names containing unpaired surrogates; the runtime's File constructor may normalize them, so cross-runtime names can differ. The codec does not introduce a new v1 name representation.

In production SSR on Bun, references decoded through Flight use a hybrid form encoder when no custom `encodeFormAction` is supplied. One to 32 inspectable, supported bound values can use the graph encoder, for either `useActionState` or an ordinary bound action. For `useActionState(action.bind(null, ...fixed), initialState)`, that limit includes previous state, leaving at most 31 fixed arguments. The action receives the fixed arguments, previous state, then submitted `FormData`; React's restored form-state tuple records the fixed-argument count. Use a stable server reference with the same action ID and fixed-argument count across rendering and hydration. The encoded graph is limited to 32,768 bytes in addition to the codec and multipart limits above; native state validation also applies graph limits to React's form-state tuple, including metadata. The [automatic form fixture](../tests/apps/tanstack-flight-proof/automatic-native-form.test.ts) tests a pre-bound action's transition to binary state through a native submission, hydration, and an enhanced submission, for automatic and mapped forms. The [codec tests](../tests/apps/tanstack-flight-proof/native-form-codec.test.ts) cover multiple fixed arguments and their restored arity, and ordinary multi-bound binary graphs through registered and mapped dispatch.

Unbound actions use direct action metadata; graphs that cannot be inspected or encoded fall back to React-compatible encoding. Fallback does not guarantee a usable progressive form: React's tested binary initial-state fallback requires JavaScript, and native validation still rejects binary values in React's native metadata. Bounded nested `undefined` is supported in native metadata; the codec tests cover a large state round trip through registered and mapped dispatch. Root `undefined` previous state is tested without JavaScript, through hydration, and in an enhanced submission. Direct-import references and other paths may use different encoders. Flight can also turn a server-supplied `File` into a `Blob`, losing its name and `lastModified` before form encoding. The explicitly installed encoder in the isolated [graph encoder proof](../tests/apps/tanstack-flight-proof/native-form-codec.test.ts) and these automatic cases do not establish general framework parity.

For hydrated Flight calls with two arguments ending in `FormData`, Forge marks the request for bounded form-state projection, including when previous state is scalar. Ordinary calls of this shape and `useActionState` calls are indistinguishable. Unmapped calls use the Flight action endpoint; a matching explicitly mapped form uses its mapped path. Unmarked multipart calls use ordinary Flight, including unmarked calls with scalar arguments. The marker selects a transport path, not authorization or proof that a call came from a form, and does not itself opt an action into strict stateful handling. For a marked ordinary action, Forge tries a bounded detached result inspection and codec; when inspection cannot complete or projection is unsupported it falls back to ordinary Flight. A directly detected invalid File name fails with HTTP 500, but opaque or over-budget fallback results cannot guarantee File-name validation. Ordinary Flight can lose File metadata, including the name and `lastModified`, invoke accessors, or fail serialization after the action has mutated data; failure does not roll back the mutation. The [form codec tests](../tests/apps/tanstack-flight-proof/native-form-codec.test.ts) cover rich values, shared identity, rejected graphs, and Bun/Chrome codec interoperability; the browser form fixture covers the narrower state described above, not every codec-supported type end to end.

Hydrated calls with multiple arguments before the final `FormData` project bounded arguments, including for pre-bound `useActionState`; codec tests exercise File and Blob arguments and shared identity through both the Flight endpoint and mapped dispatch. Without the explicit stateful alias, their response uses ordinary Parcel Flight and can lose File metadata or shared identity, or fail serialization after mutation. Even if a submission succeeds, that loss can cause the next submission to fail. With the alias, both single-state and multi-argument projected calls require bounded result inspection and encoding; unsupported or oversized results fail instead of falling back. Forge also conservatively checks the next native and enhanced submission, including fixed arguments and multipart overhead reserves of at least 1,024 bytes where applicable. The [codec tests](../tests/apps/tanstack-flight-proof/native-form-codec.test.ts) cover repeated binary results and oversized results on mapped and unmapped dispatch; the [browser fixture](../tests/apps/tanstack-flight-proof/automatic-native-form.test.ts) covers mapped and unmapped pre-bound binary state through native submission, hydration, and an enhanced submission. These arguments are distinct from files uploaded as form fields and from native graph encoding. For projected calls with captures, the capture and ordinary-argument portions have separate 16 KiB budgets, alongside the 64 KiB total multipart limit. Enhanced captured calls do not make captured references valid native form targets or eligible for the stateful alias.

Previous state is validated before action invocation, but returned state is validated or serialized after the action runs. The preflight for a returned state's subsequent native submission includes the fixed arguments, is conservative, and reserves multipart overhead. A rejected, oversized, or unserializable result can therefore fail the response after a mutation has already happened; a failed response does not imply rollback. Design mutations and retries accordingly.

For compatibility, you can instead explicitly map a document path to an app-relative `"use server"` action export:

```ts
tanstackStart: {
  flight: {
    entry: "src/flight-provider.tsx",
    nativeForms: {
      "/native-form": "src/native-form-action.ts#increment",
    },
  },
},
```

`nativeForms` is optional and matches exact document paths, not route patterns. The target can resolve through supported static forwarding to its defining action. Use `useActionState(nativeFormAction(path), initialState, path)` with the mapped path as the permalink, attach the route POST with `nativeFormRouteOptions({ POST })`, and explicitly return `delegateNativeForm(request, next)` for the requests the route delegates. Forge does not intercept unrelated POSTs.

The delegated form can submit with JavaScript disabled. A stateful action receives previous state and `FormData`; an ordinary bound action receives its bound arguments and `FormData`, subject to the progressive restrictions above. Native submissions accept same-origin multipart POSTs with text and file fields, at most 64 KiB (65,536 bytes), 128 fields, and field names at most 256 characters. Forge dispatches the mapped action before the loader; for stateful forms it uses React's `formState` to render the result and hydrate it later without repeating the mutation. The [native form proof](../tests/apps/tanstack-flight-proof/start.test.ts) covers the stateful flow and hydrated submission; the [automatic form fixture](../tests/apps/tanstack-flight-proof/automatic-native-form.test.ts) also exercises explicit delegation with rich state, ordinary bound arguments, and an uploaded file. Neither form path enables form-state restoration for ordinary Start RPC. See the [Flight README](../tests/apps/tanstack-flight-proof/README.md#hydrated-react-server-functions) for direct imports and inline actions.

## TanStack Start Flight Streaming

Flight uses conservative HTML streaming by default. To improve visibility of suspended forms without JavaScript, requests that invoke an action-capable Flight provider before HTML rendering wait for React's full render. Other requests can stream their shell; mapped paths and restored form state always wait. Direct consumer action references, direct provider imports, and `loadFlight` calls not provably owned by a direct route loader retain build-wide buffering, because a provider invoked during a suspended render may be marked only after the streaming decision. Selected action-capable builds, restored form state, and mapped paths also set React's `progressiveChunkSize` to `Infinity` for large boundaries. Waiting is not a universal no-JavaScript visibility guarantee: React resource and `ViewTransition` counterexamples remain. The separate Flight stream still streams.

To opt into upstream-style HTML shell streaming, set the option alongside the Flight entry:

```ts
tanstackStart: {
  flight: {
    entry: "src/flight-provider.tsx",
    streaming: "upstream",
  },
},
```

The accepted explicit values are `"buffered"`, `"upstream"`, and `"ordered"`; when the merged configuration omits `streaming`, it defaults to `"buffered"`, the conservative behavior described above. `"ordered"` waits for React's `stream.allReady` and publishes the resolved document representation rather than a fallback-first shell. Configuration layers merge recursively, so omitting the option in a higher-precedence layer preserves a lower layer's `"upstream"` setting. Set `streaming: "buffered"` in the higher-precedence layer to reset it.

In upstream mode, non-bot requests can receive an early shell even for action-capable providers, mapped forms, or restored form state. Requests recognized as bots by the installed `isbot` and Forge-managed prerender requests wait for React's `allReady`. React uses `progressiveChunkSize: Infinity`, but a suspended form may arrive in hidden HTML and remain invisible without JavaScript. Use buffered mode when progressive form visibility is important, while testing the actual page because it is not guaranteed there either.

React's streamed boundary reveal uses inline scripts. Configure the router's `ssr.nonce` and a matching Content Security Policy when required, and allow the scripts and client assets needed for reveal and hydration. A blocked or disabled script can leave content hidden or the page unhydrated. Once the shell and status have been committed, a later rendering error cannot change that HTTP status; React can emit an error/recovery instruction in the stream instead. Treat a successful status alone as insufficient evidence that every boundary rendered successfully.

The [Flight integration tests](../tests/apps/tanstack-flight-proof/start.test.ts) cover conservative deferred GET and POST, no-JavaScript submission and hydration without mutation replay. A separate upstream-mode test checks an early action-capable shell, bot waiting, a hidden form without JavaScript, nonce-bearing scripts, hydration and submission, cancellation, and a renderer error after a 200 shell. The stock Start test also demonstrates a hidden suspended form. These are bounded fixtures, not a guarantee of full streaming, hydration, or framework parity.

## TanStack Start Server Handlers and Middleware

Verified TanStack gate evidence covers React, Vue and Solid Router and Start runtime fixtures, 291 React Start tests, 92 middleware suites, and 164 Rust compiler tests. The native form gates additionally cover 204 codec, 85 automatic-form, 33 start, and 58 modules/delegated tests. These counts are bounded fixture evidence, not blanket framework parity.

With the native Rust compiler, a recognized file-route `server` configuration can keep runtime expressions on the server. The [route-handler test](../tests/apps/tanstack-start/native-route-handlers.test.ts) covers local aliases, a `createHandlers` callback with a runtime-computed HTTP method, and route- and method-level middleware. Forge keeps the original server configuration for Start to dispatch and strips proven server-only dependencies from the browser bundle. Opaque route options and private middleware that escapes into browser code are not supported.

For compiled `createServerFn` actions, the [multi-action test](../tests/apps/tanstack-start/native-multi-action-middleware.test.ts) covers direct exports sharing static, nested function middleware and running it in each action's declared order. Browser callers omit server callbacks; older static SSR projection paths can omit them too. The shared dynamic case below retains them in SSR. This does not lower arbitrary opaque mixed client/server graphs. See the [compiler setup and selection options](../crates/forge-start-compiler/README.md).

The [compiler tests](../crates/forge-start-compiler/tests/analysis.rs) also cover conditional middleware selections with supported stable predicates, including constant aliases and logical combinations. Proven short-circuit expressions such as `true || globalThis.mustNotRun` and `false && globalThis.mustNotRun` are accepted when the dynamic operand cannot execute. An eagerly evaluated dynamic alias remains unstable even when a later expression short-circuits. Unstable predicates in projected client middleware report `UnstableMiddlewarePredicate`; the [multi-action test](../tests/apps/tanstack-start/native-multi-action-middleware.test.ts) verifies a getter-based mixed predicate is rejected before the predicate or application code executes. Opaque selectors and other unsupported shapes can report `UnsupportedModule`. These diagnostics do not imply support for arbitrary dynamic selectors.

The [imported middleware test](../tests/apps/tanstack-start/native-imported-middleware.test.ts) also covers target-specific resolution and, for React browser mappings, a bounded cyclic side-effect graph through the middleware, its re-export barrel, and an effect module, preserving effect order and shared identity. In dev, the verified graph includes resolved browser and server dependencies and relevant package manifests; failed builds retain the last good generation and watches needed for recovery. Missing local candidates are watched only within the admitted app or package boundary. After a successful graph change, stale files and unrelated siblings no longer trigger rebuilds. Unresolved or ambiguous re-export cycles, mutable or opaque factories, duplicate middleware references, and unproven private server import graphs remain unsupported; the fixture does not establish support for arbitrary cycles.

For ordinary React Start, `tanstackStart.autoSplitRouteComponents: true` places eligible `component`, `errorComponent`, and `notFoundComponent` closures in separate lazy route entries by default, leaving `pendingComponent` and the loader eager. Static route `codeSplitGroupings` can include `pendingComponent` and eligible named loaders in explicit groups. [Route splitting tests](../tests/apps/tanstack-start/native-auto-route-components.test.ts) cover matched SSR entry preloads and CSS, styled main, error, pending, and not-found views during browser navigation, and explicit loader/component groups with an optional separate error/pending group. Transform and runtime cases also cover a separate loader group with local component closures, and a private pure multi-binding declaration owned entirely by one split closure. Effectful, unused, eager-shared, or cross-group siblings prevent that declaration from moving as a unit; separately shared declarations and imports can stay eager. Imported route components stay eager to preserve their identity and preload behavior. TypeScript enums or namespaces, and `Route` uses other than supported hook calls, force conservative fallback for local splitting. Unsupported or ambiguous closures, unprovable asset graphs or CSS order, and target collisions fall back to eager output; a failed explicit group keeps all groups eager. Arbitrary route properties are not split.

Private literal declarations and arrays of primitive literals owned by an eligible component closure can move with it. These literals include unary `+` or `-` numeric literals, including negative zero (`-0`), and unary `-` bigint literals. Arrays with holes, spreads, calls, or nested values, or whose identity escapes or is shared, and other unsafe shapes stay eager or force conservative fallback rather than moving as private closure dependencies.

Private plain object literals owned by a component closure can also move with it when they use static identifier or string keys and primitive literal values, including the supported unary literals above. Computed or numeric keys, shorthand properties, spreads, methods, accessors, `__proto__`, nested or impure values, and objects whose identity escapes or is shared with eager code or another split group stay eager or force conservative fallback.

Multiple actions in the same module can share a canonical provider for a statically known nested mixed middleware graph selected by a runtime global. In this shared dynamic case, the SSR caller retains server callbacks and action validators, matching pinned upstream; the browser projection excludes server code and private imports. The [multi-action test](../tests/apps/tanstack-start/native-multi-action-middleware.test.ts) compares upstream and Forge selector evaluation order, middleware identity, and calls across SSR, browser, and provider projections, and checks SSR and browser RPC, including an action named `options`. A global-loader case matches upstream SSR and provider identity but does not establish arbitrary opaque loader support.

This shared dynamic graph can include a proven named imported middleware leaf. The browser uses its target-resolved projection; SSR and the canonical provider retain the original server-resolved import, and other action providers forward to the canonical provider. The React fixture exercises two actions with a browser-mapped leaf, target-specific behavior, shared middleware identity and call order in SSR and hydrated browser RPC, and checks browser output for private server code. Rust [compiler tests](../crates/forge-start-compiler/tests/analysis.rs) also check provider forwarding and import/declaration order. The dev fixture verifies that changing the server leaf triggers an update and changes both action results; it does not verify source-map accuracy for this case.

For two or more actions sharing a dynamic graph, a named imported boolean selector is also supported when the compiler proves that every use of the binding is a middleware conditional selector. Its browser-resolved module must consist solely of a direct `export const` with the imported name initialized to `true` or `false`. The browser projection uses that literal; SSR and the canonical provider retain the original server-resolved import and its safety-checked graph, which need not have the browser's literal-only shape. The multi-action fixture checks different browser and server values and private-data exclusion. Dev rebuilds when either target changes, and host tests verify pinned browser and server source snapshots are used even if files change, disappear, or are renamed during bundling; a subsequent rebuild picks up the new graph.

This is not support for arbitrary imported selectors, opaque graphs, or re-entry into the action module: direct, transitive, and dynamic re-entry are rejected in the mapped-target fixture. Unsupported selector shapes or uses, browser selector side effects, and unproven loader paths fail closed in the tested cases. Apart from the proven middleware leaf or boolean selector and supported Start import, shared dynamic providers reject unproven static runtime imports, dynamic imports, `require`, `createRequire`, and other unproven loader capabilities, including tested aliases and constructor-based paths. The `SharedDynamicMiddlewareRuntimeImport` diagnostic applies to these runtime import restrictions where reported; not every rejected graph uses that diagnostic. Explicit `import type` is allowed, as are inline type-only specifiers alongside the supported existing Start runtime import. Standalone inline-type imports remain rejected when their evaluation or side effects are unproven.

For an eligible route split, a lazy local closure can read an eager mutable binding as a live binding, including updates made by an eager loader. A write moved into the lazy closure prevents the split. The [route splitting tests](../tests/apps/tanstack-start/native-auto-route-components.test.ts) also exercise a shared imported binding across routes; cross-module and global identity checks remain conservative.

## TanStack Start Base Path, Assets and Environment

`tanstackStart.base` (for example `"/app/"`) prefixes assets, `public/` files and, unless `tanstackStart.router.basepath` is set, routes and server functions. It must be a URL path. Flight does not support a base path, and under a non-root `base` development updates reload the page.

`public/` is served at the base and copied into the build output. Imports of images, media, fonts, PDF and text files resolve to URLs, as do `?url` imports; `?raw` imports resolve to text.

`import.meta.env` provides `MODE`, `DEV`, `PROD`, `SSR`, `BASE_URL` and `VITE_*` values from the process environment and `.env`, `.env.local`, `.env.[mode]` and `.env.[mode].local`, inlined at build time. `envPrefix` is not applied to Start builds.

## Framework Scripts

```json
{
  "frameworkScripts": {
    "dev": "app:dev",
    "build": "app:build",
    "start": "app:start"
  }
}
```

Each value names an existing script in the app's `package.json`. With that mapping, Forge runs the script from the app directory, forwards command arguments, and returns its exit code. Keep the framework's compiler and configuration in place, and do not point the scripts back to Forge. Map `start` only if the framework provides a standalone start command. See the [framework compatibility matrix](./FRAMEWORK_PARITY.md).

## Hot Swap

```ts
hotSwap: {
  inferFromGraph: true,
  forceRestart: ["src/db/**", "forge.config.ts"],
  forceHotSwap: ["src/routes/**"],
  singletonPatterns: ["pool", "db", "client", "server"],
}
```

Restart is conservative. Config, package, environment, Bunfig, singleton reachability, and cross-service contract changes should restart rather than hot-swap.

## Tasks

```ts
tasks: {
  build: {
    dependsOn: ["^build"],
    inputs: ["src/**", "package.json"],
    outputs: ["dist/**"],
    cache: true,
    persistent: false,
  },
}
```

## Topology

```ts
topology: {
  mode: "monolith",
  artifact: "bundle",
  services: {
    api: {
      workspace: "apps/api",
      entry: "src/index.ts",
      port: 4000,
      transport: "in-process",
      artifact: "bundle",
    },
  },
}
```

## Cache

```ts
cache: {
  enabled: true,
  dir: ".forge/cache",
}
```

Cache keys include task name, sorted input content hashes, environment values, and Bun version.

## Schema Errors

Errors include file and key context:

```text
forge.config.json: server.port: expected a non-negative integer
```
