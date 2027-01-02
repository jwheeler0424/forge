# Build Engine: Overview

**Owns:** linking, chunking, application manifests, atomic publish, preview, libraries and build artifact contracts. Deployment composition is proposed under the separate [topology engine](../topology/OVERVIEW.md); target adapters consume qualified products.
**Depends on:** system, plugin, graph, compiler, css, assets; executes `AppPlan`.
**Commands:** `forge build` (`--analyze`, `--sourcemap`), `forge preview`, `forge start`.
**Adapters:** `deploy-docker`, `deploy-standalone`.
**Key decisions:** D-011.
**Diagnostics:** `FORGE_BLD_*`.

See [CONCEPT](./CONCEPT.md), [ARCHITECTURE](./ARCHITECTURE.md), [PLAN](./PLAN.md).
