# CSS Engine: Overview

**Owns:** CSS parsing, graph, CSS Modules, framework and preprocessor contracts, validation, ordering, splitting, delivery manifest.
**Depends on:** system, graph, assets (`url()`); Lightning CSS is the planned tool-time semantic backend, subject to Phase 0 qualification and dependency approval (D-016), not installed.
**Adapters:** `css-tailwind`, `css-sass`, `css-postcss` (Less follows the preprocessor contract).
**Surface:** config `css`, `forge css check|analyze`.
**Key decisions:** D-015, D-016, D-017, D-018.
**Diagnostics:** `FORGE_CSS_*`.

Forge retains its lossless tree, graph, cascade and extension contracts. Sass defaults to the application's Dart Sass peer; an optional `grass` adapter would require separate consent and evidence (D-017).

See [CONCEPT](./CONCEPT.md), [ARCHITECTURE](./ARCHITECTURE.md), [PLAN](./PLAN.md).
