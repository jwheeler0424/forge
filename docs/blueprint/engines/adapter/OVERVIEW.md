# Adapter Engine: Overview

**Owns:** capability contracts, registry, detection, peer checks, conformance kits.
**Depends on:** system, plugin.
**Public API:** `defineAdapter`, `AppPlan`, contract types, `conformance()`.
**Packaging:** `@designersimage/forge-<name>`, no `dependencies`, framework packages as `peerDependencies`.
**Key decisions:** D-008, D-023.
**Diagnostics:** `FORGE_ADP_*`.

See [CONCEPT](./CONCEPT.md), [ARCHITECTURE](./ARCHITECTURE.md), [PLAN](./PLAN.md).
