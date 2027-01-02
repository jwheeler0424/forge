# Tasks Engine: Overview

**Owns:** workspace and task graphs, hashing, scheduling, artifact cache, remote cache, filters, watch, prune.
**Depends on:** system; optional input reports from build and graph.
**Commands:** `forge run|watch|prune|why|cache`.
**Adapters:** `cache-s3`, toolchains.
**Key decisions:** D-027, D-028, D-030.
**Diagnostics:** `FORGE_TSK_*`.

See [CONCEPT](./CONCEPT.md), [ARCHITECTURE](./ARCHITECTURE.md), [PLAN](./PLAN.md).
