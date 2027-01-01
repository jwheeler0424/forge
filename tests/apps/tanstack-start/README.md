# TanStack Start on Forge

From this directory, install the example's locked dependencies and run Forge:

```sh
bun install --frozen-lockfile
bun run dev
```

For a production build and server, stop dev first, then run:

```sh
bun run build
bun run start
```

Open `http://127.0.0.1:4103/`, `/posts/hello`, or `/api/runtime`. Run `bun run test` for the installed-runtime integration tests, including the Forge CLI build and HTTP serving in dev and production.

The Forge config opts into the native Start plugin. Forge links the file route tree for `src/router`, builds separate browser and Bun targets, and feeds the browser JS and CSS URLs to Start's streaming server renderer. The generated `dist/server.mjs` can be imported as a default `{ fetch }` handler; deploy it with `dist/public`. A custom `src/server` can handle HTTP requests and pass page requests to `@tanstack/react-start/server-entry` as shown here.

Verified with Bun 1.5.0, `@tanstack/react-start` 1.170.1, and React 19.3.1. A custom `src/client` may replace Forge's built-in hydration entry. `bun --no-install test ./browser-conformance.spec.ts ./browser-chunks.spec.ts` verifies hydration, automatic dev reload, and lazy browser chunk loading with an installed Chrome. During dev, edits under `src/` rebuild both targets and reload the page on success. A failed compile keeps the working page and reports the error through the reload client.

This is not full Start compiler parity. Forge supports bounded server-function compilation, file-route `server` handlers, and opt-in environment-specific function transforms. Opt-in React Start Flight provides a separately verified RSC path. Ordinary React Start also has opt-in route-component splitting and matched-route preloads. These are limited subsets, not general Start or RSC compatibility; see the [support gates](../../../docs/FRAMEWORK_PARITY.md#tanstack-support-gates), [Flight coverage](../../../docs/FRAMEWORK_PARITY.md#react-server-components), and [configuration](../../../docs/CONFIGURATION.md#tanstack-start-server-handlers-and-middleware) for the exact boundaries. Custom plugin adapters and Vite/Rsbuild configuration are not supported. The build rejects known unsupported syntax and server-only browser imports. Keep private code out of shared route loaders and loader output.

The [CLI prerender test](./native.test.ts) builds a scratch copy of this app with [explicit prerender paths](../../../docs/CONFIGURATION.md#tanstack-start-prerendering), then checks the static home page, a post rendered with loader data, and its emitted browser asset.
