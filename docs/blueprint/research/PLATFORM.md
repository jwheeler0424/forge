# Platform and Ecosystem Study

## Bun 1.5

| Capability                                                  | Forge use                                          | Limit that matters                                     |
| ----------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------ |
| `Bun.serve` (HTTP/1.1, 2, 3, WebSocket)                     | Dev, preview, generated servers                    | Production mode unless `development` is set            |
| `Bun.build`                                                 | Reference for experiments only; not Forge's linker | Plugin hooks do not provide a complete linker contract |
| Native bundler plugins (`onBeforeParse`)                    | Reference only                                     | Runs before parse only                                 |
| CSS transpiler                                              | Reference for differential evaluation              | No CSS AST or visitor API in the docs                  |
| `Bun.spawn`, PTY, IPC                                       | Task execution                                     |                                                        |
| `Bun.Glob`, `Bun.file`, `Bun.Archive`, zstd, `CryptoHasher` | Inputs, cache                                      |                                                        |
| `Bun.semver`, `Bun.YAML`, `Bun.TOML`, `JSONC`               | Lockfiles, manifests, migration                    |                                                        |
| `S3Client`                                                  | Cache storage adapter                              |                                                        |
| `Bun.ModuleGraph`                                           | Candidate server-module reloading                  | Experimental; not a sandbox                            |
| `bun test`/`check`/`lint`/`fmt`                             | Quality engine                                     | Project scripts with the same name shadow the command  |
| Fullstack HTML dev server                                   | Not used (D-012)                                   | Docs: SSR not built in, work in progress               |

## Oxc

`oxc` 0.165.1 offers arena AST, parser, semantic analysis, CFG, transformer (TypeScript, JSX, React Refresh, decorators, lowering, define, inject), React Compiler, codegen, mangler, minifier, and isolated declarations. `oxc_resolver` 11 implements Node ESM/CJS resolution with `exports`, conditions, aliases, and `tsconfig` paths. Oxlint and Oxfmt back `bun lint`/`fmt` equivalents; `tsrs` is a Rust TypeScript port that reached a stable release in December 2026.

## CSS ecosystem

- [Lightning CSS `1.0.0-alpha.72`](https://docs.rs/crate/lightningcss/1.0.0-alpha.72): planned Rust semantic backend for parsing, target lowering, CSS Modules, minification, maps and visitors, gated by Phase 0 qualification (D-016), not an installed dependency. Its normalized AST cannot replace Forge's lossless tree; Forge retains graph, cascade, contracts and custom rules. The [parser options](https://docs.rs/lightningcss/1.0.0-alpha.72/lightningcss/stylesheet/struct.ParserOptions.html) say recovery can ignore invalid rules and declarations; preserve them or diagnose, never silently drop them. [Dependency analysis](https://docs.rs/lightningcss/1.0.0-alpha.72/lightningcss/dependencies/index.html) rewrites references and can remove imports; its [import record](https://docs.rs/lightningcss/1.0.0-alpha.72/lightningcss/dependencies/struct.ImportDependency.html) carries supports and media but no layer, so reconcile it and placeholders with Forge's ordered, layer-aware occurrences. Qualify unknown/custom rules, composed maps, [targets](https://docs.rs/lightningcss/1.0.0-alpha.72/lightningcss/targets/struct.Targets.html) and [CSS Modules options](https://docs.rs/lightningcss/1.0.0-alpha.72/lightningcss/css_modules/struct.Config.html).
- Lightning would be a Forge tool-time dependency, not an app dependency or browser runtime. Its [manifest](https://docs.rs/crate/lightningcss/1.0.0-alpha.72/source/Cargo.toml.orig) declares MPL-2.0: review distribution and modification obligations and all resolved transitive licenses. [Defaults](https://docs.rs/crate/lightningcss/1.0.0-alpha.72/features) include `bundler`, `nodejs` and `sourcemap`; disable defaults and verify a minimal explicit feature set, considering `sourcemap` for maps and `visitor` only if needed. The alpha API, actual features, artifact size, performance and conformance remain unverified; separate approval is required before adding it.
- [`grass` `0.13.4`](https://docs.rs/crate/grass/0.13.4): MIT-licensed Rust Sass compiler whose documented API exposes string/path compilation and filesystem hooks. Its README reports gaps in advanced `@use`/`@forward`, targets Dart Sass 1.54.3 and describes an imperfect historical spec run; those are not Forge measurements. The default remains the application's Dart Sass `sass` peer (D-017), whose [JS API](https://sass-lang.com/documentation/js-api/) supports custom importers and functions. `grass` is at most an optional restricted adapter after separate consent, pinned differential evidence, extension and map strategy, and transitive license review; it is not a substitute for the peer by default. Its [default features](https://docs.rs/crate/grass/0.13.4/source/Cargo.toml.orig) include CLI and random support, so any future optional integration must verify its own minimal features and semantics.
- Tailwind CSS 4: CSS-first configuration (`@import`, `@theme`, `@source`, `@utility`, `@variant`, `@custom-variant`, `@apply`, `@reference`, `--alpha()`, `--spacing()`), plain-text candidate scanning that respects `.gitignore`, and legacy `@config`/`@plugin` that execute JavaScript. **Consequence:** full parity requires a JavaScript execution path, even with a native generator.

## Routing frameworks

|            | TanStack Router                                             | React Router (v8 docs)                            | Express 5                                        | Hono                             |
| ---------- | ----------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------ | -------------------------------- |
| Definition | File conventions or code; generated `routeTree.gen.ts`      | `app/routes.ts` config; optional file routes      | Imperative registration                          | Imperative, composable instances |
| Params     | `$id`, `$` splat, optional `{-$id}`                         | `:id`, `?` optional, `*`                          | `:id`, `*name`, `{optional}` (path-to-regexp v8) | `:id`, `:id?`, `:id{regex}`, `*` |
| Precedence | Ranked: index, static, dynamic, splat                       | Ranked by specificity                             | Registration order                               | Registration order               |
| Execution  | Nested matches with `beforeLoad` chain and parallel loaders | Nested middleware onion, parallel loaders/actions | Linear `next()` chain, error handlers            | Onion composition                |
| Types      | Generated declaration augmentation                          | Generated `+types/*`                              | From path literals                               | From chained builder             |

Nuances the dialects must encode:
- React Router runs no middleware for unmatched (404) or unsupported-method (405) requests, and server functions in RSC mode are not protected by route middleware.
- Express 5 removed `?` and bare `*`, captures wildcards as arrays, and omits unmatched params.
- Hono picks among RegExp, Trie, Linear, and Pattern routers; observable order is registration order.
