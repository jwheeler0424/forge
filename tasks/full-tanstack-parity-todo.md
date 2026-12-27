# TanStack Full-Parity Execution Checklist

## 1. Arbitrary opaque-middleware parity

- [ ] Capture complete browser/server graph descriptors and generation snapshots.
- [ ] Link browser, SSR, and provider middleware using target-native ESM.
- [ ] Support static/reexport/cycle/live-binding/package/dynamic graphs.
- [ ] Preserve shared/nonshared provider identity and action IDs.
- [ ] Prove browser privacy across JS/chunks/dev modules/maps/diagnostics.
- [ ] Pin and watch all graph inputs and recover last-good generations.
- [ ] Pass upstream identity/event comparison fixtures.
- [ ] Pass production and packed Linux/Windows gates.

## 2. Unbounded React renderer parity

- [ ] Add stock/ordered renderer capability contract.
- [ ] Obtain upstream API or maintained compatible fork.
- [ ] Implement ordered boundary emission inside the renderer.
- [ ] Preserve resources, ViewTransition, CSS, hydration, CSP, and form state.
- [ ] Preserve Flight/RSC boundaries and server actions.
- [ ] Enforce abort, backpressure, size, time, and memory limits.
- [ ] Pass script-disabled and hydration browser gates.
- [ ] Pass cache, middleware, packed Linux/Windows, and upstream comparison gates.

## Execution rule

Do not start or mark renderer work complete until every middleware completion item is green.

## Agent execution status

- [ ] Middleware host graph contract: in progress; native opaque barrel positive fixture passes, remaining package/reexport/negative suites fail and require work.
- [ ] Middleware target-native linker: in progress; native projected browser entry and shared provider lowering exist for one tested barrel slice.
- [ ] Middleware privacy and watch recovery: in progress.
- [ ] Middleware upstream parity: pending.
- [ ] Renderer capability contract: blocked by middleware completion.
- [ ] Renderer ordered implementation: blocked by middleware completion.
