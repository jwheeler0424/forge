# Forge Framework Examples

Each framework should have a self-contained app with its own dependency manifest, lockfile, and conformance suite. Install dependencies from the example directory, not from Forge's root. The [TanStack Router example](./tanstack-router/README.md) passes its native build and real-runtime checks. [TanStack Start](./tanstack-start/README.md) has an isolated install but remains a compiler fixture until Forge can build and run it. Neither a fixture nor an unrun app counts as support.

See the [framework compatibility matrix](../docs/FRAMEWORK_PARITY.md) and [testing requirements](../docs/TESTING.md#framework-testing).
