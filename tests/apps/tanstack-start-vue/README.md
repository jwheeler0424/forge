# Vue TanStack Start runtime fixture

This standalone fixture pins Vue Start, Vue Router, and Vue. The example app uses render functions; the runtime tests also exercise Vue single-file components (SFCs).

```sh
bun install --frozen-lockfile
bun test
bun run build
bun run start
```

Forge builds the published Vue Start runtime using its built-in virtual modules and production manifest. The tests cover production SSR, CSS assets, the CLI, generated file routes, Chrome hydration, and client-side navigation. The separate runtime compatibility test also checks that a missing manifest fails the build.

The SFC companion test covers a route defined in `index.ts` with an `index.component.vue` companion, app-local external JS/TS scripts, HTML templates, and CSS styles, plus scoped CSS and default and named CSS modules. Start links the compiled CSS assets in the SSR response. Start-specific transforms still belong in supported standalone modules, not inside SFC scripts or their external script blocks. The build does not delegate to Vite or Rsbuild.