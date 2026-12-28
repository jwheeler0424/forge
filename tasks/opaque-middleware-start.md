# Execute Arbitrary Opaque-Middleware Parity

Status: active, before renderer work.

## Implementation status

- [x] M1 Baseline restoration — recorded 53/96 passing baseline and retained existing host behavior as the rollback point.
- [ ] M2 One graph resolver — active: package/reexport/conditional/browser and server resolution.
- [ ] M3 Native virtual middleware entries — active: reexport/package watch and target-native lowering.
- [ ] M4 Provider identity — not started.
- [ ] M5 Privacy and watch graph — not started.
- [ ] M6 Arbitrary opaque graph coverage — not started.
- [ ] M7 Release gates — not started.

## Slice 1: Real target graphs

- [ ] Build browser and server target graphs with canonical IDs, source snapshots, resolutions, package manifests, and peer versions.
- [ ] Use linker-native ESM for browser, SSR, and provider modules.
- [ ] Preserve static imports, reexports, cycles, live bindings, package exports, and initialization order.
- [ ] Reject ambiguous/missing targets, unbounded loaders, reentry, outside-boundary escapes, and private browser imports.

Verification:
- [ ] Reexport and cycle fixtures.
- [ ] Mutable/live-binding fixture.
- [ ] Package/browser export fixture.
- [ ] Browser/server/provider event-log comparison.

## Slice 2: Shared providers and dynamic graphs

- [ ] Preserve shared provider identity only where upstream requires it.
- [ ] Preserve separate providers where upstream requires distinct identity.
- [ ] Support dynamic imports as target-specific graph leaves.
- [ ] Retain action IDs and middleware construction order.

Verification:
- [ ] Shared and nonshared provider fixtures.
- [ ] Action named `options`.
- [ ] SSR/browser RPC fixture.
- [ ] Dynamic selector/import fixture.

## Slice 3: Privacy and HMR

- [ ] Scan browser JS, chunks, dev modules, source maps, assets, and diagnostics for server-only sentinels.
- [ ] Pin snapshots into each generation.
- [ ] Watch all browser/server/package/manifest inputs.
- [ ] Preserve last-good dev generation and remove stale watches.

Verification:
- [ ] Private sentinel scan.
- [ ] Change/delete/rename/atomic-save/failed-build fixtures.
- [ ] Dev browser and production bundle fixtures.

## Completion gate

- [ ] Arbitrary opaque graph fixture passes browser, SSR, provider, rebuild, and privacy gates — current suite baseline is 53/96, not complete.
- [ ] 164 Rust tests remain green.
- [ ] Existing middleware suites remain green.
- [ ] Full middleware suites pass in production and dev.
- [ ] Docs no longer describe arbitrary opaque graphs as fail-closed.
