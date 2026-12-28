# Arbitrary Opaque-Middleware Parity Plan

## Objective

Support arbitrary TanStack Start middleware graphs without compiler reconstruction of opaque JavaScript, while preserving target isolation, ESM identity, initialization order, SSR/provider behavior, HMR rebuilds, and browser privacy.

## Definition of complete

- A browser and server target can execute the same middleware graph contract without Forge evaluating or rewriting opaque middleware JavaScript.
- Static imports, reexports, package exports, browser mappings, dynamic imports, cycles, mutable bindings, nested arrays, duplicate references, getters, and side-effect order work as authored in each target.
- Browser bundles and source maps contain no server-only module source, private exports, or private import graphs.
- SSR, browser RPC, and provider initialization observe the same middleware identity and action-ID contract as pinned upstream.
- Dev and production rebuilds handle target graph changes, missing files, package changes, cycles, failed builds, last-good state, and stale watch removal.

## Architecture decisions

- Opaque JavaScript is never serialized or flattened by the Rust compiler.
- Browser and server middleware graphs are supplied by target-specific real module resolution and linker execution.
- A public browser implementation is the explicit server-privacy boundary. Server-only imports are not guessed or inferred.
- The compiler emits stable action callers/providers and imports target-resolved middleware leaves; the linker owns ESM graph construction.
- Shared providers are a host/provider artifact, not a compiler flattening of middleware objects.
- Unsupported graph shapes fail at build/rebuild time with actionable diagnostics before application code executes.

## Phase 1: Host graph contract

### Task 1.1: Capture complete target graph

Acceptance:
- Browser and server resolution record every static import, reexport, package export, conditional export, browser mapping, and transitive module.
- Cycles, duplicate imports, missing targets, and outside-boundary escapes are diagnosed deterministically.
- Graph snapshots include canonical identity, source bytes, syntax, resolution edges, package manifests, and build/peer versions.

Verification:
- Unit tests for static/reexport/dynamic/cycle/duplicate/missing/escape graphs.
- Integration test with app-local and package middleware.

### Task 1.2: Pin generation snapshots

Acceptance:
- Browser and server bundles use source and resolution snapshots from the same generation.
- File changes after validation cannot change an already-published generation.
- Delete/rename/recreate cases invalidate or retain last-good behavior by policy.

Verification:
- Change, delete, rename, atomic-save, and rapid-race tests.
- No stale module or watch remains after rebuild.

## Phase 2: Target-aware middleware linker

### Task 2.1: Add target-specific middleware entry artifacts

Acceptance:
- Browser entry imports only the browser middleware graph.
- SSR entry imports the original server graph.
- Provider entry imports server middleware and validators.
- Graph construction remains native ESM, preserving initialization order and identity.

Verification:
- Bun build succeeds for browser, SSR, and provider targets.
- SSR/browser/provider identity assertions match pinned upstream.

### Task 2.2: Preserve arbitrary ESM semantics

Acceptance:
- Live bindings, mutable exports, getters, sparse arrays, nested arrays, duplicate references, cyclic imports, side-effect order, and package exports execute unchanged in each target.
- No copied AST or source concatenation is used for graph semantics.

Verification:
- Upstream-vs-Forge event log comparison.
- Browser RPC and SSR/provider handler comparison.
- Cyclic and side-effect graph fixture.

### Task 2.3: Shared provider identity

Acceptance:
- Shared multi-action modules use one canonical provider only when upstream identity requires it.
- Multiple actions retain stable IDs and middleware construction order.
- Divergent provider identity stays target-correct instead of being deduplicated incorrectly.

Verification:
- Shared/nonshared provider fixtures.
- Action named `options`.
- SSR/browser RPC.
- Provider re-export and reload tests.

## Phase 3: Privacy and isolation

### Task 3.1: Browser artifact scan

Acceptance:
- Browser JS, chunks, source maps, dev virtual modules, and diagnostics contain no server-only source or private export names.
- Server-only module imports fail before browser publication.

Verification:
- Sentinel source scan for JS, CSS, maps, chunks, virtual modules, and sourcemaps.
- Rebuild recovery tests.

### Task 3.2: Public target contract

Acceptance:
- Application authors can declare an explicit browser implementation for a server-private module graph through package/browser mappings or equivalent target contract.
- Missing browser implementation rejects the build instead of guessing.
- The contract is versioned and documented.

Verification:
- Browser/server mapping fixture.
- Missing/ambiguous/escaped target fixtures.

## Phase 4: Dynamic and opaque graphs

### Task 4.1: Dynamic imports and runtime selection

Acceptance:
- Dynamic imports in middleware execute only in their declared target.
- Browser dynamic imports resolve to browser-approved leaves.
- Server dynamic imports retain server context and identity.
- Unsupported computed resolution fails before execution.

Verification:
- Static and dynamic package import fixtures.
- Browser/server target comparison.

### Task 4.2: Arbitrary reexports and cycles

Acceptance:
- Named and namespace reexports preserve the original module graph.
- Ambiguous, duplicated, and private reexports are rejected or resolved exactly as upstream.
- Cycles retain ESM initialization semantics.

Verification:
- Cycle fixtures.
- Barrel/reexport fixtures.
- Private reexport and ambiguous star fixture.

## Phase 5: Dev and production rollout

### Task 5.1: Watch and recovery

Acceptance:
- Watch graph includes all browser, server, package, and manifest inputs.
- Failed builds retain last-good generation.
- Missing/reintroduced targets recover correctly.
- Stale watches and unrelated siblings are removed.

Verification:
- Atomic save, delete, rename, rollback, and failed build fixtures.
- Dev browser/HMR and full reload cases.

### Task 5.2: Production and packed parity

Acceptance:
- Production artifacts boot through existing Start server entry.
- Browser/SSR/provider assets are generation-consistent.
- Packed Linux/Windows fixtures pass.

Verification:
- Rust suite.
- Middleware browser/dev/prod suites.
- Packed-package smoke and peer isolation.

## Completion gate

Opaque middleware parity is complete only when arbitrary graphs are exercised by real browser and server modules, the browser graph contains no private source, upstream identity is matched, and dev/production/rebuild behavior passes the full suite. Static or semantic reconstruction must not remain the supporting mechanism.

## Measured baseline and ordered implementation slices

Current full-suite red baseline: **77 passing / 19 failing** across `native-multi-action-middleware.test.ts` and `native-imported-middleware.test.ts`.

### Slice 1: Mapped selector parity

- Failures: both mapped boolean selector directions, mapped selector rebuild, dev rebuild bare browser mapping, and reexported browser-mapped native graph projection.
- Fix one canonical target-specific resolution record: selector proof, browser value, server value, canonical leaf, and source snapshot.
- Validate browser and server graphs independently without source-text reconstruction.
- Stop when the five mapped-selector/reexport/rebuild cases are green.

### Slice 2: Imported graph and reexport parity

- Failures: unresolved cyclic reexports and mutable middleware.
- Fix binding-aware reexport traversal and cycle/ambiguity detection in the host and Rust graph validators.
- Stop when import/reexport/cycle/mutable isolated cases are green.

### Slice 3: Dynamic and runtime fail-close parity

- Failures: imported `createRequire`, top-level side effects, runtime module loads, and constructor literals.
- Centralize runtime-import and side-effect rejection before lowering or application execution.
- Stop when these cases reject with stable diagnostics and zero reads/events.

### Slice 4: Shared provider and ESM identity

- Failures: shared provider dynamic module loads, pinned constructor literals, and cyclic/noncyclic shared dynamic providers.
- Use the Rust provider share predicate only for structurally shared middleware declarations.
- Preserve provider exports and action IDs through browser/SSR/provider frames.
- Stop when both cyclic and noncyclic provider cases match pinned behavior.

### Slice 5: Watch and last-good rebuilds

- Failures: bare browser selector rebuild and mapped selector snapshot rebuild.
- Build the watch set from the canonical browser/server graph union and package manifests.
- Preserve last-good state and remove stale watches after successful or failed generations.
- Stop when change/delete/rename/failed-build recovery cases are green.

### Slice 6: Full release gate

- Run 164 Rust compiler tests, both 96-case middleware suites, `bun --check`, packed/peer gates if available, and privacy scans.
- Update parity documentation only after all executable gates are green.

## Implementation sequence

1. Baseline and measured red cluster.
2. Mapped selector resolution/snapshot/linker slice.
3. Reexport/cycle/mutable graph slice.
4. Dynamic/runtime/side-effect fail-close slice.
5. Shared provider identity slice.
6. Watch/recovery slice.
7. Full Rust, Bun, privacy, packed, and documentation gates.

## Execution assignment

- Agent A: Restore baseline and own the target graph snapshot model in `src/plugins/tanstack-start-build.ts` and `src/plugins/tanstack-start-middleware.ts`.
- Agent B: Own target-native Rust lowering and remove opaque graph reconstruction from `crates/forge-start-compiler/` and `src/plugins/tanstack-start-rust.ts`.
- Agent C: Add upstream identity, privacy, rebuild, and final Bun suite gates in `examples/tanstack-start/native-multi-action-middleware.test.ts` and `native-imported-middleware.test.ts`.
- Agent D: Independently review graph framing, source leaks, ESM identity, and diagnostics after every two slices.

## Execution checkpoints

1. Restore the known pre-regression middleware fallback and prove the baseline suite has no new uncommitted host logic.
2. Target graph descriptor and snapshot tests pass.
3. Browser/SSR/provider linker entries pass isolated build tests.
4. Arbitrary ESM comparison fixture passes against pinned upstream.
5. Privacy artifact and source-map scan passes.
6. Dev change/delete/rename/failed-build recovery passes.
7. Production and packed Linux/Windows gates pass.
8. The complete 96-test middleware pair passes or a genuinely unsupported edge is removed from the arbitrary-parity definition.
9. Documentation removes arbitrary opaque graphs from unsupported status.

## Baseline and rollback

- Before implementation, record `git diff`, changed host lines, and the passing 53/96 result in a session note.
- Restore only speculative middleware fallback additions; preserve existing tests and user changes.
- Never use source text scans as a substitute for target resolution or graph proofs.
- Roll back to the baseline when a change increases or changes failures across both middleware suites.

## Build protocol

Use a dedicated graph artifact for each build generation:

```text
browserTargetGraph:
  root, importer, specifier, resolvedFile, exportName,
  canonicalSourceSnapshot, sourceMap, resolvedDependencies, watchInputs

serverTargetGraph:
  root, importer, specifier, resolvedFile, exportName,
  canonicalSourceSnapshot, sourceMap, resolvedDependencies, watchInputs

providerGraph:
  actionModule, serverGraph, providerExport, actionIds
```

## Implementation algorithm

1. Resolve browser and server middleware imports independently with Bun target conditions.
2. Snapshot both resolved graphs before any lowering or bundle publication.
3. For browser and SSR/provider targets, emit a real virtual module entry that reexports the resolved middleware object; do not copy or flatten middleware callbacks.
4. Let Rust emit action callers/providers only. Rust receives target-resolved leaf IDs, not opaque source text.
5. Link browser and server graphs independently with Bun native ESM.
6. Register canonical provider identity after target graph snapshots are stable.
7. Publish only after browser, SSR, and provider artifacts prove their graph snapshots and privacy scans.

## Execution tasks

### Task M1: Baseline restoration

Acceptance:
- No placeholder, synthetic, or speculative imported-middleware lowering remains.
- Existing ordinary, imported, selector, and shared dynamic tests execute unchanged.
- Baseline suite result is recorded before the next edit.

### Task M2: One graph resolver

Acceptance:
- One resolution API returns browser/server target graphs.
- One graph snapshot is used for resolution, watch, bundle, and server map.
- Package browser exports and app-local external sources use the same protocol.

### Task M3: Native virtual middleware entries

Acceptance:
- Browser virtual entry reexports browser middleware object only.
- SSR/provider entries retain server middleware object and server callbacks.
- No AST callback stripping or source concatenation remains.

### Task M4: Provider identity

Acceptance:
- Shared/nonshared provider decisions match pinned upstream fixtures.
- Action IDs and provider reexports remain stable across rebuilds.
- Cross-target identity differences are not flattened.

### Task M5: Privacy and watch graph

Acceptance:
- Browser assets/maps/dev modules contain no server sentinels.
- Server files/manifests/exports are watched and invalidate stale generations.
- Failed builds retain last good; delete/rename/recreate recover predictably.

### Task M6: Arbitrary opaque graph coverage

Acceptance:
- Reexports, cycles, mutable live bindings, nested arrays, duplicate refs, package conditions, dynamic literal imports, and side-effect graphs pass upstream comparison.
- Opaque loader, reentry, outside-boundary, and missing browser target graphs reject before execution.

### Task M7: Release gates

Acceptance:
- 164 Rust tests pass.
- 96 Bun middleware tests pass.
- Packed Linux/Windows and peer isolation gates pass.
- Docs remove arbitrary opaque middleware from unsupported status.
