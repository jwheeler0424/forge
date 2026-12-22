# Framework Parity Matrix

## Registered Frameworks

Registration covers detection, plugin primitives, and fixtures. The routing, SSR, and server-component columns describe the frameworks, not native Forge compilation or verified application parity. None of the registered frameworks gains a compiler by being detected or by naming its plugin.

## TanStack Support Gates

- **Router:** The [React fixture](../examples/tanstack-router/README.md) verifies companion routes, navigation, and rebuilds when virtual configuration or externally mounted files change. [Solid and Vue conformance](../examples/tanstack-router-non-react/conformance.spec.ts) checks generated types and runtime behavior. Vue SFC companions support scoped CSS, canonical app-local external JS/TS scripts (not `<script setup src>`), HTML templates and plain CSS, plus default and named CSS modules with matching SSR and browser class names. Preprocessors remain outside this subset.
- **Start:** The [React](../examples/tanstack-start/README.md), [Vue](../examples/tanstack-start-vue/runtime.test.ts), and [Solid](../examples/tanstack-start-solid/runtime.test.ts) fixtures verify native SSR, hydration, browser RPC, and file-route handlers on pinned runtimes. The [Rust compiler](../crates/forge-start-compiler/README.md) lowers supported actions from explicit selections and reachable installed or linked workspace packages. The [multi-action fixture](../examples/tanstack-start/native-multi-action-middleware.test.ts) covers direct exports sharing static, nested function middleware in different orders; callers keep client callbacks but not server callbacks. Opaque action middleware graphs and general package compilation remain unsupported.
- **File-route handlers:** The [handler fixture](../examples/tanstack-start/native-route-handlers.test.ts) covers resolved local aliases, a recognized `createHandlers` callback with a runtime-computed HTTP method, and route- and method-level middleware. The original handler configuration runs on the server; the compiler removes it and its private dependencies from browser output. Runtime expressions inside a recognized `server` configuration are not general support for opaque route options. The build rejects a private middleware binding that also escapes into a browser component.
- **Vue Start SFCs:** The [Vue Start fixture](../examples/tanstack-start-vue/runtime.test.ts) verifies scoped inline CSS, SFC companions and their nested components. The Start compiler guard still rejects external blocks and CSS modules. This is not standalone SFC route discovery or full upstream SFC support.
- **Start CSS:** The [React CSS Modules fixture](../examples/tanstack-start/native-css-modules.test.ts) checks matching scoped classes in SSR and hydration, including a module with composition, and one browser stylesheet for the fixture. The existing [`routeStylesheets` and `lazyRouteCss` options](./CONFIGURATION.md#tanstack-start-route-stylesheets) cover explicit route-owned CSS and verified production splitting of direct imports, respectively. The [route preload fixture](../examples/tanstack-start/native-route-preloads.test.ts) covers matched SSR, Chrome navigation, and fallback to unchanged Bun output when the split cannot be proved.
- **Start dev:** [Ordinary CSS HMR](../examples/tanstack-flight-proof/ordinary-start-css.test.ts) and [Flight CSS HMR](../examples/tanstack-flight-proof/start.test.ts) cover state-preserving single-stylesheet swaps. Bun parses the candidate stylesheet; recoverable syntax follows Bun's behavior, and a rejected candidate retains the last good generation. Successful builds that change multiple emitted stylesheets or cannot prove a CSS-only update fall back to a document reload. Separately, [ordinary React Refresh](../examples/tanstack-start-react-refresh/refresh.test.ts) preserves state for an eligible loaded React leaf and reloads for an incompatible hook change. There is no Flight Fast Refresh. [Linked action reload](../examples/tanstack-start/native-workspace-reload.test.ts) covers successful rebuilds and last-good retention.

Existing apps should keep their current toolchain until these gates pass. [Framework scripts](./CONFIGURATION.md#framework-scripts) are a compatibility option, not native Forge support.

| Framework       | Routing                 | SSR      | RSC/Server Components             | Example                    |
| --------------- | ----------------------- | -------- | --------------------------------- | -------------------------- |
| Vite            | Config/plugins          | Yes      | No                                | `examples/vite-react`      |
| TanStack Router | Config/filesystem       | Yes      | No                                | `examples/tanstack-router` |
| TanStack Start  | Filesystem              | Yes      | Yes                               | `examples/tanstack-start`  |
| React Router    | Filesystem              | Yes      | Framework-specific                | `examples/react-router`    |
| Waku            | Filesystem              | Yes      | Yes                               | `examples/waku`            |
| Next.js         | Filesystem              | Yes      | App Router RSC and Server Actions | `examples/nextjs`          |
| Vue             | Config/plugins          | Yes      | No                                | `examples/vue`             |
| Nuxt            | Filesystem              | Yes      | No                                | `examples/nuxt`            |
| Svelte          | Config/plugins          | Yes      | No                                | `examples/svelte`          |
| SvelteKit       | Filesystem              | Yes      | No                                | `examples/sveltekit`       |
| Solid           | Config/plugins          | Yes      | No                                | `examples/solid`           |
| SolidStart      | Filesystem              | Yes      | Server islands/functions          | `examples/solid-start`     |
| Astro           | Filesystem/islands      | Yes      | Islands, not React RSC            | `examples/astro`           |
| Remix           | Filesystem              | Yes      | Framework server loaders/actions  | `examples/remix`           |
| Angular         | Config/filesystem       | Yes      | SSR/hydration                     | `examples/angular`         |
| Qwik            | Config/resumability     | Yes      | Server resumability               | `examples/qwik`            |
| Qwik City       | Filesystem/resumability | Yes      | Server resumability               | `examples/qwik-city`       |
| Preact          | Config/plugins          | Yes      | No                                | `examples/preact`          |
| Lit             | Config/plugins          | Optional | No                                | `examples/lit`             |

## React Server Components

The opt-in [React Start Flight fixture](../examples/tanstack-flight-proof/README.md) uses the pinned official Flight codec and TanStack adapters, with separate Bun-built provider, SSR, and browser graphs. It verifies streamed HTML and Flight, discovery of multiple client boundaries, and Chrome hydration and navigation. Explicitly registered Start RPC can carry ordinary data alongside public `renderServerComponent` and `createCompositeComponent` results, including a named slot consumed through `CompositeComponent`.

Separately, the fixture verifies an explicitly registered React Server Function called after hydration through Forge's dedicated Flight POST endpoint, not Start's RPC dispatcher. The [native form test](../examples/tanstack-flight-proof/start.test.ts) covers a pre-hydration POST to an exact path explicitly mapped by [`flight.nativeForms`](./CONFIGURATION.md#tanstack-start-flight-forms). Forge dispatches the registered action before the loader and delegates `formState` to React's codec, server renderer, and hydration. This is not automatic progressive enhancement for arbitrary forms or server functions. The shared RSC primitive used elsewhere is not a Flight implementation.

## Vite Plugin Compatibility

Forge supports native Forge hooks and the Vite hook surface listed by `vite-adapter.ts`. Universal compatibility with plugins that rely on undocumented Vite internals remains a future package feature.

## Performance and Memory

Framework route discovery is generated through one manifest abstraction. Resource-budget tests enforce bounded heap growth for 10,000-route virtual entry generation. Benchmarks must compare cold start, warm rebuild, HMR latency, workspace build throughput, RSS, and heap growth with identical fixtures.
