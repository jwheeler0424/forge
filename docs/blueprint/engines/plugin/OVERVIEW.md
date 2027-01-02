# Plugin Engine: Overview

**Owns:** hook contract, ordering, filters, virtual modules, emission, fingerprints.
**Depends on:** system, graph (resolve), compiler (pipeline host).
**Public API:** `definePlugin`, `Plugin`, `PluginContext`, `forge plugins`.
**Hooks:** `config`, `configResolved`, `start`, `resolve`, `load`, `transform`, `html`, `devServer`, `hotUpdate`, `bundle`, `end`, `dispose`.
**Key decisions:** D-023, D-024, D-025.
**Diagnostics:** `FORGE_PLG_*`.

See [CONCEPT](./CONCEPT.md), [ARCHITECTURE](./ARCHITECTURE.md), [PLAN](./PLAN.md).
