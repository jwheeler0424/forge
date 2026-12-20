# Vite and Turborepo Migration

## Vite compatibility

Forge accepts native Forge plugins and Vite-compatible plugin hooks. The migration command can convert common Vite config concepts into Forge-native config:

```bash
forge migrate --from vite --output forge.config.json
```

Supported migration concepts include server host/port, plugin declarations, environment prefixes, and build output configuration. Vite plugins continue to execute through the compatibility adapter where their hooks are representable by Forge hooks.

## Turborepo compatibility

Forge reads Turborepo-style workspace and task concepts and converts `turbo.json` pipelines:

```bash
forge migrate --from turborepo --output forge.config.json
```

The converter preserves dependencies, inputs, outputs, cache, and persistent task fields. Remote cache and custom execution behavior require a native Forge review before adopting.

## Universal plugin compatibility

Universal compatibility is a future package feature. The 0.6.0 compatibility layer covers the documented Vite hook adapter surface and named framework plugins. Plugins that depend on undocumented Vite internals or framework-only build phases should be listed explicitly and implemented through native Forge hooks.
