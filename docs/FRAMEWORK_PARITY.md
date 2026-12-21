# Framework Parity Matrix

## Registered Frameworks

Registration covers detection, plugin primitives, and fixtures. The routing, SSR, and server-component columns describe the frameworks, not native Forge compilation or verified application parity. None of the registered frameworks gains a compiler by being detected or by naming its plugin.

## TanStack Support Gates

- **Router:** Native generation covers directory and filename filters, JSON/TS/JS generator configs, common bracket escapes, virtual routes, physical mounts, paired companions, and standalone lazy, loader, and component companions. The [React fixture](../examples/tanstack-router/README.md) checks browser navigation and rebuilds when virtual configuration or externally mounted files change. [Solid and Vue conformance](../examples/tanstack-router-non-react/conformance.spec.ts) checks generated types and runtime behavior; Vue SFC companions are not supported.
- **React Start:** The [React fixture](../examples/tanstack-start/README.md) verifies SSR, hydration, dev reload, and matched-route JavaScript and CSS hints derived from Bun's outputs. Bun can also include lazy-route styles in its entry stylesheet; URL deduplication does not guarantee disjoint CSS contents. The [Rust compiler](../crates/forge-start-compiler/README.md) supports explicitly selected GET/POST actions, including multiple direct exports and caller aliases through app re-exports, ordered server-only function middleware in isolated modules, and static file-route handlers. General package graph lowering, arbitrary/client middleware, dynamic file-route handler options, and native Flight remain open.
- **Other Start runtimes:** Forge's [Vue](../examples/tanstack-start-vue/runtime.test.ts) and [Solid](../examples/tanstack-start-solid/runtime.test.ts) fixtures verify SSR and hydration with pinned packages. The Rust action and route-handler transforms are React-only. These checks do not establish non-React server functions, Vue SFC support, or compatibility with other runtime versions.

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

The shared RSC primitive can classify directives and module boundaries, but its records are not a React Flight implementation. Native Start still needs a compatible Flight browser decoder, separate RSC compilation, and client-reference manifests. A server-side codec round trip alone does not qualify native RSC.

## Vite Plugin Compatibility

Forge supports native Forge hooks and the Vite hook surface listed by `vite-adapter.ts`. Universal compatibility with plugins that rely on undocumented Vite internals remains a future package feature.

## Performance and Memory

Framework route discovery is generated through one manifest abstraction. Resource-budget tests enforce bounded heap growth for 10,000-route virtual entry generation. Benchmarks must compare cold start, warm rebuild, HMR latency, workspace build throughput, RSS, and heap growth with identical fixtures.
