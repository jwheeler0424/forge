# Vite and Turborepo Migration

## Vite

```bash
forge migrate --from vite --output forge.config.json
```

The converter reads `vite.config.json` first, then TypeScript/JavaScript/MJS config candidates.

Converted concepts:

- Server host
- Server port
- HTTPS/TLS presence
- Plugin declarations
- Environment prefixes
- Build output metadata

Vite plugins are retained in the output and adapted through the plugin host. Exact plugin internals are not converted unless a Forge adapter exists.

## Turborepo

```bash
forge migrate --from turborepo --output forge.config.json
```

The converter reads `turbo.json` and maps:

- `dependsOn`
- `inputs`
- `outputs`
- `cache`
- `persistent`

Example:

```json
{
  "pipeline": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    }
  }
}
```

Becomes:

```json
{
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"],
      "cache": true
    }
  }
}
```

## Recommended Migration Sequence

1. Convert configuration.
2. Review workspace package names and scripts.
3. Add topology services.
4. Add hot-swap overrides.
5. Add boundary declarations.
6. Run `forge graph`.
7. Run `forge run build`.
8. Run `forge build`.
9. Run framework and E2E fixtures.

## Compatibility Boundaries

Migration support does not imply exact parity for:

- undocumented Vite plugin internals
- framework-specific bundler phases
- remote cache providers
- framework-only middleware internals
- deployment-specific wire protocols

Those surfaces require native Forge adapters and integration tests.
