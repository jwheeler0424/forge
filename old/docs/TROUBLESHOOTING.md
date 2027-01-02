# Troubleshooting

## No build entrypoints

Configure `topology.services`:

```ts
services: {
  app: {
    workspace: ".",
    entry: "src/index.ts",
    transport: "in-process",
  },
}
```

## No built entrypoint

Run `forge build` and confirm `dist/monolith.js` or `dist/index.js` exists.

## HMR origin forbidden

Pass exact allowed origins:

```ts
allowedOrigins: ["http://127.0.0.1:5173"]
```

## HMR WebSocket on HTTP/2

The current dev server is HTTP/1.1. WebSocket HMR requires HTTP/1.1.

## Cache restores wrong files

- Use package-relative output patterns
- Verify input content hashes
- Delete stale cache keys
- Set `cache: false` for persistent/dev tasks

## Task cycle

Check `dependsOn` for circular package/task IDs.

## Unknown dependency

Verify package names and scripts in workspace package manifests.

## Cross-boundary import

Server/client bleed throws `BoundaryViolationError`. Inspect directives and `.server.*`/`.client.*` imports.

## TypeScript peer unavailable

Forge falls back to `bun --check`.

## Vite plugin private context

Documented Vite hooks are adapted. Undocumented Vite internals require native Forge hooks or a dedicated adapter.

## GitHub bunx 404

Verify public visibility and credentials:

```bash
git ls-remote origin HEAD
```

A private repository tarball API may require authentication. A published npm package provides the most stable public CLI install route.
