# Compiler Engine: Overview

**Owns:** parse, semantic analysis, transforms, declarative passes, module facts, source maps, minify, declarations.
**Depends on:** `forge-base`, `oxc`.
**Consumers:** graph (facts), plugin pipeline, routing, render, build.
**Surface:** `kernel.compile`, `PassSpec`, `ModuleFacts`.
**Key decisions:** D-004, D-005, D-006, D-019.
**Diagnostics:** `FORGE_CMP_*`.

See [CONCEPT](./CONCEPT.md), [ARCHITECTURE](./ARCHITECTURE.md), [PLAN](./PLAN.md).
