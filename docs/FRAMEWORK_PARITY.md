# Framework Parity Matrix

## Registered Frameworks

Registration covers detection, plugin primitives, and fixtures. The routing, SSR, and server-component columns describe the frameworks, not native Forge compilation or verified application parity. None of the registered frameworks gains a compiler by being detected or by naming its plugin.

Run the app's existing framework toolchain using [framework scripts](./CONFIGURATION.md#framework-scripts). For TanStack Start, keep the supported compiler already in use (for example Rsbuild in a non-Vite app). Forge does not generate Start's client/server bundles, virtual modules, or server-function transforms. Use `server.entry` only for modules that already work as Bun fetch handlers, not for uncompiled framework entrypoints.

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

The shared RSC primitive inspects directive placement, extracts Server Actions, tracks `.server.*` and `.client.*` imports, and emits streamed flight records. Framework plugins consume the primitive so Next.js, Waku, TanStack Start, and other RSC-capable integrations use the same boundary rules.

## Vite Plugin Compatibility

Forge supports native Forge hooks and the Vite hook surface listed by `vite-adapter.ts`. Universal compatibility with plugins that rely on undocumented Vite internals remains a future package feature.

## Performance and Memory

Framework route discovery is generated through one manifest abstraction. Resource-budget tests enforce bounded heap growth for 10,000-route virtual entry generation. Benchmarks must compare cold start, warm rebuild, HMR latency, workspace build throughput, RSS, and heap growth with identical fixtures.
