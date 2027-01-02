# Graph Engine: Overview

**Owns:** resolution, per-environment module graphs, boundaries, invalidation, queries.
**Depends on:** system, compiler facts, `oxc_resolver`.
**Consumers:** dev (HMR), build (entries and closure), css, assets, render, tasks (exact inputs).
**Surface:** `graph.crawl`, `graph.update`, `graph.why`, `BoundaryRule`, `forge why`, `forge graph`.
**Key decisions:** D-013.
**Diagnostics:** `FORGE_GRF_*`.

See [CONCEPT](./CONCEPT.md), [ARCHITECTURE](./ARCHITECTURE.md), [PLAN](./PLAN.md).
