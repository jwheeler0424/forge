# Full TanStack, Vite, and Workspace Parity Plan

## Objective

Advance Forge from bounded fixture parity to a defensible replacement for TanStack Start, Vite-compatible tooling, and Turborepo-style monorepo execution.

## Current verified baseline

- TanStack Start: 290 tests pass.
- Middleware: 96 tests pass.
- TanStack Flight/RSC: 420 tests pass.
- Rust compiler: 35 tests pass.
- TypeScript: no errors across 361 files.

## Scope boundaries

- Arbitrary upstream React internals are not exposed publicly by React 19.3.1.
- Forge's `ordered` renderer mode uses `stream.allReady` and only publishes the resolved document representation.
- A maintained React/Fizz fork is optional future work for incremental arbitrary boundary emission; it is not required for bounded document-ordered parity.

## P0: Vite lifecycle parity

1. Invoke `buildStart` before the build graph is resolved.
2. Invoke `configResolved` after merged config is final.
3. Invoke `generateBundle` with real Bun output metadata.
4. Invoke `writeBundle` after outputs are written.
5. Invoke `transformIndexHtml` for HTML entry builds.
6. Invoke `buildEnd`/`closeBundle` when the build path exits or fails.
7. Preserve plugin phase and hook ordering.

Acceptance:
- Hook order is deterministic.
- Hooks receive real output paths and bundle metadata.
- Write/watch/build failures invoke failure hooks once.
- Vite-style output objects/maps remain supported in transforms.

## P0: Dev and HMR parity

1. Expose browser and server dev lifecycle APIs.
2. Implement real `handleHotUpdate` dispatch.
3. Watch add/change/delete/rename/atomic-save transitions.
4. Preserve a stable last-good generation.
5. Reconnect browser HMR clients and invalidate stale modules.
6. Support framework refresh adapters already proven for TanStack.

Acceptance:
- A changed React/Vue/Solid module updates or reloads with the appropriate mode.
- Deleted/renamed modules invalidate and recover.
- Browser clients reconnect after server restart.
- Native Fetch entry modules and virtual modules are reloadable.

## P0: Workspace CLI parity

1. Add `--filter`, `--since`, `--affected`, `--dry-run`, `--parallel`, and `--watch` to `forge run`.
2. Use `planWorkspaceTasks` rather than reconstructing the graph in CLI code.
3. Include `peerDependencies`, `optionalDependencies`, workspace package versions, lockfiles, and git changes in graph and affected decisions.
4. Add persistent task readiness/cancellation.
5. Add concise JSON output for automation.

Acceptance:
- Filters select package IDs, names, globs, dependencies, and dependents.
- Affected and since queries use Git and lockfile/package graph state.
- Dry-run prints exact ordered execution.
- Watch reruns affected tasks and stops on Ctrl-C.

## P0: Cache parity

1. Add an archive format with binary-safe output restoration.
2. Include platform, architecture, Bun, lockfile, plugin, script, and tool metadata in cache keys.
3. Implement remote cache HTTP/S3-compatible interfaces.
4. Support auth, signed URLs, timeout, retry, integrity, and provenance metadata.
5. Separate local and remote restore/save policy.

Acceptance:
- Text and binary assets restore identically.
- Permissions/symlinks/metadata are preserved or rejected explicitly.
- Same key never restores across incompatible platform/tool versions.
- Remote cache restore/save works without a local cache miss.

## P1: TanStack completeness

1. Remove remaining arbitrary graph fail-close labels in tests and docs only after executable proofs exist.
2. Add full route config matrices: layouts, pathless routes, optional params, catchalls, search, loaders, beforeLoad, pending/error/not-found, and route groups.
3. Extend server-function discovery to constrained real-world package/workspace graphs.
4. Expand environment functions and route handlers beyond app-owned proof subsets.
5. Expand CSS/asset/HMR/SFC/preprocessor coverage.
6. Add prerender route discovery and collision-safe atomic publication.

Acceptance:
- Real TanStack Start example apps run from their unmodified upstream source with only explicit unsupported features documented.
- All route/API combinations in the supported matrix have executable tests.
- Prerender and dev behavior match upstream pinned fixtures.

## P1: RSC/Flight completeness

1. Complete provider ownership and direct import guards.
2. Expand action capture support only where type and runtime bounds are proven.
3. Preserve nonce, resource, CSP, cache, 304, and abort semantics across live and prerender streams.
4. Add real nested/sibling boundary, external resource, remote image, and ViewTransition fixtures.
5. Add slow-reader, timeout, memory, and cleanup lifecycle tests.

Acceptance:
- 420-plus Flight suites remain green.
- New ordered mode passes nested/sibling boundary, resources, CSP, and script-disabled forms.
- Cancellation cleans renderer, RSC, loader, and request state once.

## P1: Vite compatibility

1. Implement more Vite hooks and plugin context APIs.
2. Preserve virtual modules, source maps, chunks, metadata, and transform objects.
3. Implement configureServer, HMR clients, module graph invalidation, and dev middleware.
4. Implement public assets, proxy, aliases, SSR, worker, CSS, and environment APIs.
5. Maintain a pinned upstream plugin corpus for compatibility testing.

Acceptance:
- Documented Vite plugin fixtures pass real build and dev flows.
- Third-party plugins are tested against a pinned upstream plugin corpus.
- Unsupported plugin internals fail with explicit diagnostics, not silent success.

## P1: Turborepo replacement

1. Implement workspace discovery for all package dependency fields and lockfiles.
2. Implement filters, affected packages, git range, task graph dry-run, and JSON automation.
3. Implement persistent tasks and watch graphs.
4. Implement binary-safe local cache and remote cache drivers.
5. Implement release topology/containers with atomic publication and rollback.

Acceptance:
- A multi-package repo can run, build, watch, cache, and graph-filter through Forge commands.
- Remote cache restores exact artifacts across a supported platform matrix.
- Persistent tasks are supervised and cancelled.
- Migration produces executable equivalent configuration for supported Turbo/Vite fields.

## P2: Platform matrix

1. Run Linux and Windows packed-browser suites.
2. Run Chrome, Firefox, and WebKit where supported.
3. Run isolated package managers and lockfiles.
4. Run real Docker and standalone release topology tests.
5. Run upstream React/TanStack/RSC pinned comparison matrices.

Acceptance:
- Linux/Windows byte and browser semantics match pinned upstream fixtures.
- Packed CLI works in clean installed apps.
- No host-root, symlink, line-ending, or absolute-path cache leak remains.

## Verification gates

- All existing Start, middleware, Flight, Vite migration, and CLI tests remain green.
- 290 Start tests, 96 middleware tests, 420 Flight tests, and Rust suites remain green.
- New full-platform suite reports pass/fail by capability, not one aggregate claim.
- Update documentation only after executable gates pass.
