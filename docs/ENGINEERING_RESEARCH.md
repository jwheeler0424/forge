# Engineering Research: Forge v1

## Runtime contract

- The implementation targets Bun 1.5.0+; the local environment reports Bun 1.5.0.
- The package should have no runtime `dependencies`. TypeScript support is an optional peer dependency at `>=7.1.0`.
- Bun 1.5 runs TypeScript directly, but `bun test` and `bun build` do not replace type checking. Use `bun test --check`, `bun --check`, and `Bun.build({ check: true })` where required.
- `bun-types` belongs in `devDependencies`, not runtime dependencies, and should match the installed Bun release.

Sources:

- [Bun 1.5 Migration and TypeScript](https://bun.com/docs/typescript-6)
- [Bun Test Runner](https://bun.com/docs/test)
- [Bun Check](https://bun.com/docs/runtime/check)
- [Bun Package Management](https://bun.com/docs/pm/cli/install)

## Server and hot reload foundation

- `Bun.serve()` provides HTTP/1.1, experimental HTTP/2, and native WebSockets.
- HTTP/2 and HTTP/1.1 can share routes and handlers, but WebSocket upgrades only work on HTTP/1.1. The dev server must keep HTTP/1.1 enabled whenever HMR WebSockets are required.
- `server.stop()`, `server.stop(true)`, `server.reload()`, `server.pendingRequests`, and `server.pendingWebSockets` provide lifecycle primitives for graceful restarts and route hot swapping.
- HMR WebSocket upgrades must validate `Origin` against an allowlist. The same-origin policy does not protect WebSocket handshakes, and Bun does not reject cross-origin handshakes automatically.

Sources:

- [Bun.serve HTTP/2 and lifecycle](https://bun.com/docs/runtime/http/server)
- [Bun WebSockets](https://bun.com/docs/runtime/http/websockets)

## Bundling and topology foundation

- `Bun.build()` can bundle for Bun, browser, or Node targets and returns entry, chunk, asset, declaration, and AOT-source artifacts.
- The JavaScript API supports in-memory `files`, virtual modules, and bundler plugins. These are suitable foundations for the later hot-swap and virtual route registries.
- Library builds can generate JavaScript and declarations; standalone builds can compile executables and can use AOT in Bun 1.5.1+ runtime tooling, but AOT remains experimental.
- Development builds must set `development: true` explicitly. Production behavior should be independent of `NODE_ENV`.

Sources:

- [Bun Bundler](https://bun.com/docs/bundler)
- [Bun Library and Declaration Builds](https://bun.com/docs/compiler/libraries)
- [Bun Executables](https://bun.com/docs/compiler/executables)

## Phase 0 implementation decisions

1. Implement the package at the repository root, with `bin/forge.ts` and `src/index.ts` as the public entry boundaries.
2. Use a small zero-dependency argument dispatcher first; do not add a CLI framework in Phase 0.
3. Use `Bun.Semver` or an internal exact check for the runtime floor rather than adding a dependency.
4. Use `bun:test` for unit tests and `bun test --check` for the package gate.
5. Treat framework-specific logic and remote cache protocol types as later-phase work. Keep Phase 0 limited to toolchain bootstrap and CLI plumbing.

## Risks to carry forward

- Vite compatibility is adapter behavior, not a runtime dependency.
- HTTP/2 support is experimental in Bun 1.5 and must not accidentally disable WebSocket HMR.
- Full hot-swap correctness is more difficult than rebundling: generation ownership, drain behavior, and stale handlers need explicit state machines.
- Reachability-based restart classification can produce false negatives if graph edges or dynamically resolved imports are incomplete. The implementation should default conservatively to restart unless hot-swap safety is established.
- AOT compilation is experimental and should have a reproducible fallback to JavaScript bundles.
