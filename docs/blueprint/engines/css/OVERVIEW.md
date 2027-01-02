# CSS Engine: Overview

**Owns:** CSS parsing, graph, CSS Modules, framework and preprocessor contracts, validation, ordering, splitting, delivery manifest.
**Depends on:** system, graph, assets (`url()`), Bun CSS via `CssProcessor`.
**Adapters:** `css-tailwind`, `css-sass`, `css-postcss` (Less follows the preprocessor contract).
**Surface:** config `css`, `forge css check|analyze`.
**Key decisions:** D-015, D-016, D-017, D-018.
**Diagnostics:** `FORGE_CSS_*`.

See [CONCEPT](./CONCEPT.md), [ARCHITECTURE](./ARCHITECTURE.md), [PLAN](./PLAN.md).
