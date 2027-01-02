# Vite: Architecture Study and Parity Matrix

Sources: Vite guide (environment API, plugin API, HMR API, dependency pre-bundling, Why Vite), the Vite 8 announcement, Rolldown plugin API docs, and `packages/vite/src/node/server/hmr.ts` on `main`. Verify behavior against a pinned release before writing each conformance test.

## How Vite works

### Toolchain
Vite 8 (March 2026) replaced the esbuild (dev) and Rollup (build) split with Rolldown for both, Oxc for parsing, transforming, and minifying, and Lightning CSS for CSS minification. The stated motive: two pipelines and two plugin systems caused inconsistencies. **Lesson for Forge:** one transform pipeline serves dev and build.

### Dev server
- Application source is served as native ESM and transformed on request, so startup cost does not grow with application size.
- Dependencies are pre-bundled to convert CommonJS/UMD to ESM and to collapse many-file packages into one request. The cache is keyed on lockfile, patches, relevant config, and `NODE_ENV`; responses are served `immutable` with a version query.
- Linked workspace packages are treated as source.
- A *plugin container* runs Rolldown's build hooks (`resolveId`, `load`, `transform`) per request, so plugins behave alike in dev and build. `moduleParsed` and output hooks do not run in dev.
- A *module graph* per environment records importers, accepted HMR dependencies, and accepted exports.
- An experimental *full bundle mode* targets the request waterfall of very large apps.

### Environment API (release candidate)
`client` and `ssr` exist by default; users and frameworks add more (`edge`, `rsc`, workerd). Each has its own resolve conditions, dependency optimization, build options, plugin instance context, and dev runtime with a *module runner* that fetches transformed modules.

### HMR
`propagateUpdate` walks from the changed module toward importers:

1. A module whose imports were never analyzed was never loaded: stop.
2. A self-accepting module is a boundary.
3. A partially accepting module (`acceptedHmrExports`) is a boundary; propagation continues to importers that use other bindings.
4. An importer that accepts this dependency is a boundary.
5. A module with no importers and no acceptance is a dead end: full reload.
6. Boundaries inside import cycles are flagged, because execution order cannot be recovered.

Config, config dependencies, and env files restart the server. Client API: `accept`, `dispose`, `prune`, `data`, `invalidate`, `on`/`off`/`send`. `accept(` is detected lexically. An `invalidate` that cycles back forces a reload.

### Plugin API
Rolldown/Rollup hooks plus `config`, `configResolved`, `configureServer`, `configurePreviewServer`, `closeServer`, `closePreviewServer`, `transformIndexHtml`, `handleHotUpdate`/`hotUpdate`; `enforce`, `apply`, hook filters, `\0` virtual IDs, `this.environment`, `emitFile`, and output metadata (`importedCss`, `importedAssets`). **Lesson:** hook filters exist to cut Rust-to-JS call overhead; Forge requires them from day one.

## Parity matrix

Level: **R** required for 1.0, **L** later, **N** not planned. Owner is the engine folder.

| Capability                                                                 | Level        | Owner                   |
| -------------------------------------------------------------------------- | ------------ | ----------------------- |
| On-demand ESM dev server, dependency pre-bundling                          | R            | dev                     |
| HTML entries, multi-page, HTML transforms                                  | R            | assets, dev             |
| HMR client API including `prune`, `invalidate`, custom events              | R            | dev                     |
| React Fast Refresh                                                         | R            | react                   |
| Vue/Solid HMR                                                              | R (Phase 12) | vue, solid              |
| Error overlay, browser log forwarding                                      | R            | dev                     |
| TS/JSX, decorators, `tsconfig` paths, JSON named imports                   | R            | compiler, graph         |
| Resolve alias, conditions, dedupe, external/noExternal                     | R            | graph                   |
| CSS import, CSS Modules, PostCSS, preprocessors, CSS code splitting        | R            | css                     |
| Assets: `?url`, `?raw`, `?inline`, public dir, inline limit                | R            | assets                  |
| Workers (`?worker`), WebAssembly                                           | R            | assets                  |
| `import.meta.glob`, dynamic import variables                               | R            | compiler                |
| `import.meta.env`, modes, `.env` files, `define`                           | R            | system, compiler        |
| `base`, `server.proxy`, HTTPS, CORS, allowed hosts, `fs` allow list        | R            | dev                     |
| Production build, chunking control, module preload, manifest, SSR manifest | R            | build                   |
| Library mode with declarations                                             | R            | build                   |
| Preview server                                                             | R            | build                   |
| SSR dev runtime, multiple environments                                     | R            | dev, render             |
| Minify, source maps, license collection, bundle analysis                   | R            | build                   |
| Programmatic JS API                                                        | R            | system                  |
| Vitest-style testing                                                       | R            | quality                 |
| Vite plugin compatibility (documented subset)                              | L            | adapter (`compat-vite`) |
| Full bundle dev mode                                                       | L            | dev                     |
| Module federation                                                          | L            | build                   |
| Rollup/Rolldown output-hook fidelity, `moduleParsed`                       | N            | —                       |

## Where Forge can do better

- One graph shared by dev, build, routing, CSS, and task hashing.
- Boundary enforcement (server code reaching the client) as a core graph rule, not a per-framework plugin.
- Route and CSS analysis as engines, so frameworks do not each rebuild them.
- Task orchestration and app build in one cache.
