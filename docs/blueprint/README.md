# Forge Blueprint

The from-the-ground-up blueprint for an independent Bun-native, Rust-powered toolchain integrating development, compilation, tasks and deployment. Vite and Turborepo are inspirations and comparative references, not replicas to rebuild or specifications to obey. Forge targets a better, complete application workflow through its own engines and contracts; that objective is not an unmeasured superiority claim. It describes the system to be built; [legacy documentation](../../old/docs/README.md) describes the previous package.

## Reading order

1. [CONCEPT.md](./CONCEPT.md) — why Forge exists and what it is.
2. [OVERVIEW.md](./OVERVIEW.md) — every engine on one page.
3. [ARCHITECTURE.md](./ARCHITECTURE.md) — structure, contracts, data flow, security, budgets.
4. [DECISIONS.md](./DECISIONS.md) — every settled choice, with rejected alternatives and fallbacks.
5. [IMPLEMENTATION_PLAN.md](../../IMPLEMENTATION_PLAN.md) — canonical execution order, task checkboxes, blockers, evidence and release gates. [PLAN.md](./PLAN.md) is the roadmap summary, not a second progress tracker.
6. Research: [current state](./research/CURRENT-STATE.md), [Vite](./research/VITE.md), [Turborepo](./research/TURBOREPO.md), [platform](./research/PLATFORM.md), [development](./research/DEVELOPMENT.md), [graph integration](./research/GRAPH-INTEGRATION.md), [topology](./research/TOPOLOGY.md), and [performance](./research/PERFORMANCE.md).
7. [Shared contracts](./CONTRACTS.md) and the engine specifications below. They are drafts for review, not implemented APIs or evidence of complete parity.
8. [Pre-implementation review](./REVIEW.md) — decisions to confirm and remaining evidence gates.
9. [Capability map](./CAPABILITY-MAP.md), [research agenda](./research/RESEARCH-AGENDA.md), and [migration contract](./engines/system/MIGRATION.md) — traceability and outstanding investigation.

## Engines

Each folder holds `CONCEPT.md` (why and what), `ARCHITECTURE.md` (how), `OVERVIEW.md` (summary), `PLAN.md` (detailed work inventory), and `SPEC.md` (draft contract and acceptance criteria). Engine work IDs are mapped into the root implementation ledger; update progress there only. Decisions own architecture, specs own behavior, and the implementation ledger owns execution status and scheduling.

Specifications: [system](./engines/system/SPEC.md), [plugin](./engines/plugin/SPEC.md), [adapter](./engines/adapter/SPEC.md), [compiler](./engines/compiler/SPEC.md), [graph](./engines/graph/SPEC.md), [CSS](./engines/css/SPEC.md), [assets](./engines/assets/SPEC.md), [routing](./engines/routing/SPEC.md), [render](./engines/render/SPEC.md), [React](./engines/react/SPEC.md), [Vue](./engines/vue/SPEC.md), [Solid](./engines/solid/SPEC.md), [dev](./engines/dev/SPEC.md), [build and linker](./engines/build/SPEC.md), [tasks](./engines/tasks/SPEC.md), [topology](./engines/topology/SPEC.md), [quality](./engines/quality/SPEC.md).

| Layer       | Engines                                                                                                                                                                                            |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Foundation  | [system](./engines/system/OVERVIEW.md)                                                                                                                                                             |
| Extension   | [plugin](./engines/plugin/OVERVIEW.md), [adapter](./engines/adapter/OVERVIEW.md)                                                                                                                   |
| Language    | [compiler](./engines/compiler/OVERVIEW.md), [graph](./engines/graph/OVERVIEW.md), [css](./engines/css/OVERVIEW.md), [assets](./engines/assets/OVERVIEW.md)                                         |
| Application | [routing](./engines/routing/OVERVIEW.md), [render](./engines/render/OVERVIEW.md), [react](./engines/react/OVERVIEW.md), [vue](./engines/vue/OVERVIEW.md), [solid](./engines/solid/OVERVIEW.md)     |
| Delivery    | [dev](./engines/dev/OVERVIEW.md), [build](./engines/build/OVERVIEW.md), [tasks](./engines/tasks/OVERVIEW.md), [topology](./engines/topology/OVERVIEW.md), [quality](./engines/quality/OVERVIEW.md) |
