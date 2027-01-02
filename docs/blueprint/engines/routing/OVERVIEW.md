# Routing Engine: Overview

**Owns:** route IR, dialect contract, validation, matching, type and tree generation, split and preload plans.
**Depends on:** system, graph, compiler.
**First adapters:** `router-tanstack`, `router-react-router`, then `router-hono`, `router-express`.
**Commands:** `forge routes list|match|check|generate|export`.
**Consumers:** dev (watch and regenerate), build (chunks), render (server entries), css (route styles).
**Key decisions:** D-020, D-021.
**Diagnostics:** `FORGE_RTE_*`.

See [CONCEPT](./CONCEPT.md), [ARCHITECTURE](./ARCHITECTURE.md), [PLAN](./PLAN.md).
