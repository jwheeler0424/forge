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

Forge publishes the original standalone Bun bytes only when it can prove the source ownership and stylesheet order against Bun's full output. Unsupported graphs, including CSS dependencies or URL assets, keep ordinary CSS. Flight and `routeStylesheets` take precedence over this opt-in. Use a clean build directory when changing an opted-in CSS graph; Forge leaves existing output alone and declines the split if it finds stale CSS files.

Ordinary native React Start also supports importing `.module.css` class maps in SSR and browser code. Use the same import for both; the [CSS Modules fixture](../examples/tanstack-start/native-css-modules.test.ts) checks matching scoped classes through hydration, including composed classes. CSS Modules stay on the ordinary import path rather than entering the `lazyRouteCss` split.

## TanStack Start Dev Updates

CSS HMR needs no separate option. Ordinary native Start (including explicitly owned `routeStylesheets`) and Flight can replace one or more emitted stylesheets in a single update when Forge can match the outputs and prove the change is CSS-only. Forge parses candidate CSS with Bun before publishing: Bun may recover some malformed CSS, while a parser error retains the last good generation. The browser loads all replacements before switching them together in the existing link order, preserving app state. A missing or ambiguous link or a failed replacement load triggers a document reload instead of a partial swap. Changed CSS Module class exports and other successful rebuilds that cannot be proved CSS-only also reload unless another in-place update applies. See the [CSS transaction tests](../tests/start-flight-css-hmr.test.ts) and [Chrome tests](../tests/start-flight-css-hmr.chrome.test.ts).

Ordinary native React Start dev can also use React Refresh when the app declares and has installed exactly `react-refresh@0.18.0`. There is no separate Forge flag. This requires the default client entry, with `reactCompiler` off and Flight disabled. The supported boundary is a loaded, isolated `.tsx` leaf under `src/` outside `src/routes/`, with one named component export and no imports other than static imports from `react`. The [Refresh fixture](../examples/tanstack-start-react-refresh/refresh.test.ts) preserves state for a compatible hook signature and reloads for an incompatible one. Flight has separate [eligible leaf Refresh coverage](../examples/flight-browser-reference-proof/forge-refresh.test.ts); unverified edits reload on a successful build.

## TanStack Start Flight Forms

With opt-in React Start Flight and the default Start entries, React forms using a registered Flight action work without `nativeForms` or route configuration. The [automatic form fixture](../examples/tanstack-flight-proof/automatic-native-form.test.ts) covers direct form actions and `useActionState` with a permalink, both without JavaScript and after hydration. It uses file-level `"use server"` actions and provider-registered actions. For stateful forms, the previous state and result must be JSON scalars (`null`, boolean, string, or finite number); captured action targets are not supported.

On an unmapped path, a route's `POST` or `ANY` handler runs first. A terminal response wins; after `next()`, Forge inspects a multipart POST before the loader only if there is no response and the original request is still unread and unlocked. A replacement request, an already consumed or locked body, or a supplied response is not automatically dispatched. Forwarded context is preserved. Ordinary multipart requests pass through, including when inspection reaches its 64 KiB or 10-second limit before recognizing an action. Recognized forms require a same-origin request and text-only fields, with at most 64 KiB (65,536 bytes) total, at most 128 fields, and field names at most 256 characters. Oversized recognized requests return 413; a stalled or aborted recognized read returns 408. The timeout does not limit action execution.

Field names beginning with `$ACTION_` are reserved for React metadata and are not passed to recognized actions. Do not use that prefix for application fields; ordinary uploads that are not recognized as action forms pass through unchanged. Forge accepts only actions in the sealed build registry, but that registry is app-wide, not a per-route allowlist. Action IDs, React keys, previous state, and submitted fields are untrusted; none proves authorization. Authenticate and authorize each action and validate its inputs and prior state on the server. Returned form state is included in the HTML for hydration, so do not put secrets in it.

React's form-state key is opaque, not a route authorization check. The [codec tests](../examples/tanstack-flight-proof/modules.test.ts) exercise React-generated keys with and without a permalink, including query strings and fragments, and reject malformed keys. The [browser fixture](../examples/tanstack-flight-proof/automatic-native-form.test.ts) checks query-bearing permalinks and preserves numeric `-0` in previous and returned state through SSR and hydration.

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

The delegated form can submit with JavaScript disabled. The action receives the previous scalar state and `FormData` and returns scalar state. Native submissions accept same-origin multipart POSTs with text fields only, at most 64 KiB (65,536 bytes) and 128 fields. Forge dispatches the mapped action before the loader and uses React's `formState` to render the result and hydrate it later without repeating the mutation. The [native form proof](../examples/tanstack-flight-proof/start.test.ts) covers this flow and the hydrated submission. Neither form path enables form-state restoration for ordinary Start RPC. See the [Flight README](../examples/tanstack-flight-proof/README.md#hydrated-react-server-functions) for direct imports and inline actions.

To make suspended forms visible without JavaScript, requests that invoke an action-capable Flight provider before HTML rendering wait for React's full render. Other requests can stream their shell; mapped paths and restored form state always wait. Direct consumer action references, direct provider imports, and `loadFlight` calls not provably owned by a direct route loader retain build-wide buffering, because a provider invoked during a suspended render may be marked only after the streaming decision. The separate Flight stream remains streaming.

## TanStack Start Server Handlers and Middleware

With the native Rust compiler, a recognized file-route `server` configuration can keep runtime expressions on the server. The [route-handler test](../examples/tanstack-start/native-route-handlers.test.ts) covers local aliases, a `createHandlers` callback with a runtime-computed HTTP method, and route- and method-level middleware. Forge keeps the original server configuration for Start to dispatch and strips proven server-only dependencies from the browser bundle. Opaque route options and private middleware that escapes into browser code are not supported.

For compiled `createServerFn` actions, the [multi-action test](../examples/tanstack-start/native-multi-action-middleware.test.ts) covers direct exports sharing static, nested function middleware and running it in each action's declared order. Browser and SSR callers retain client callbacks but omit server callbacks; providers retain the middleware for their action. This does not lower arbitrary opaque mixed client/server graphs. See the [compiler setup and selection options](../crates/forge-start-compiler/README.md).

The [imported middleware test](../examples/tanstack-start/native-imported-middleware.test.ts) also covers target-specific resolution and, for React browser mappings, an acyclic side-effect graph through the middleware and its re-export barrel, preserving effect order and shared identity. In dev, the verified graph includes resolved browser and server dependencies and relevant package manifests; failed builds retain the last good generation and watches needed for recovery. Missing local candidates are watched only within the admitted app or package boundary. After a successful graph change, stale files and unrelated siblings no longer trigger rebuilds. Cyclic side-effect imports, ambiguous or cyclic re-exports, mutable or opaque factories, duplicate middleware references, and unproven private server import graphs remain unsupported.

For ordinary React Start, `tanstackStart.autoSplitRouteComponents: true` groups eligible local `component`, `errorComponent`, `pendingComponent`, and `notFoundComponent` closures in a lazy route entry. The loader and shared imported dependencies remain eager. [Route splitting tests](../examples/tanstack-start/native-auto-route-components.test.ts) cover matched SSR entry preloads and CSS, and styled main, error, pending, and not-found views during browser navigation. Directly imported components and ambiguous or unsupported closures stay eager; arbitrary route properties are not split.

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
