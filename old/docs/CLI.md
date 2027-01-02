# CLI Reference

## Command Shape

```text
forge <command> [options]
```

## Installation

```bash
bunx forge --version
bun add @designersimage/forge
bun add -g @designersimage/forge
bunx github:jwheeler0424/forge --version
```

## `--config`

```bash
forge dev --config ./forge.config.ts
forge build --config ./config/forge.json
forge graph --config ./forge.config.json
```

An explicit config path anchors project-root-relative build and run paths to the config directory.

## `--version`

```bash
forge --version
forge -v
```

## `--help`

```bash
forge --help
forge -h
```

## `forge dev`

Runs `frameworkScripts.dev` when set. Otherwise, serves a native Fetch handler configured with `server.entry` or browser output built from `server.html` over HTTP/1.1. Without an entry, the command exits with an error instead of serving a placeholder page.

The native server exposes `/_hmr` for WebSocket connections. Browser builds publish update or error events after edits and retain the last successful output if a rebuild fails. Forge does not yet inject a browser refresh client or reload native Fetch entry modules. A delegated framework dev server manages its own HMR.

## `forge build`

Runs `frameworkScripts.build` when set. Otherwise, bundles a browser-only `server.html` entry or builds the configured topology service entrypoints and emits topology output.

```bash
forge build
forge build --config forge.config.ts
```

If no topology services are configured, the CLI reports:

```text
No build entrypoints found in topology configuration
```

## `forge start`

Runs `frameworkScripts.start` when set. Otherwise, starts `dist/monolith.js` or `dist/index.js`, whichever exists first.

```bash
forge start
```

## `forge run <task>`

```bash
forge run build
forge run test
forge run dev
```

Behavior:

- Discovers root workspaces
- Reads package scripts
- Skips packages without the requested script while preserving order through their dependencies
- Executes task dependencies in topological order
- Runs package scripts in package directories
- Uses content-addressed cache for cacheable tasks
- Fails on the first task process with a non-zero exit code

## `forge check`

```bash
forge check
```

Uses TypeScript 7 snapshot APIs when available and falls back to `bun --check`.

## `forge graph`

```bash
forge graph
```

Prints workspace package names in topological order.

## `forge migrate`

```bash
forge migrate --from vite --output forge.config.json
forge migrate --from turborepo --output forge.config.json
```

Vite conversion reads:

- `vite.config.json`
- `vite.config.ts`
- `vite.config.mts`
- `vite.config.js`
- `vite.config.mjs`

Turborepo conversion reads `turbo.json`.

## Exit Codes

- `0`: success
- `1`: invalid arguments, missing config/file, build/task failure, migration failure, or unknown command
