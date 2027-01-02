# Build Engine: Concept

## Purpose
Turn the graph and application plan into optimized, verifiable, deployable artifacts.

## Principles
- Reproducible: same inputs give the same bytes, with no absolute paths or timestamps.
- Atomic: output appears complete or not at all.
- Every output is listed in a manifest; `preview` and `start` read the manifest and never guess file names.
- Verify before publishing: boundaries, privacy, missing assets, size budgets.

## Scope
Application builds across environments, library builds with declarations, code splitting, preload, minify, source maps, manifests, preview, executables, deploy adapters and analysis. Build publishes products for topology to consume; topology owns cross-release composition and activation.

## Non-goals
A hosting service. Byte compatibility with Vite output. Module federation in 1.0.
