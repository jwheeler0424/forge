# System Engine: Overview

**Owns:** CLI, config, env, diagnostics, tracing, safe file system, content store, processes, kernel loading.
**Depends on:** Bun only. Rust side is `forge-base`.
**Used by:** every engine.

| Surface      | Items                                                               |
| ------------ | ------------------------------------------------------------------- |
| Commands     | `doctor`, `config`, `why`, `cache`, `create`, `--version`, `--help` |
| Global flags | `--config`, `--mode`, `--cwd`, `--json`, `--trace`, `--verbose`     |
| Public API   | `defineConfig`, `createForge`, `Context`, `Diagnostic`              |
| Diagnostics  | `FORGE_SYS_*`                                                       |

**Key decisions:** D-005, D-006, D-026, D-027, D-030.
**Done when:** the same project yields identical resolved config and action keys on all platforms, and no other engine touches the file system except through `SafePath`.

See [CONCEPT](./CONCEPT.md), [ARCHITECTURE](./ARCHITECTURE.md), [PLAN](./PLAN.md).
