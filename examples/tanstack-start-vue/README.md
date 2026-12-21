# Vue TanStack Start runtime fixture

This standalone fixture pins Vue Start, Vue Router, and Vue. It uses render functions rather than Vue single-file components.

```sh
bun install --frozen-lockfile
bun test
bun run build
bun run start
```

Forge builds the published Vue Start runtime using its built-in virtual modules and production manifest. The tests cover production SSR, CSS assets, the CLI, generated file routes, Chrome hydration, and client-side navigation. The separate runtime compatibility test also checks that a missing manifest fails the build.

The fixture uses render functions, not Vue single-file components. Vue server functions, Rust route transforms, and the React compiler are not supported. The build does not delegate to Vite or Rsbuild.