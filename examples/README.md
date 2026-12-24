# Forge Framework Examples

Each framework should have a self-contained app with its own dependency manifest, lockfile, and conformance suite. Install dependencies from the example directory, not from Forge's root. The [TanStack Router example](./tanstack-router/README.md) passes its native build and real-runtime checks. The [TanStack Start example](./tanstack-start/README.md) exercises Forge's native build and runtime; its verified support is bounded by the fixtures and gates in the matrix. Neither a fixture nor an unrun app alone counts as general framework support.

See the [framework compatibility matrix](../docs/FRAMEWORK_PARITY.md) and [testing requirements](../docs/TESTING.md#framework-testing).
