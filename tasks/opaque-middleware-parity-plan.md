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

## Execution assignment

- Agent A: Host graph capture and generation snapshots in `src/plugins/tanstack-start-build.ts` and `src/plugins/tanstack-start-middleware.ts`.
- Agent B: Graph protocol and target-native lowering in `crates/forge-start-compiler/` and `src/plugins/tanstack-start-rust.ts`.
- Agent C: Privacy, HMR, rebuild, and upstream identity fixtures in `examples/tanstack-start/native-multi-action-middleware.test.ts` and `native-imported-middleware.test.ts`.
- Agent D: Independent review of graph framing, source leaks, ESM identity, and fail-closed diagnostics.

## Execution checkpoints

1. Target graph descriptor and snapshot tests pass.
2. Browser/SSR/provider linker entries pass isolated build tests.
3. Arbitrary ESM comparison fixture passes against pinned upstream.
4. Privacy artifact and source-map scan passes.
5. Dev change/delete/rename/failed-build recovery passes.
6. Production and packed Linux/Windows gates pass.
7. Documentation removes arbitrary opaque graphs from unsupported status.
