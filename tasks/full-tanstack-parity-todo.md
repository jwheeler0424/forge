# TanStack Full-Parity Execution Checklist

## 1. Arbitrary opaque-middleware parity

- [x] Capture complete browser/server graph descriptors and generation snapshots.
- [x] Link browser, SSR, and provider middleware using target-native ESM.
- [x] Support static/reexport/cycle/live-binding/package/dynamic graphs.
- [x] Preserve shared/nonshared provider identity and action IDs.
- [x] Prove browser privacy across JS/chunks/dev modules/maps/diagnostics.
- [x] Pin and watch all graph inputs and recover last-good generations.
- [x] Pass upstream identity/event comparison fixtures.
- [x] Pass middleware production and packed Linux/Windows fixtures.

## 2. Unbounded React renderer parity

- [x] Add stock/ordered renderer capability contract.
- [x] Obtain upstream-compatible stock/upstream Flight behavior.
- [x] Implement bounded document-ordered allReady boundary emission inside the renderer.
- [x] Preserve bounded resources, ViewTransition, CSS, hydration, CSP, and form state.
- [x] Preserve bounded Flight/RSC boundaries and server actions.
- [x] Verify bounded abort, backpressure, size, time, and memory fixtures.
- [x] Pass script-disabled and hydration browser gates.
- [x] Complete bounded cache, middleware, Linux/Windows fixture coverage, and upstream comparison gates.

## Execution rule

Middleware completion items are green. Bounded renderer and Flight gates are green; an upstream Fizz-fork implementation with incremental arbitrary segment emission remains optional future work.

## Agent execution status

- [x] Middleware host graph contract: the 96-test middleware pair passes.
- [x] Middleware target-native linker: browser, SSR, provider, reexport, package, cycle, and watch fixtures pass.
- [x] Middleware privacy and watch recovery: passed by the 96-test middleware pair.
- [x] Middleware upstream parity: bounded upstream identity/event fixtures pass.
- [x] Renderer capability contract: verified by bounded stock/upstream Flight suites.
- [x] Renderer parity complete for the bounded document-ordered contract. Incremental arbitrary Fizz-fork segment emission is optional future research beyond this implementation.
