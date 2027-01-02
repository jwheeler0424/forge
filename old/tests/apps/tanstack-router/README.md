# TanStack Router on Forge

This React example follows TanStack's [basic file-based example](https://github.com/TanStack/router/tree/main/examples/react/basic-file-based), with Forge handling HTML builds and route-tree generation. It includes a home route, a parameterized route with a loader and not-found state, and a pathless dashboard layout with a lazy reports page. It does not demonstrate generated route typing or full Router parity.

Install and run from this example directory. Dependencies and the lockfile are local to the example; the commands use the Forge checkout, not a global CLI.

```bash
bun install --frozen-lockfile
bun run dev
bun run build
bun run test:conformance
```

Conformance bundles the real example and exercises the Router runtime using memory history. It checks direct matches and loader data, distinguishes the post loader's not-found result from a URL that only matches the root route, and navigates to a missing post and back on the same Router instance. It also checks that a Forge production build with splitting enabled reaches the reports component by dynamic import, without including it in the initial module graph. The plain CLI `build` command does not currently enable splitting for this HTML entry.

Run the standalone browser regression from this directory with Bun 1.5+ and an installed Chrome, Chromium, or Edge browser that Bun can detect:

```bash
bun --no-install test ./browser-conformance.spec.ts
```

It starts the Forge dev CLI, loads and reloads `/posts/first`, clicks through the post and not-found states, goes Back, and navigates to reports. Additional fixtures exercise changes to a virtual route configuration and additions, edits, and deletions in physical mounts outside the primary route directory. Mounts outside the project root currently fail this watch regression: the dev server only watches the project root.

To smoke-test Forge separately, open [the Forge dev server](http://127.0.0.1:4102/posts/first) directly and reload, then click **Missing post** and use Back. Click **Home**, then **Reports**. In the network panel, check that the post and reports link clicks do not request new documents.
