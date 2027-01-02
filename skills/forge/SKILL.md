---
name: forge
description: Use when creating, configuring, building, running, testing, migrating, or troubleshooting a Forge project. Covers Forge 0.7.0 CLI, forge.config formats, plugins, HMR, workspace tasks, caching, topology, deployment, RSC boundaries, and Vite/Turborepo migration.
---

# Forge Project Skill

Use this skill whenever working with `@designersimage/forge` or a project that uses the `forge` CLI.

## Start with the environment

1. Read `package.json`, `bunfig.toml`, `tsconfig.json`, root config, and workspace manifests.
2. Detect the framework and package manager.
3. Load `forge.config.*` or `.config/forge.*` at the project root.
4. Check whether the task is library API work, CLI work, plugin work, HMR/dev-server work, workspace task work, topology/build work, migration, or documentation.

Do not add runtime dependencies to the Forge package. Zero runtime dependencies is a release constraint.

## Implementation modes

### Configuration

Use `loadForgeConfig()` for normal resolution. Precedence is:

1. `--config <path>`
2. Root `forge.config.*`
3. `.config/forge.*`
4. Workspace overrides

Validate with `validateForgeConfig()`. Keep merge behavior deterministic and preserve arrays and nested objects.

### CLI

Known commands:

- `forge dev`
- `forge build`
- `forge start`
- `forge run <task>`
- `forge check`
- `forge graph`
- `forge migrate --from vite|turborepo --output <path>`

Use `mainAsync()` for config-aware commands. Keep `main()` for synchronous version/help/unknown-command behavior.

### Plugin work

Native hooks live on `ForgePlugin`. Vite hooks are adapted automatically. Mixed plugin objects must preserve native and Vite behavior.

Phase order is:

1. `pre`
2. `normal`
3. `post`

Do not assume one Vite plugin hook exactly maps to one native hook. Config, resolve, load, transform, server setup, hot update, bundle, and index HTML hooks have distinct adapters.

### HMR and hot swap

Use `ModuleGraph`, `BoundaryGuard`, `SingletonAnalyzer`, `HotSwapRegistry`, `HmrHub`, and `ForgeDevServer`.

Restart conservatively for:

- Config/environment/package/bunfig changes
- Force-restart patterns
- Singleton/database/pool/socket/native-addon reachability
- Cross-service wire-contract changes

Hot-swap only when graph and boundary checks establish it is safe.

The current dev server is HTTP/1.1 with WebSocket HMR. Do not claim HTTP/2 WebSocket support.

### Workspace tasks

Use `WorkspaceDag` and `WorkspaceTaskRunner`.

A task must define package ownership, dependencies, inputs, outputs, cache policy, and persistent behavior. Cache keys include task, sorted input content hashes, environment, and tool version.

Restore cache outputs relative to the workspace package root.

### Topology

Use `TopologyCompiler` for monolith and microservice entrypoints.

- Monolith: one Bun.serve router
- Microservices: one entry per service plus `topology.manifest.json`
- Docker: Dockerfile and Compose with health checks
- Standalone: Bun compile/AOT CLI paths

Do not hand-wave transport implementations. HTTP/2, RPC, and queue adapters require explicit runtime code and tests.

### Framework work

Use the framework registry and detection module.

Registered frameworks:

- Vite
- TanStack Router
- TanStack Start
- React Router
- Waku
- Next.js
- Vue
- Nuxt
- Svelte
- SvelteKit
- Solid
- SolidStart
- Astro
- Remix
- Angular
- Qwik
- Qwik City
- Preact
- Lit

For RSC frameworks, use `RscPrimitive` and boundary rules for:

- `use client`
- `use server`
- `*.client.*`
- `*.server.*`
- Server Action exports
- Server/client import bleed
- Flight/streaming boundaries

Do not claim framework parity until a real example boots, hot-swaps, rejects boundary bleed, and builds.

### Migration

Use `convertViteConfig()` and `convertTurboJson()`.

Migration support is a configuration converter plus compatibility adapters. It is not a guarantee that every plugin or framework implementation detail is identical.

## Testing

Before completion run:

```bash
bun run test:all
bun run test:unit
bun run test:e2e
bun --check
bun build ./bin/forge.ts --outdir ./dist --target bun
```

The test suite must cover:

- Config formats and precedence
- Plugin native/Vite/mixed hooks
- Module graph and singleton reachability
- HMR HTTP/WebSocket/watch behavior
- Task cycles, dependencies, cache, and output restore
- Monolith and microservice topology
- Migration commands
- Framework examples
- RSC boundaries
- Memory/route scale

## Documentation pointers

- [Getting Started](../../old/docs/GETTING_STARTED.md)
- [Configuration](../../old/docs/CONFIGURATION.md)
- [CLI](../../old/docs/CLI.md)
- [Plugin Authoring](../../old/docs/PLUGIN_AUTHORING.md)
- [HMR](../../old/docs/HMR.md)
- [Tasks and Caching](../../old/docs/TASKS.md)
- [Topology](../../old/docs/TOPOLOGY.md)
- [Framework Parity](../../old/docs/FRAMEWORK_PARITY.md)
- [API Reference](../../old/docs/REFERENCE.md)
- [Troubleshooting](../../old/docs/TROUBLESHOOTING.md)

## Completion criteria

Forge work is complete only when:

- Tests pass
- Type checks pass
- CLI behavior is verified
- Public exports match docs
- README examples match executable behavior
- No placeholder, TODO, or unsupported-claim language remains in the changed implementation
- Release tests use package metadata and no runtime dependencies
