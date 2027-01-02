# Forge Implementation Plan

Status baseline: 2027-01-01. This is the single source of truth for implementation order, work status, blockers, milestone completion and release qualification. It is a living execution ledger, not a claim that the draft APIs or planned product already work.

## Product Mandate

Build an independent, complete Bun-native and Rust/Oxc-powered toolchain connecting development, compilation, production builds, application frameworks, workspace tasks and deployment composition through generic engines and modular adapters. Vite and Turborepo are inspirations, comparative baselines and sources of useful tests, not replicas to rebuild. Forge owns its product interfaces and architecture. Preserve language and integrated-framework semantics, not upstream tool bugs or incidental implementation choices.

"Better" means demonstrated improvements in specified workflows, correctness, explainability, integration or measured performance. "Complete" means the declared end-to-end scope is qualified, including its failure and recovery paths; it does not mean every feature of every reference system. Native support, interoperability and API compatibility are different claims and require separate evidence.

## Authority and Scope

- [Decision register](docs/blueprint/DECISIONS.md) owns architectural decisions and approvals. D-002 governs reference-informed independent design. This plan cannot override a decision or authorize a gated dependency.
- [Shared contracts](docs/blueprint/CONTRACTS.md) and [engine specifications](docs/blueprint/README.md#engines) own behavior and acceptance. They remain drafts until the relevant contract review and executable checks pass.
- This file alone owns progress and scheduling. [Program roadmap](docs/blueprint/PLAN.md) is a summary; engine plans are detailed work inventories, not independent progress ledgers. If their sequencing conflicts, reconcile them here and in the affected document before proceeding.
- [Capability map](docs/blueprint/CAPABILITY-MAP.md) owns stable V01-V20, U01-U16 and T1-T9 traceability. These are selected Forge capability requirements and topology proofs, not blanket upstream equivalence promises. Historical parity wording must be interpreted under D-002.
- [Research agenda](docs/blueprint/research/RESEARCH-AGENDA.md) owns RA-01 through RA-29 questions and deliverables. Research informs implementation; it does not count as passing runtime acceptance.
- This plan includes the entire intended program, not only 1.0. Later work remains visible and incomplete until qualified. Moving or dropping a required capability requires an explicit owner-approved decision and changes to this ledger and its traceability, never relabeling a failure as a pass.

## Non-Negotiables

1. Start fresh. Keep `old/` frozen as reference material; do not modify, repair, delete or use it as production. Independently port selected behavioral tests into new fixtures.
2. Forge owns the Rust/Oxc compiler integration, module graph, linker and chunk planner. Bun is the host and primary production server runtime, not an automatic linker fallback.
3. Keep module, package, task, route and topology graphs distinct. Share immutable evidence without claiming knowledge of arbitrary process inputs. Unknown or unstable inputs disable cache reads and writes.
4. Use generic engines and public plugin/adapter contracts. Initial framework priorities are React Router and TanStack Router, then API routers, full-stack frameworks and RSC. Vite plugin compatibility cannot start before the initial applicable full-stack framework goals pass.
5. Preserve or diagnose unsupported semantics. No silent fallback, invented match, dropped CSS rule or unqualified transport translation. Partial dev snapshots and closed production snapshots are different modes.
6. Follow D-008 through D-010. The D-009 crate allowlist is approved; other runtime dependencies need approval. Evaluation dependencies are isolated from published packages, native/WASM artifacts and application bundles.
7. Lightning CSS is planned but requires S3 qualification, transitive/license review and separate dependency approval. Failed or incomplete S3 blocks CSS-3 and Phase 5 qualification; no automatic substitute. Dart Sass remains the application peer; `grass` is not approved.
8. Never modify environment files or schemas without express consent; never generate or modify database migrations. Do not commit, branch or provision external infrastructure without authorization.
9. Trusted host plugins and config are not sandboxed; in-process timers cannot forcibly stop synchronous code. Bound termination claims by qualified isolation and platform mechanisms.
10. No support, interoperability, superiority, performance or platform claim without the exact qualifying evidence. Missing infrastructure, unavailable commands and skipped tests are blockers, not passes.

## Progress Protocol

The checkboxes below are the canonical completion markers. An unchecked item is incomplete, even if code exists. Status values are `planned`, `active`, `blocked`, `done` and `deferred`. Unless an exception is recorded below, unchecked implementation items are `planned`; dependencies govern eligibility, not implied completion. A checked item is `done` only when its definition of done and all applicable acceptance pass.

Before starting, name the task ID, owner, reviewed contract, dependencies, likely files and focused verification. Each checklist item is a delivery envelope: split it here into stable child IDs as demonstrated by `P01-02a` before coding if it cannot fit one focused, testable session. Child rows need their own dependencies and acceptance; the parent stays unchecked until all children and its integration gate pass. Do not create another competing task-status file.

After each slice, update its checkbox and the evidence ledger in the same change. Record actual commands and nonempty test discovery, source revision or worktree identity, exact versions, OS/architecture, outputs, exclusions and artifacts. Do not invent commands before their fixtures exist. Failed checks keep the item open; a regression reopens the affected task and gate. A phase is complete only when its gate is checked, not when a percentage or code volume looks sufficient.

### Execution-ready slice contract

The next executable tranche is pre-split below. Before expanding another envelope, record child IDs with owner, prerequisites, likely implementation and fixture locations, at most three observable acceptance conditions, and the cheapest focused command. Reuse one deterministic integration fixture across provider boundaries instead of rebuilding a harness in each engine. Complete one public-contract path before broadening its feature matrix; do not predesign every later adapter or optimize without a measured bottleneck.

Read [cross-engine engineering](docs/blueprint/ARCHITECTURE.md#13-cross-engine-engineering-contract) before freezing a consuming interface. Record each decision's chosen encoding/primitive, rejected alternative, unsupported case and executable proof under its task. Exact command availability, ABI versions, limits and deployment guarantees are inputs to qualification, not facts inferred from the plan. The goal is less rediscovery and rework, not a guarantee of a fixed number of sessions.

### Verified Baseline

- [x] BASE-01: Draft blueprint, 17 engine specifications, reference research, research agenda and capability inventory exist. Evidence: linked documents; this is documentation existence, not implementation approval.
- [x] BASE-02: Independent-product mandate and canonical progress ledger documented. Evidence: this file and D-002; documentation validation recorded below.
- [x] BASE-03: Audited fresh code and worktree attribution at HEAD `7f6dc634c17d571c402c03ade949cde8b3cebb5a`: `src/index.ts` is empty and `bin/`, `crates/`, `tests/` and `tasks/` had no fresh implementation. Root package scripts/exports and historical dist artifacts are not fresh acceptance evidence. New work is isolated under `conformance/`; root package/config/lock and `old/` were not repaired or executed.

Implementation has begun with isolated Phase 0 precursors. No complete phase, S1-S5 spike, topology fixture or benchmark is qualified. Strict typechecking of the new evaluation files passes, but cross-engine public contract typechecking remains unverified. Continue Phase 0 review and qualification; runtime dependency approvals and later-phase prerequisites remain binding.

### Exceptions and Blockers

| Item                                 | Status   | Blocker or disposition                                                                          | Required exit                                                                                           |
| ------------------------------------ | -------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| P00-03 / P05-05                      | blocked  | Lightning CSS dependency not separately approved; S3 correctness and license evaluation pending | Qualification report, approval and CSS-3 proof                                                          |
| P13-01                               | deferred | Vite plugin adapter intentionally later                                                         | Initial React Router and TanStack Router applicable full-stack gates plus reviewed compatibility subset |
| P12 and P13 remaining items          | deferred | Later expansion, not initial release completion                                                 | Their dependencies and separate support gates                                                           |
| All external-service/platform checks | planned  | Actual runner, service or infrastructure must be available when checked                         | Explicit provisioning and exact platform evidence; otherwise mark blocked                               |

## Dependency Order

Phase 0 qualification informs Phase 1 foundation; Phases 2 and 3 establish language and extension contracts. Phase 4 task work can proceed independently of Phase 5 development once Phase 3 passes. Phase 5 includes the minimum Forge linker slice needed for pre-bundling; Phase 6 expands it into production builds. Phase 7 precedes Phase 8, then Phase 9, then Phase 10. Phase 11 combines the task and application tracks into release qualification. Quality, security, observability and measurement begin in early phases, not only at release.

Topology contract review can proceed alongside foundational review; executable TOP work waits for its actual build, routing, runtime and asset dependencies. T1-T4 are the initial topology qualification track. T5-T9 and full mixed composition remain explicit later goals; they are not implied by 1.0 or Phase 6. Initial topology support may only be claimed for passing rows, and any 1.0 topology claim must pass the relevant gate below.

## Phase 0: Review and Qualification

Owner: system with build, CSS, dev and quality. Dependencies: BASE-03 for implementation attribution; existing decision approvals for experiments. Scope: [review packet](docs/blueprint/REVIEW.md), [spikes](docs/blueprint/PLAN.md#phase-0-spikes), RA-01 through RA-10, RA-19 and RA-24.

- [ ] P00-01: Review the mandate, required native capabilities, contract ownership, release scopes and platform/version matrix. Name intentional reference differences, compatibility promises and unresolved decisions; inventory reusable legacy cases without altering `old/`.
	- [ ] P00-01a: Toolchain preflight: verify actual Bun/Rust/Oxc/TypeScript versions, required CLI commands, native compiler/linker and browser runners before costly spikes; record unavailable candidates as blockers rather than silently changing D-006.
	- [ ] P00-01b: Review source registration, transport ownership, canonical identity/key encodings, compiler occurrence relocation and public contract/runtime dependency graphs; assign each unresolved choice to the earliest consuming child.
	- [ ] P00-01c: Record the initial mandatory topology tuple scope and target provider candidates before topology implementation. T1-T4 are the planning candidates, not an already approved support claim; any deferral requires an explicit release-scope decision and traceability update.
	- [x] P00-01d: Implement dependency-free local availability precursors with bounded child/output handling, exact observations and explicit unknowns. Preflight and actual Rust edition-2024/MSVC compile/link/run/cleanup pass on Windows x64; full P00-01a tooling/platform qualification remains open.
	- [x] P00-01e: Implement candidate S1 protocol/ownership vectors with exact epochs, indexed outcomes, immutable copies and malformed/sparse input rejection. Codec and strict types pass; no addon, Rust transport, panic or public ABI stability is claimed.
- [ ] P00-02: S1 native boundary proof: 10,000 parallel transforms, panic conversion, cancellation, ownership, shutdown and native Windows MSVC load. Qualify the Node-API path or the D-005 long-lived worker fallback on the declared platforms.
- [ ] P00-03: S3 CSS backend evaluation: lossless-tree boundary, unknown syntax, repeated imports/layers, CSS Modules, maps, target lowering, size and licenses. Record pass/fail and obtain separate approval before adopting Lightning CSS.
- [ ] P00-04: S2 Forge linker proof: ESM/CJS cycles, live bindings, TDZ, star exports, dynamic imports, independent TLA parallelism, side effects, maps and explicit unsupported diagnostics. Compare language semantics against pinned runtimes, not output bytes against Vite.
- [ ] P00-05: S4 Bun runner proof: native evaluation, concurrent imports, externals, errors/maps, invalidation and resource retention. Qualify the runner or document process-restart fallback; experimental ModuleGraph is not assumed.
	- [x] P00-05a: Native ESM/restart precursor compares cycle/live-binding/concurrent-import/TLA-barrier/builtin/local observations and proves failed replacement, old request pins, cancellation/drain and child cleanup on Windows x64. This is a native-import harness, not the transformed production runner.
	- [ ] P00-05b: Extend to transformed module/graph integration, authorized mapped errors, broader interop, measured 1,000-edit retention and declared platform/runtime tuples before qualifying S4.
- [ ] P00-06: S5 React Refresh proof: compatible state retention, incompatible remount/reload and diagnostic behavior in a real browser with a pinned React/Oxc tuple.
- [ ] P00-07: Early narrow official Flight-binding/reference feasibility for the initial frameworks: identify actual peer/version tuples and producer/consumer manifest needs before production manifests freeze. Use an isolated approved evaluation fixture; unavailable or incompatible bindings block their consuming reference contract, not unrelated SPA work. Full RSC qualification stays in Phase 10.
- [ ] G00: Written results and reproducible fixtures exist for every spike; selected paths and blockers are explicit, versions are verified and dependent work cannot bypass a failed gate. Spikes are throwaway evidence, not production implementations.

## Phase 1: Foundation and Verification Harness

Owner: system and quality. Depends: reviewed Phase 0 outcomes applicable to each slice. Detail: [system plan](docs/blueprint/engines/system/PLAN.md), SYS-1 through SYS-9; RA-01, RA-04, RA-05, RA-10, RA-21 through RA-24.

- [ ] P01-01: Establish fresh Cargo/Bun workspace and public boundaries; isolate conformance dependencies and preserve existing user work. Verify forbidden imports and published-package dependency rules (SYS-1, D-010).
- [ ] P01-02: Implement the qualified kernel loader and coarse request/result boundary with version errors, cancellation, panic/error conversion and teardown (SYS-2).
	- [ ] P01-02a: Define and test versioned request/outcome encodings, buffer/handle ownership, indexed batches and negative vectors; depends on P00-01a/b and S1 outcome. Likely homes: kernel boundary and isolated contract fixtures. Acceptance: portable round trip, stale/foreign rejection, mutation isolation.
	- [ ] P01-02b: Implement the selected addon/worker loader against those vectors; depends on P01-02a. Acceptance: actual native load, attributed ABI/transport failures, idempotent teardown after cancellation.
- [ ] P01-03: Implement identities, safe paths, spans, maps and attributed diagnostics with Unicode, UNC, traversal, case and junction tests (SYS-3, SYS-4).
	- [ ] P01-03a: Implement System's immutable source registry for file/virtual/generated and intermediate revisions; depends on P01-02a. Acceptance: exact ID/byte/origin binding, explicit map ancestry, retained lookup and stale/foreign rejection.
	- [ ] P01-03b: Implement path authorization and span/diagnostic conversion against captured sources; depends on P01-03a. Acceptance: platform escape rejection, correct UTF-8/UTF-16 positions, available/sanitized diagnostic sources.
- [ ] P01-04: Implement config discovery, schema, trusted once-per-session evaluation, merge, explanations and environment exposure policy without writing environment files (SYS-5, SYS-6).
	- [ ] P01-04a: Implement deterministic data-only discovery/schema/merge and provenance; depends on P01-03b. Acceptance: precedence vectors, invalid-input diagnostics, no execution for static detection.
	- [ ] P01-04b: Implement trusted once-per-session evaluation, source dependency capture and candidate-session failure behavior; depends on P01-04a and P01-03a. Acceptance: one evaluation including failure, callable closure retention separate from serializable data, private environment exposure rejection without file/schema edits.
- [ ] P01-05: Implement store and supervision slices: concurrent writes, recovery, leases, eviction, descendant cleanup and explicit platform limitations (SYS-7, SYS-8).
	- [ ] P01-05a: Implement cache versus authoritative-state storage, pins, quotas and recovery; depends on P01-03b. Acceptance: corrupt cache miss versus required-state failure, concurrent pin/admission safety, crash recovery preserving prior state.
	- [ ] P01-05b: Implement shared CPU/I/O/transfer/process admission; depends on P01-02b. Acceptance: aggregate item/byte bounds with progress, resident reservation retention, cancelled admission and cleanup without permit leaks.
	- [ ] P01-05c: Implement process supervision against those reservations; depends on P01-05b and P01-03b. Acceptance: launch/exit attribution, supported descendant termination and idempotent drain, explicit incomplete cleanup on unsupported mechanisms.
- [ ] P01-06: Build CLI/API lifecycle, `doctor`, structured redacted events and initial quality/CI harness. Typecheck cross-engine contracts with real imports and negative cases; record benchmark fixture definitions and provisional budgets (SYS-9; QLT-1/5 foundations).
	- [ ] P01-06a: Establish one isolated contract/fixture harness and contract/runtime import-graph checks; depends on P01-02a and P01-03a. Acceptance: actual cross-file types, serialized golden/negative vectors, forbidden dependency failure.
	- [ ] P01-06b: Implement CLI/API open/close, config explanation and redacted events; depends on P01-04/05. Acceptance: valid invocation, attributed failure, cleanup retaining primary errors.
	- [ ] P01-06c: Record correctness-qualified native round-trip and CLI baseline with queue/copy/service time and host/process-tree bytes; depends on P01-06b. No numeric threshold is approved by collecting a baseline.
- [ ] G01: `doctor` and config explanation work; path fuzzing, native load, cross-file contract checks, recovery and process tests pass on the declared Linux/macOS/Windows matrix. No stability claim for unchecked wire formats.

## Phase 2: Compiler and Environment Graph

Owner: compiler and graph. Depends: G01. Detail: [compiler plan](docs/blueprint/engines/compiler/PLAN.md), [graph plan](docs/blueprint/engines/graph/PLAN.md); RA-02 through RA-05, RA-12 and RA-15.

- [ ] P02-01: Implement environment-aware resolution, conditions, externals, aliases, dedupe and binding-aware CJS facts; document supported Bun/Node differences (GRF-1/8, CMP-2; V06/V07).
- [ ] P02-02: Implement captured sources, crawl and immutable partial/closed snapshots, unknown/frontier edges, leases and missing-candidate watches (GRF-2/9).
- [ ] P02-03: Implement TS/JSX, defines, map composition and explicit supported env/glob/import-pattern contracts with negative cases (CMP-1/3; V06/V11/V12).
- [ ] P02-04: Implement incremental invalidation, clean-crawl equivalence, server/client boundaries, package tags and explain/cycle export (GRF-3 through GRF-6; U15).
- [ ] P02-05: Implement proof-driven transforms, compiler reference operations, minification/declarations and runner transform support; independently port relevant legacy tests and fuzz parsing (CMP-4 through CMP-8).
- [ ] P02-06: Implement versioned resolution/input evidence and transform caching; unknown or stale evidence disables reuse and propagates to consumers (GRF-7).
- [ ] P02-07: Minimal host resolve/load/transform bridge and public virtual-module consumer needed by graph/compiler; depends on P01-03a/06a and P02-01/03. This is the early PLG-1/3 slice, not full adapter selection or Phase 3 qualification.
- [ ] P02-08: Integrated contract proof: host source registration -> captured file/virtual graph -> real compiler reference relocation -> small Forge-owned linker fixture -> validated bytes/maps, cancellation and retained read. Depends on P02-02/05/07 and the S2 proof; use the same fixture and versioned vectors on the selected S1 transport. This qualifies only the narrow boundary, not production linking or plugin publication.
- [ ] G02: Property, semantic, source-map/privacy and supported resolution fixtures pass; a broken unvisited dev route remains partial while a closed production traversal diagnoses it. V06/V07/V11/V12 coverage is recorded by subfeature, not prematurely marked complete.

G01 requires the native round-trip/ownership vectors and foundation measurements; G02 additionally requires P02-08's integrated boundary. Count original reads, crossing bytes/copies, resolution/transform work and retained post-drain resources. Disconnected branches must reuse unchanged products while clean-crawl equivalence still passes. Missing or noisy measurements are explicit; they cannot support a peak-performance claim.

## Phase 3: Native Extensions

Owner: plugin and adapter. Depends: G02 and reviewed public contracts. Detail: [plugin plan](docs/blueprint/engines/plugin/PLAN.md), [adapter plan](docs/blueprint/engines/adapter/PLAN.md); RA-05 and RA-21.

- [ ] P03-01: Implement descriptors, versions, cardinality, detection without app execution, peer resolution and application-plan validation (ADP-1 through ADP-4).
- [ ] P03-02: Implement native hooks, ordering, kernel-side filters, virtual modules, watches and map composition (PLG-1 through PLG-3).
- [ ] P03-03: Implement fingerprints, attribution, inspection and cooperative cancellation; demonstrate unsupported forced-termination claims are not made (PLG-4/5).
- [ ] P03-04: Implement sealed emission captures and structured references; validate buffer ownership, IDs, provenance and cancellation before downstream materialization (PLG-7 foundation).
- [ ] P03-05: Provide executed public-consumer examples, two independent adapters, conformance harness and core-purity enforcement (PLG-6, ADP-5/6). VUE-0 may be a compile-only public-contract probe, not full Vue qualification.
- [ ] G03: Public-only plugin/adapter consumers pass native conformance; emission unit contracts pass. Full PLG-7 publication acceptance waits for P06-04. No Vite hook emulation or compatibility claim.

## Phase 4: Workspace Execution and Cache

Owner: tasks with system and graph. Depends: G03; real build-input integration additionally depends on G06. Detail: [tasks plan](docs/blueprint/engines/tasks/PLAN.md); RA-13 through RA-17, RA-21/22.

- [ ] P04-01: Implement workspace/lockfile discovery, task expansion, config inheritance and portable key vectors (TSK-1 through TSK-3; U01-U04/U14).
- [ ] P04-02: Implement strict/loose/pass-through environment contracts and complete captured input reports; refuse cache reads/writes for unproven inputs (TSK-8/11; U02/U03/U07).
- [ ] P04-03: Implement finite/resident scheduling, readiness, companions, interaction, failure/continue modes, signals and redacted logs/trace summaries (TSK-4; U08/U09/U11).
- [ ] P04-04: Implement binary local restore, owned-output validation, staging/locking/recovery and eviction; inject traversal, link escape, resource exhaustion and cancellation failures (TSK-5/6; U05).
- [ ] P04-05: Implement native remote provider, authenticated artifact round trips, tier policies, timeout/offline handling and invalid-entry-as-miss. Qualify the separately selected v8 transport contract without claiming shared cross-tool hits (TSK-7; U06).
- [ ] P04-06: Implement Forge-owned selector/SCM/affected semantics, conservative unknown fallback, watcher coalescing and persistent-task recovery (TSK-9; U10/U12).
- [ ] P04-07: Implement versioned lockfile prune and Docker layout with reparse, frozen install and build proof; config import/migration waits for Phase 11 (TSK-10 prune portion; U13).
- [ ] G04: U01-U15 pass their specified native and explicitly selected compatibility cases with real processes and cache services. U16 is still open; arbitrary task caching and graph-driven build evidence are not implied by this gate.

G04 records key/input preparation, queue wait, lookup, restore, execute and store separately, plus saturated finite/resident capacity and slow-output-consumer behavior. Native provider success does not establish cross-tool shared keys or hits.

## Phase 5: Development, CSS and Assets

Owner: dev, build, CSS and assets. Depends: G03; G00 CSS outcome and dependency approval for CSS adoption. Detail: [dev](docs/blueprint/engines/dev/PLAN.md), [CSS](docs/blueprint/engines/css/PLAN.md), [assets](docs/blueprint/engines/assets/PLAN.md); RA-06/07/09/11/12/17/19/22/23.

- [ ] P05-01: Production-quality minimum Forge linker slice for dependency pre-bundling; React and CJS dependencies, environment identity, late discovery, lockfile/config invalidation and last-good staging (BLD-1 slice, DEV-2; V01).
- [ ] P05-02: Implement secure on-demand HTTP/WebSocket serving, lazy resolution and captured transforms; Host/Origin/filesystem policy, proxy/HTTPS/base and private-byte scans (DEV-1/7; V01/V13).
- [ ] P05-03: Implement native HMR, watcher recovery, error overlay/log forwarding, singleton/SCC URL proof and stale/cancelled update handling (DEV-3/4/5; V03/V05). Initial self/single-dependency subset does not complete V03.
- [ ] P05-04: Implement qualified runner preparation, draining, config-session replacement, old-client/request leases and multi-app isolation; retain the 1,000-edit resource gate (DEV-6/8; V17 runner portion).
- [ ] P05-05: Implement lossless CSS parsing/graph, qualified backend, Modules/types, sheet HMR and app-provided PostCSS/Sass/Tailwind adapters (CSS-1 through CSS-6/8; V08). Preserve cascade or diagnose uncertainty.
- [ ] P05-06: Implement asset queries, HTML/multi-page transforms, public paths, workers/Wasm, safe serving and materialization foundations (AST-1 through AST-7; V02/V09/V10). Production and composition portions remain open.
- [ ] P05-07: Minimal application verification/preload and browser lifecycle for aliases, virtual modules and CSS; readiness, failed test execution and teardown are tested alongside development (QLT-2/5 early slice). Repository CI alone does not qualify an application's test environment.
- [ ] G05: Pre-bundle semantics and browser edit/delete/rename/error/reconnect suites pass on Chromium/Firefox/WebKit and declared OS targets; S3/CSS-3 pass. Stable URLs, bounded cleanup and privacy claims require their dedicated proofs.

G05 records ready versus usable, end-to-end leaf/fanout/CSS/lazy edits, stage work counts, queue pressure and host/runner post-drain memory during the existing edit soak. Separate retained pins and browser ESM module-map growth; test bounded queues, slow acknowledgments and publication rejection under pinned-data exhaustion.

## Phase 6: Production Build and Artifact Publication

Owner: build with compiler, graph, CSS and assets. Depends: G05. Detail: [build plan](docs/blueprint/engines/build/PLAN.md); RA-02/03/04/12/15/22/23.

- [ ] P06-01: Expand the owned linker into closed-graph production ESM/CJS builds, dynamic chunks, live bindings, TLA parallelism, side effects and explicit unsupported policies (BLD-1/2; V14/V18).
- [ ] P06-02: Implement CSS ordering/splitting, worker/asset association, preload and manifests; verify dev/build computed-style and execution equivalence (CSS-7; AST-4/5; V08-V10/V14).
- [ ] P06-03: Implement complete multi-environment publication, portable route-artifact contract, exact reference maps and compare-and-publish recovery with retained generations (BLD-3/7; AST-5). Actual route producer integration follows Phase 7.
- [ ] P06-04: Qualify full plugin emission pipeline from JS/CSS/HTML references through materialization, maps, collisions, cancellation and publication (BLD-10, PLG-7, AST-7).
- [ ] P06-05: Implement reproducibility, library/declaration consumers, preview/start, deployment artifact adapters and analysis/license/budget reports (BLD-4/5/6/8/9; V15/V16/V18).
- [ ] P06-06: Connect controlled build captures to task keys and affected selection. Depends explicitly on P04-01/02/06 and P06-01/03; the independent task and build tracks join here. Prove fresh complete pre-lookup evidence, capture reuse and execution-view consistency; unknown/plugin/process inputs bypass reads and writes (TSK-11). Measure enumeration/capture/hash/transform preparation before lookup, not only the reported hit.
- [ ] G06: SPA/library packed consumers build and run reproducibly; publication, reference, plugin and privacy failures retain last-good output. V14-V16/V18 native coverage passes; renderer-specific SSR manifest claims remain for Phase 9. Build success is not topology activation.

G06 requires P06-06's explicit task-track join. Record capture, link, CSS/reference rendering, validation and durable publication separately, including peak live source/map/staging bytes. Compare cold/warm action and transform caches independently; correctness and recovery cannot be removed to improve timings.

## Phase 7: React and Client Routing

Owner: routing and React. Depends: G06. Detail: [routing](docs/blueprint/engines/routing/PLAN.md), [React](docs/blueprint/engines/react/PLAN.md); RA-18/19/24.

- [ ] P07-01: Implement route IR, dialect parsers, sound static candidates, completeness, explain/export and immutable portable records; do not invent runtime winners (RTE-1/2/9).
- [ ] P07-02: Implement TanStack Router sources, tree/types, watch regeneration, lazy split/preload and consumer tests (RTE-3/5/6).
- [ ] P07-03: Independently implement React Router SPA/data sources and types with real navigation, loader/action, error and regeneration tests (RTE-4/5/6).
- [ ] P07-04: Implement React environment JSX/dedupe, Refresh and route-module boundaries (RCT-1 through RCT-3; V04). Optional React Compiler RCT-4 needs separate authorized availability and a qualified tuple; it does not block baseline React support unless explicitly selected.
- [ ] P07-05: Wire route/type generation before application checking and affected-test preparation; clean checkout and add/delete/rename require no manual generator step (QLT-3/4 early slice).
- [ ] G07: Both router dialects pass pinned generator/type/runtime/browser contracts independently; React Refresh preserves compatible state and explains remount/reload. Route records are validated by build consumers.

## Phase 8: API Routing and Server Outputs

Owner: routing, render and deploy adapters. API slices depend on G07; the workspace preview gate also joins G04. Detail: RTE-7/8, RND-1; RA-18/22/24.

- [ ] P08-01: Implement Hono static/introspection evidence and actual middleware/error/dispatch tests; opaque registrations remain opaque.
- [ ] P08-02: Implement Express static/recorded evidence and actual dispatch including registration order and `next('route')`; no static candidate is asserted as a request winner.
- [ ] P08-03: Qualify Bun server entries, production startup, graceful drain and deployment artifacts for the API fixtures (RND-1 server slice, BLD-8).
- [ ] G08: After G07 and G04, React SPA plus Hono/Express workspace can develop, build, run tasks and start production end to end. This is a potential preview milestone, not a substitute for Phase 11 release qualification or the complete create/verify workflow.

## Phase 9: Rendering and Full-Stack Frameworks

Owner: render, React and framework adapters. Depends: G08 and qualified S4 runner. Detail: [render plan](docs/blueprint/engines/render/PLAN.md), RCT-5; RA-07/18/19/21/22/24.

- [ ] P09-01: Implement rendering entries, streaming/backpressure/abort, ordered assets/nonces/CSP, request pins, release-qualified asset groups and prerender limits (RND-1/2/3/7; RCT-5).
- [ ] P09-02: Implement server functions with explicit IDs, validation, auth/CSRF, error/effect semantics and browser privacy scans (RND-4).
- [ ] P09-03: Implement and independently qualify TanStack Start with current pinned runtime semantics and newly ported legacy cases (RND-5).
- [ ] P09-04: Implement and independently qualify React Router Framework Mode: actual requests, loaders/actions/middleware, redirects/errors, non-render responses and `ssr: false` (RND-6).
- [ ] G09: Both initial full-stack adapters pass dev/production, hydration, streaming, middleware, server-function and privacy gates with no Vite installation. V17 and applicable SSR-manifest cases pass. This is the earliest eligibility gate for later Vite plugin compatibility, not its completion.

G09 records streaming first/final byte, hydration/usable, concurrent request queueing, backpressure/abort and resource drain, including retained release assets and failures rather than only successful requests.

## Phase 10: RSC and Actions

Owner: render and React with framework adapters. Depends: G09. Detail: RND-8, RCT-6; RA-19/21/24.

- [ ] P10-01: Select official framework-appropriate Flight bindings and pin the exact compatible tuple; use application peers and reviewed dependency rules, not a new Flight implementation.
- [ ] P10-02: Implement environment/reference discovery and exact source/export-to-chunk manifests across required products; reject missing, stale, swapped and cross-snapshot references.
- [ ] P10-03: Qualify browser Flight, hydration, streaming and actions with/without JavaScript, auth/input failures and private-code/map scans; independently port useful legacy cases.
- [ ] G10: Only the named passing framework/Flight tuples receive RSC support; a historical Parcel fixture or generic React version does not qualify other bindings.

## Topology Track: Initial Independent Releases

Owner: topology with build, routing, assets, render and deployment providers. Detail: [topology plan](docs/blueprint/engines/topology/PLAN.md), [acceptance matrix](docs/blueprint/engines/topology/SPEC.md#acceptance-matrix); RA-21/22/25/26. Start contract review early; implementation dependencies below are mandatory. RA-29 concerns the separate deferred Vite adapter, not initial topology.

- [ ] TP-01: TOP-0 ownership/schema/capability and release/revision review, including portable routes, ingress partitions, retention and provider activation guarantees.
	- [ ] TP-01a: Early topology scope and provider-contract review; depends on P00-01c and reviewed shared contracts, not implemented routing.
	- [ ] TP-01b: Portable route/build producer integration; depends on TP-01a, G06 and P07-01.
	- [ ] TP-01c: Select and qualify the actual initial storage/ingress/delivery provider; depends on TP-01a and existing approvals. Prove versioned serialization, authoritative CAS, durable retrieval/recovery and dispatch fencing before TP-03, with explicit unavailable infrastructure blockers.
- [ ] TP-02: TOP-1 ingress and dependency validation: exact route records, encoded paths/methods, delegation, opaque-space rejection, missing dependencies and release-cycle rejection; depends on TP-01.
- [ ] TP-03: TOP-2 immutable unit/revision store and authoritative activation, readiness, CAS/cancellation/crash recovery, rollback and old-client/backend pinning; depends on TP-02, TP-01b/c, G06 and P07-01.
- [ ] TP-04: TOP-3 actual in-process/HTTP request-response T1/T2; auth, serialization, deadlines and unknown effects; depends on TP-03 and G08.
- [ ] TP-05: TOP-4 path composition T3/T4: independent frontend publication, deep links/CSS/assets, rollback and old-browser API/loader/action calls; depends on TP-03/04 and G09 for full-stack cases.
- [ ] GT0: TOP-9 promotion for the mandatory initial scope recorded by P00-01c and every additionally claimed T1-T4 tuple, with actual infrastructure, browser, runtime, OS, protocol and provider evidence. A 1.0 topology claim must pass this; missing scope approval or failing/absent required rows blocks that gate, never silently narrows it.

## Phase 11: Integrated Release Qualification

Owner: quality with all engines. Depends: G04 and G10; GT0 for claimed initial topology scope. Detail: [quality plan](docs/blueprint/engines/quality/PLAN.md), [migration contract](docs/blueprint/engines/system/MIGRATION.md), [benchmark protocol](docs/blueprint/engines/quality/BENCHMARKS.md); RA-20 through RA-24.

- [ ] P11-01: Complete quality wrappers/preload/typegen/affected-tests/browser teardown and `verify` reports; preserve nonempty discovery, actual exit codes and unknown-coverage policy (QLT-1 through QLT-6).
- [ ] P11-02: Complete V03 versioned dependency-array/export acceptance extension and pinned browser cases; do not require the Vite API shape or infer plugin compatibility from native HMR behavior.
- [ ] P11-03: Complete public programmatic API/packed consumers and V20 testing capability, with an explicitly reviewed Vitest-style subset where promised. Reject unsupported compatibility features; native Bun testing is not full Vitest compatibility (V19/V20).
- [ ] P11-04: Implement static-first migration, previews and unsupported/lossy diagnostics, plus explicitly trusted optional evaluation. Qualify real Vite/Turbo example build/serve/task outcomes without destructive edits or initial Vite plugin emulation (U16, TSK-10 import portion).
- [ ] P11-05: Implement `create` and documented zero-config adapter selection; fresh React Router/TanStack SPA, API and full-stack workspaces complete create/dev/verify/build/start workflows with peers and actionable detection reports.
- [ ] P11-06: Run security, fault-injection, cross-engine edit-to-task/route-to-request/build-to-topology and platform/install matrices. Resolve high-severity findings; verify zero third-party npm runtime dependencies and isolated evaluation code in shipped artifacts.
- [ ] P11-07: Execute documentation examples and reproducible correctness/UX/build/cache/RSS/artifact benchmarks. Record raw distributions, failures and equivalent workloads; review provisional budgets without quietly lowering gates or making unmeasured speed claims.
- [ ] G11: Every selected required V01-V20/U01-U16 capability passes its Forge-owned acceptance and any explicitly promised compatibility subset; all initial framework and applicable topology workflows, security, packed install and platform gates pass. Publish exact supported/excluded tuples and evidence. This is the 1.0 checkpoint, not completion of the entire program.

## Phase 12: Additional UI Frameworks

Owner: Vue and Solid adapters. Depends: G11. Detail: [Vue](docs/blueprint/engines/vue/PLAN.md), [Solid](docs/blueprint/engines/solid/PLAN.md); RA-18/19/24 and separate version matrices.

- [ ] P12-01: Vue peer SFC pipeline, block maps/dependencies, HMR, scoped CSS and SSR/hydration (VUE-1 through VUE-3; VUE-0 proof does not satisfy these).
- [ ] P12-02: Vue router and supported full-stack variants with current pinned fixtures and independently ported legacy cases (VUE-4).
- [ ] P12-03: Solid peer transform, HMR and streaming/hydration (SLD-1 through SLD-3).
- [ ] P12-04: Solid router/Start variants with current pinned fixtures and independently ported legacy cases (SLD-4).
- [ ] G12: Each adapter independently passes equivalent Phase 7/9 applicability and peer/dependency/privacy/platform gates. One framework pass never qualifies another.

## Phase 13: Complete Composition and Later Extensions

Owner: topology and relevant adapters. Depends: prerequisites per item, not blanket permission to implement all later work. Detail: TOP-5 through TOP-9; RA-08/27/28/29 and the capability map's L/N classifications.

- [ ] P13-01: After G09, separately review and qualify a limited Vite plugin compatibility adapter, exact hook/version/lifecycle subset and rejection behavior. Native contracts remain primary.
- [ ] P13-02: TOP-5 real in-page remote T5/T6: loader/framework/CSS compatibility, independent publication, pinned SSR/hydration, stale sessions, old-browser calls and rollback; depends on TP-03, G09 and reviewed loader contracts.
- [ ] P13-03: TOP-6 cross-origin frame T7 with sandbox/CSP/message authorization, denied privileges and recovery; depends on TP-03 and browser security review.
- [ ] P13-04: TOP-7 real selected RPC/queue T9 with deadlines, duplicate delivery, idempotency, ordering, dead letters, auth and trace propagation; depends on TP-03 and protocol-specific approvals/providers.
- [ ] P13-05: TOP-8 mixed T8 combines qualified paths/remotes/frames and process/HTTP/queue placement in one flow; inject partial failure and serve old/new clients across independent release and rollback. Depends on TP-04/05 and P13-02 through P13-04.
- [ ] P13-06: Review optional bundled-dev mode, native Tailwind CSS-9, native Solid SLD-5, module federation, task TUI/query/telemetry/Cargo features and optional React Compiler separately. Define stable child IDs and acceptance before any is selected; no runtime dependency or threshold change is authorized here.
- [ ] P13-07: Review Svelte and other framework expansion after the initial framework sequence. Record a separate peer/version/support scope and plan children before implementation; Python/Go toolchains and hosted cache/login remain unplanned unless the owner changes scope.
- [ ] G13: TOP-9 promotion for T5-T9 and the full intended mixed workflow, plus qualification of every explicitly selected extension. No blanket arbitrary-transport, arbitrary-framework or upstream-plugin claim. Unselected optional proposals retain their disposition and cannot inflate completion.

## Evidence Ledger

Keep one row per completed task/gate or meaningful failed qualification. Link persistent artifacts rather than copying logs here. Phase summaries are derived from checkboxes; do not maintain a second manually edited percentage. Record decisions separately from execution results.

| Task / gate | State | Evidence and exact result                                                                                                                                                                                                                                                        | Environment / date             | Remaining scope                                                                                               |
| ----------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| BASE-01     | done  | Draft document inventory exists; prior syntax/link checks are not runtime qualification                                                                                                                                                                                          | Blueprint baseline, 2027-01-01 | All implementation verification                                                                               |
| BASE-02     | done  | Independent mandate and ledger written; Bun in-memory checks: 97 unique tasks/gates, no unresolved task references, coverage of all 133 engine items and RA-01 through RA-29, no broken local file links or trailing whitespace; editor diagnostics and tracked diff checks pass | Documentation only, 2027-01-01 | Runtime/type/platform qualification unchanged; file-link checks do not certify all historical heading anchors |

For a new execution row record: task ID; `active`/`blocked`/`done`; revision/worktree identity; exact command and discovered/pass/fail/skip counts; fixture and artifact paths; relevant runtime/framework/browser/native/service versions; OS/architecture; date; explicit exclusions. Link the change/decision that resolves a blocker. Never replace failed history with an unexplained green result.

| Task / gate               | State  | Execution evidence, 2027-01-01                                                                                                                                                                      | Environment / remaining scope                                                                                                          |
| ------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| BASE-03                   | done   | Read-only inventory plus Git status, tracked-file and root-path diff checks; base HEAD recorded above                                                                                               | Fresh runtime empty; historical entrypoints not executed                                                                               |
| P00-01d                   | done   | [Preflight](conformance/preflight/README.md): 36 tests; [native proof](conformance/native-preflight/README.md): 1 test, real compile/link/run exit 0, expected JSON and temporary directory removed | Bun 1.5.0, Rust/Cargo 1.101.0, Windows x64 MSVC; tool help is not operational/API qualification                                        |
| P00-01e                   | done   | [Protocol](conformance/s1-protocol/README.md): 57 tests including mutable Buffer ownership, malformed lengths/epochs/indices, sparse and inherited slots                                            | Candidate TypeScript codec; limits/encoding not frozen production ABI                                                                  |
| P00-05a                   | done   | [Native runner](conformance/s4-runner/README.md): 19 tests; 34 children awaited, 34 PIDs absent, zero retained children                                                                             | Native imports/restart only; transforms/maps/1,000-edit soak and other platforms remain open                                           |
| Fresh evaluation checks   | done   | Scoped Bun test with all four files: 113 pass, 0 fail, 434 assertions; `bun check --no-script -p ./conformance/tsconfig.json` passes                                                                | Eight evaluation TypeScript sources; [exact commands](conformance/README.md); no historical discovery                                  |
| P00-01a / P00-02 / P00-05 | active | Local required preflight observations pass; actual checker works but does not advertise `--version`; tested codec/native runner precursors                                                          | Exact project Rust pin, Oxc transport, TypeScript engine version, browser and Linux/macOS gates unqualified; full S1/S4 stay unchecked |

Initial preflight Rust timeout was followed by a successful direct observation and later bounded runs. Independent strict checking initially found type errors; repairs passed the actual checker. Review exposed termination, sparse-array and signal-wait defects; failing regressions were added and then fixed before final green. No failure counted as completion. Dependency-free lock generation succeeded but Bun removed the empty lockfile; no dependencies were added and standalone type/tool provisioning remains open.

Next eligible work: finish P00-01a/b/c tooling and boundary/scope decisions, then actual S1/S2/S4/S5 proofs according to prerequisites. P00-03 still needs separate Lightning CSS approval. Do not start Phase 1 loader consumers by treating the protocol double as S1 or native-import harness as complete S4.

Engineering review baseline, 2027-01-01: three independent read-only audits covered lifecycle integration, performance engineering and execution readiness, followed by focused verification. Corrections are recorded in [REVIEW.md](docs/blueprint/REVIEW.md#engineering-review-2027-01-01). At that documentation-only baseline, the ledger contained 120 tasks/children/gates with only BASE-01/02 checked; subsequent execution progress is recorded above. Those documentation checks covered unique/resolved task IDs, local file links, whitespace, 20 syntax-parsed contract blocks and engine/research coverage, not cross-file types, runtime behavior or measured performance. Exact ABI/registry/admission/Flight/provider decisions remain early qualification tasks.

## Definition of Done and Change Control

A task is done only when reviewed acceptance is implemented, focused tests are nonempty and pass, applicable type/build/lint and integration gates pass, error/cancellation/recovery/security cases are verified, public documentation and traceability are updated, and evidence is recorded. Gate completion additionally requires the declared platform/version matrix and end-to-end workflow; unavailable runners remain blocked. Benchmark results are separate from functional pass/fail.

Before each new session, read this file and the selected owning contract, check the worktree, choose the earliest eligible unchecked slice, and honor recorded blockers. Before closing, update task status, evidence, new blockers and the next eligible task. Do not check a parent when only its unit subset passes.

When design changes, update the decision register first where applicable, then this ledger, affected specs/engine plans and capability/research traceability. Preserve stable IDs and completed evidence; reopen invalidated gates. No silent requirement deletion, skipped tests, new suppressions, reduced thresholds or compatibility relabeling may be used to achieve completion. The whole program remains incomplete until G13 and all explicitly selected scope are qualified; 1.0 is the narrower G11 checkpoint.