# Platform and Ecosystem Study

## Bun 1.5

| Capability                                                  | Forge use                                     | Limit that matters                                                                                                 |
| ----------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `Bun.serve` (HTTP/1.1, 2, 3, WebSocket)                     | Dev, preview, generated servers               | Production mode unless `development` is set                                                                        |
| `Bun.build`                                                 | Linker, dependency pre-bundle, CSS processing | Plugin hooks are `onStart`, `onResolve`, `onLoad`, `onBeforeParse`, `onEnd`, `onDispose`; no chunk-rendering hooks |
| Native bundler plugins (`onBeforeParse`)                    | Possible parse-time fast path                 | Runs before parse only                                                                                             |
| CSS transpiler                                              | Lowering, prefixing, modules, minify          | No CSS AST or visitor API in the docs                                                                              |
| `Bun.spawn`, PTY, IPC                                       | Task execution                                |                                                                                                                    |
| `Bun.Glob`, `Bun.file`, `Bun.Archive`, zstd, `CryptoHasher` | Inputs, cache                                 |                                                                                                                    |
| `Bun.semver`, `Bun.YAML`, `Bun.TOML`, `JSONC`               | Lockfiles, manifests, migration               |                                                                                                                    |
| `S3Client`                                                  | Cache storage adapter                         |                                                                                                                    |
| `Bun.ModuleGraph`                                           | Candidate server-module reloading             | Experimental; not a sandbox                                                                                        |
| `bun test`/`check`/`lint`/`fmt`                             | Quality engine                                | Project scripts with the same name shadow the command                                                              |
| Fullstack HTML dev server                                   | Not used (D-012)                              | Docs: SSR not built in, work in progress                                                                           |

## Oxc

`oxc` 0.165.1 offers arena AST, parser, semantic analysis, CFG, transformer (TypeScript, JSX, React Refresh, decorators, lowering, define, inject), React Compiler, codegen, mangler, minifier, and isolated declarations. `oxc_resolver` 11 implements Node ESM/CJS resolution with `exports`, conditions, aliases, and `tsconfig` paths. Oxlint and Oxfmt back `bun lint`/`fmt` equivalents; `tsrs` is a Rust TypeScript port that reached a stable release in December 2026.

## CSS ecosystem

- Lightning CSS (Rust crate, `1.0.0-alpha`): parser, transforms, minifier, visitor. Not taken as a dependency (D-016).
- `grass`: Rust Sass compiler. Not taken (D-017).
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
