# Dev Engine: Architecture

## Request routing
`Host` check → internal endpoints (`/@forge/*`) → proxy → plugin middleware → public files → graph modules and assets → server entry (SSR/API) → SPA fallback for HTML requests only.

## Module serving
Import specifiers are rewritten to URLs. Source modules use `ETag` from the content hash; pre-bundled dependencies use a version query and `immutable`.

## Dependency pre-bundling
Scan entries for bare imports, build with Bun.build to ESM with splitting so shared modules stay singletons, and add named-export facades for CommonJS. Keyed by lockfile, patches, dependency manifests, relevant config, and mode. A newly discovered dependency triggers one re-optimization and a reload, with the dependency named. Linked workspace packages are source.

## HMR
Server walk follows [Vite's boundary rules](../../research/VITE.md#hmr). Protocol (versioned):

```ts
type HmrMessage =
  | { t: "hello"; protocol: 1; generation: number }
  | { t: "update"; generation: number; updates: Update[] }
  | { t: "prune"; ids: string[] }
  | { t: "reload"; reason: string }
  | { t: "error"; diagnostics: Diagnostic[] }
  | { t: "custom"; event: string; data: unknown };
```

Client implements `import.meta.hot`: `accept`, `dispose`, `prune`, `data`, `invalidate`, `on`, `off`, `send`. On reconnect, a generation mismatch reloads. CSS swaps after the new sheet loads.

## Server environments (D-014)
A runner child requests modules over IPC and evaluates them with `__forge_import__`, preserving live bindings, cycles, and top-level await. Invalidation clears the changed module and its importers up to an accepting boundary. Restart the runner when: a module with open resources is invalidated without `dispose`, memory exceeds a ceiling, config or env changes, or the dialect requires it. Restarts are cheap because the host keeps the graph and caches.

## Watching
Watch the graph's files plus config globs rather than the whole tree. Events are batched, then confirmed by content hash, which handles atomic saves, renames, and duplicate events. Falls back to polling when configured.

## Security
`Host` allow list (localhost by default), Origin check and random session token for the socket, filesystem allow list, CORS off by default, LAN exposure only with an explicit flag and a warning. The overlay renders messages as text, never HTML.

## Errors
Stacks are source-mapped; the overlay shows code frame, plugin, and chain; the same diagnostic goes to the terminal.
