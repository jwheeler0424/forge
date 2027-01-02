# Forge Blueprint

The from-the-ground-up plan for Forge as a single Bun-native, Rust-powered toolchain that replaces Vite and Turborepo for new projects. It describes the system to be built; [legacy documentation](../../old/docs/README.md) describes the previous package.

## Reading order

1. [CONCEPT.md](./CONCEPT.md) — why Forge exists and what it is.
2. [OVERVIEW.md](./OVERVIEW.md) — every engine on one page.
3. [ARCHITECTURE.md](./ARCHITECTURE.md) — structure, contracts, data flow, security, budgets.
4. [DECISIONS.md](./DECISIONS.md) — every settled choice, with rejected alternatives and fallbacks.
5. [PLAN.md](./PLAN.md) — phases, spikes, exit gates.
6. Research: [current state](./research/CURRENT-STATE.md), [Vite](./research/VITE.md), [Turborepo](./research/TURBOREPO.md), [platform](./research/PLATFORM.md).

## Engines

Each folder holds `CONCEPT.md` (why and what), `ARCHITECTURE.md` (how), `OVERVIEW.md` (summary), and `PLAN.md` (work and gates).

| Layer       | Engines                                                                                                                                                                                        |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Foundation  | [system](./engines/system/OVERVIEW.md)                                                                                                                                                         |
| Extension   | [plugin](./engines/plugin/OVERVIEW.md), [adapter](./engines/adapter/OVERVIEW.md)                                                                                                               |
| Language    | [compiler](./engines/compiler/OVERVIEW.md), [graph](./engines/graph/OVERVIEW.md), [css](./engines/css/OVERVIEW.md), [assets](./engines/assets/OVERVIEW.md)                                     |
| Application | [routing](./engines/routing/OVERVIEW.md), [render](./engines/render/OVERVIEW.md), [react](./engines/react/OVERVIEW.md), [vue](./engines/vue/OVERVIEW.md), [solid](./engines/solid/OVERVIEW.md) |
| Delivery    | [dev](./engines/dev/OVERVIEW.md), [build](./engines/build/OVERVIEW.md), [tasks](./engines/tasks/OVERVIEW.md), [quality](./engines/quality/OVERVIEW.md)                                         |
