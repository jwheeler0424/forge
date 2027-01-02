# Dev Engine: Overview

**Owns:** dev server, pre-bundling, HMR, module runner, watch, overlay, proxy.
**Depends on:** system, plugin, graph, compiler, css, assets; executes `AppPlan`.
**Command:** `forge dev` (`--open`, `--host`, `--port`, `--https`, `--force`).
**Key decisions:** D-012, D-014.
**Diagnostics:** `FORGE_DEV_*`.

See [CONCEPT](./CONCEPT.md), [ARCHITECTURE](./ARCHITECTURE.md), [PLAN](./PLAN.md).
