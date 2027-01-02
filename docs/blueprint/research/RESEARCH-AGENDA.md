# Research Agenda

Status: **NOT DONE**. This is a prioritized investigation backlog, not implementation approval, a parity claim, or a record of successful experiments. The questions, deliverables and tests below are future work; no spike, upstream suite, benchmark, interoperability test or Forge conformance test was run for this agenda.

This is the research baseline, not a second progress tracker. Record current RA item status and evidence in [IMPLEMENTATION_PLAN.md](../../../IMPLEMENTATION_PLAN.md) under the owning task or a stable research child ID. Upstream research informs Forge's independent design; equivalence is mandatory only for explicitly adopted contracts, not every upstream flag, default or implementation choice.

## Scope and evidence

This inventory follows the [blueprint index](../README.md), [program plan](../PLAN.md), [pre-implementation review](../REVIEW.md), [decisions](../DECISIONS.md), [shared contracts](../CONTRACTS.md) and [topology plan](../engines/topology/PLAN.md). It builds on the selective studies of [Vite](VITE.md), [Turborepo](TURBOREPO.md), [topology](TOPOLOGY.md), [development](DEVELOPMENT.md), [graph integration](GRAPH-INTEGRATION.md), [performance](PERFORMANCE.md), [platform](PLATFORM.md) and [legacy current state](CURRENT-STATE.md). Existing source observations are leads, not exhaustive audits or test results.

- **Pinned source baselines:** [Vite 744c1c3](https://github.com/vitejs/vite/tree/744c1c3c6a98234674b51a081467c4c17e16337f) is **8.5.0-beta.0**, as its [package manifest](https://github.com/vitejs/vite/blob/744c1c3c6a98234674b51a081467c4c17e16337f/packages/vite/package.json) states, not a stable-release oracle. Historical Vite [6.4.1 at 5487f4f](https://github.com/vitejs/vite/tree/5487f4f641f70c47ea05fd101a4319897df048b3) is a comparison only. [Turborepo eec4506](https://github.com/vercel/turborepo/tree/eec4506af83ace1887963207b484b48e277de279) is the pinned study revision, not automatically a runnable release.
- **Planned toolchain:** Bun >=1.5.0, Rust edition 2024/MSRV 1.98, and exact [Oxc 0.165.1](https://docs.rs/oxc/0.165.1/oxc/) are design baselines, not verified support. Lightning CSS 1.0.0-alpha.72 is a gated candidate. For each experiment select and record actual release versions, commits, lockfiles, runtime, browser, OS, architecture and build procedure; pin living specifications and upstream fixtures before using them as oracles.
- **Priority:** P0 blocks foundational design or a Phase 0 decision; P1 blocks a required capability or release gate; P2 is later, conditional, or requires upstream capabilities. Priority does not change the [program phase order](../PLAN.md#phases). Items may be investigated independently before their dependencies pass; implementation or promotion is blocked as stated.
- **Completion evidence:** each item needs a short source-to-behavior report, explicit supported/unsupported cases and unresolved decisions, reproducible fixture and commands, and recorded pass/fail/skip counts with versions and artifacts. A source study alone never clears a runtime gate; an unimplemented or unavailable test is **NOT DONE**, not a pass. Dependencies are research IDs unless labeled as program, spike, or topology gates.
- Follow D-001 through D-031: do not repair `old/`, add a runtime dependency without approval, automatically substitute another linker or CSS backend, or claim Vite plugin compatibility before the initial framework milestone. Security work here concerns defensive integration and operational controls, not cryptographic foundations or hardness.

## P0: Foundations and decision gates

### RA-01: Addon and worker boundary

**Owner:** system. **Question:** Can the selected Bun/Node-API and `napi-rs` combination safely handle coarse async batches, buffers, cancellation, panics and teardown on each platform; if not, can the D-005 long-lived worker preserve the same kernel contract? This decides S1 and the native boundary.

**Sources:** [Bun Node-API](https://bun.sh/docs/runtime/node-api), [Node-API](https://nodejs.org/api/n-api.html), [Bun child processes](https://bun.sh/docs/runtime/child-process), [napi-rs](https://github.com/napi-rs/napi-rs). **Deliver:** a pinned ABI/ownership and framed IPC report plus executable S1 fixture with 10,000 parallel transforms, panic/error conversion, cancellation, shutdown, leak/crash checks and worker disconnect/restart cases. Include real Windows MSVC build/load, minimum and latest supported Bun, and Linux/macOS runs. **Depends:** none. **Unblocks:** S1 addon qualification or documented D-005 worker fallback; no native ABI stability claim before passing.

### RA-02: ESM linker semantics

**Owner:** build; compiler and graph support. **Question:** What explicit linking and chunk plan preserves ESM binding identity, re-exports, side effects, dynamic imports and error order across strongly connected components (SCCs) and top-level await (TLA)? Parser and codegen availability do not supply a linker.

**Sources:** [ECMAScript cyclic module records](https://tc39.es/ecma262/multipage/ecmascript-language-scripts-and-modules.html#sec-cyclic-module-records), [Oxc semantic analysis](https://docs.rs/oxc/0.165.1/oxc/semantic/index.html), [Vite build orchestration](https://github.com/vitejs/vite/blob/744c1c3c6a98234674b51a081467c4c17e16337f/packages/vite/src/node/build.ts). **Deliver:** S2 semantics/chunking design and differential corpus against pinned native runtimes: TDZ, ambiguous star exports, shared chunks, singleton identity, side effects, SCC evaluation, async success/rejection and dynamic imports. Include unsupported-input diagnostics and reproducible outputs. **Depends:** none for research; RA-04 for identity/maps. **Unblocks:** S2 and build semantics; no Bun.build or other automatic linker fallback.

### RA-03: CommonJS and resolution interoperation

**Owner:** graph; build and compiler support. **Question:** Which package conditions, CJS exports, dynamic or shadowed `require`, JSON, builtins and ESM/CJS cycles are supported in each environment? Host-dependent resolution or incorrect export synthesis can silently change application behavior.

**Sources:** [Bun module resolution](https://bun.sh/docs/runtime/module-resolution), [Node package entry points](https://nodejs.org/api/packages.html#package-entry-points), [Oxc resolver](https://docs.rs/oxc_resolver/11.0.0/oxc_resolver/), [Vite SSR fetch](https://github.com/vitejs/vite/blob/744c1c3c6a98234674b51a081467c4c17e16337f/packages/vite/src/node/ssr/fetchModule.ts). **Deliver:** resolution/interop decision table and differential fixtures for conditional exports, importer-relative externals, named/default exports, cycles, computed and shadowed loaders, missing candidates and invalidation; diagnose unknown cases. **Depends:** RA-02 for S2's combined corpus. **Unblocks:** S2 and graph resolution parity, not a claim that Bun and Node are identical.

### RA-04: Identity, import attributes and source maps

**Owner:** graph; compiler, build and dev support. **Question:** How do raw queries, import attributes, module type, environment, paths and composed maps survive transforms, linking and runtime errors without conflating identities or exposing private sources? Incorrect identity breaks caches; invented maps mislead users.

**Sources:** [ECMAScript module requests](https://tc39.es/ecma262/multipage/ecmascript-language-scripts-and-modules.html#sec-modulerequest-records), [HTML module map](https://html.spec.whatwg.org/multipage/webappapis.html#module-map), [ECMA-426 source map format](https://tc39.es/source-map/#sec-source-map-format), [Vite runner map tests](https://github.com/vitejs/vite/blob/744c1c3c6a98234674b51a081467c4c17e16337f/packages/vite/src/node/ssr/runtime/__tests__/server-source-maps.spec.ts). **Deliver:** identity/equivalence and map-state contract, plus fixtures for reordered attributes versus ordered query parameters, JSON/type mismatch, unsupported attributes, Unicode spans, composed/identity/unavailable maps, bad maps, stacks and browser privacy scans. **Depends:** none. **Unblocks:** RA-02, RA-06, RA-07 and stable map/identity contracts.

### RA-05: Cross-engine type and wire contracts

**Owner:** system; all provider engines. **Question:** Can the draft interfaces actually typecheck together and negotiate versions without mismatched identities, ownership, outcomes or wire representations? Syntax-parsed snippets are not a cross-file typecheck.

**Sources:** [shared contracts](../CONTRACTS.md), [review contract questions](../REVIEW.md#contract-review), [Bun type checking](https://bun.sh/docs/runtime/check), [TypeScript project references](https://www.typescriptlang.org/docs/handbook/project-references.html). **Deliver:** a single typechecked contract suite with real imports for every provider/consumer, two independent consumers per stable capability, negative type cases, serialized golden vectors, major negotiation, generation ownership, map states and cancellation tests. Document checked tool versions and migration/versioning policy. **Depends:** RA-01 and RA-04 for boundary-specific results. **Unblocks:** public interface stability and downstream engine contract gates, not implementation approval.

### RA-06: Vite environments and optimizer

**Owner:** dev; graph and build support. **Question:** How do isolated environment settings, conditions, cache identities and optimizer discovery interact with staged publication and concurrent transforms? Incorrect reuse or a late optimization can mix incompatible generations.

**Sources:** [Vite environment config](https://github.com/vitejs/vite/blob/744c1c3c6a98234674b51a081467c4c17e16337f/packages/vite/src/node/config.ts), [optimizer](https://github.com/vitejs/vite/blob/744c1c3c6a98234674b51a081467c4c17e16337f/packages/vite/src/node/optimizer/optimizer.ts), [transform requests](https://github.com/vitejs/vite/blob/744c1c3c6a98234674b51a081467c4c17e16337f/packages/vite/src/node/server/transformRequest.ts). **Deliver:** a per-environment option/identity matrix and pinned differential fixtures for linked packages, CJS interop, discovery during optimization, changed lockfile/config, failed staging, supersession, reload and last-good retention. **Depends:** RA-02, RA-03, RA-04. **Unblocks:** required dev pre-bundling and environment isolation; bundled dev is separately gated in RA-08.

### RA-07: Server module runner

**Owner:** dev; render and graph support. **Question:** Can the Bun child runner match native ESM evaluation and external resolution through invalidation, or must S4 use process restart? Observable errors, TLA and retained state matter to SSR correctness.

**Sources:** [Vite runner](https://github.com/vitejs/vite/blob/744c1c3c6a98234674b51a081467c4c17e16337f/packages/vite/src/module-runner/runner.ts), [runner transport](https://github.com/vitejs/vite/blob/744c1c3c6a98234674b51a081467c4c17e16337f/packages/vite/src/shared/moduleRunnerTransport.ts), [Bun ModuleGraph](https://bun.sh/docs/runtime/module-graph). **Deliver:** S4 report and executable native-Bun comparison covering cycles, live bindings, TLA rejection, concurrent imports, externals, map offsets, invalidation, disconnect, memory and process restart. Evaluate experimental ModuleGraph without assuming adoption. **Depends:** RA-02, RA-03, RA-04. **Unblocks:** S4 runner choice and dev SSR; restart remains the stated fallback.

### RA-08: Bundled dev and SSR mode boundaries

**Owner:** dev; build and render support. **Question:** Which Vite behaviors differ between unbundled runner, experimental bundled dev and bundled SSR, and which are relevant to Forge's later optional mode? Conflating runtimes creates false parity claims.

**Sources:** [Vite runner](https://github.com/vitejs/vite/blob/744c1c3c6a98234674b51a081467c4c17e16337f/packages/vite/src/module-runner/runner.ts), [Vite rationale](https://github.com/vitejs/vite/blob/744c1c3c6a98234674b51a081467c4c17e16337f/docs/guide/why.md), [development research](DEVELOPMENT.md). **Deliver:** source-path/mode comparison and separately labeled fixture plan for lazy imports, externals, maps, updates, restarts and SSR errors; later compare on-demand versus bundled prototypes under RA-23. **Depends:** RA-06, RA-07. **Unblocks:** an optional bundled-dev proposal, not initial Vite plugin compatibility or a 1.0 requirement.

### RA-09: Lightning CSS qualification

**Owner:** css. **Question:** Can Lightning CSS preserve or explicitly diagnose authored syntax, ordered imports/layers and recovery while meeting map, extension, size and licensing requirements? Its normalized AST cannot replace Forge's lossless tree.

**Sources:** [candidate manifest and MPL-2.0](https://docs.rs/crate/lightningcss/1.0.0-alpha.72/source/Cargo.toml.orig), [features](https://docs.rs/crate/lightningcss/1.0.0-alpha.72/features), [parser recovery](https://docs.rs/lightningcss/1.0.0-alpha.72/lightningcss/stylesheet/struct.ParserOptions.html), [import dependency](https://docs.rs/lightningcss/1.0.0-alpha.72/lightningcss/dependencies/struct.ImportDependency.html), [CSS Syntax](https://www.w3.org/TR/css-syntax-3/). **Deliver:** S3 qualification report with resolved transitive licenses and distribution obligations, minimal features, supported targets and binary-size measurements; fixture suite for custom/unknown rules, invalid input, layers, repeated imports, CSS Modules, targets and composed/unavailable maps. **Depends:** RA-04 for maps. **Unblocks:** S3 decision and separate owner dependency approval; failure means preserve or diagnose, not automatic substitution.

### RA-10: OS, architecture and libc qualification

**Owner:** system; quality support. **Question:** Which host/target/ABI combinations can build, load and install the native package, and what filesystem, watcher and process guarantees hold on each? Platform names alone do not prove executable artifacts.

**Sources:** [Rust platform support](https://doc.rust-lang.org/rustc/platform-support.html), [Bun Node-API](https://bun.sh/docs/runtime/node-api), [Windows job objects](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects), [benchmark platform matrix](../engines/quality/BENCHMARKS.md#platform-and-capability-matrix). **Deliver:** explicit tested/unsupported matrix for Linux x64/arm64 glibc and musl, macOS x64/arm64, Windows x64 MSVC and later Windows arm64; record actual Rust/MSVC versions, native versus cross build, package selection, install/load, path case, symlink/junction and watcher/process tests. **Depends:** RA-01. **Unblocks:** per-platform S1 and release gates; unavailable hosts remain untested.

## P1: Required behavior and integration

### RA-11: Dev HTTP, WebSocket and filesystem defense

**Owner:** dev; system support. **Question:** What defensive host, origin, proxy and filesystem policies protect loopback and explicitly exposed dev/preview servers without confusing separate controls? Browser-facing development services and file reads cross trust boundaries.

**Sources:** [Vite host check](https://github.com/vitejs/vite/blob/744c1c3c6a98234674b51a081467c4c17e16337f/packages/vite/src/node/server/middlewares/hostCheck.ts), [static serving](https://github.com/vitejs/vite/blob/744c1c3c6a98234674b51a081467c4c17e16337f/packages/vite/src/node/server/middlewares/static.ts), [WebSocket](https://github.com/vitejs/vite/blob/744c1c3c6a98234674b51a081467c4c17e16337f/packages/vite/src/node/server/ws.ts), [proxy](https://github.com/vitejs/vite/blob/744c1c3c6a98234674b51a081467c4c17e16337f/packages/vite/src/node/server/middlewares/proxy.ts). **Deliver:** threat model and browser/HTTP fixtures for Host, Origin including absent headers, CORS, token policy, proxy upgrades, public versus restricted files, traversal, symlink/junction races and Windows aliases; include preview separately. **Depends:** RA-10. **Unblocks:** exposed dev/preview support and security review.

### RA-12: Preload, workers, glob and production output

**Owner:** build; assets and compiler support. **Question:** How are module preload, manifests, worker reachability and glob-generated imports represented across dev and production without lost assets or duplicate module identities? Output metadata must agree with executable chunks.

**Sources:** [Vite manifest](https://github.com/vitejs/vite/blob/744c1c3c6a98234674b51a081467c4c17e16337f/packages/vite/src/node/plugins/manifest.ts), [worker plugin](https://github.com/vitejs/vite/blob/744c1c3c6a98234674b51a081467c4c17e16337f/packages/vite/src/node/plugins/worker.ts), [glob plugin](https://github.com/vitejs/vite/blob/744c1c3c6a98234674b51a081467c4c17e16337f/packages/vite/src/node/plugins/importMetaGlob.ts), [HTML modulepreload](https://html.spec.whatwg.org/multipage/links.html#link-type-modulepreload). **Deliver:** output/manifest contract and browser plus production fixtures for preload ordering and failure, nested/inline/shared workers, dead and shared assets, glob options and add/delete watch events. **Depends:** RA-02, RA-04, RA-06. **Unblocks:** corresponding Vite required build/assets matrix rows.

### RA-13: SCM selectors and affected scope

**Owner:** tasks; graph support. **Question:** What selection and change-detection semantics apply to selectors, merge bases, dirty indexes and incomplete repositories? An incorrect affected set can skip necessary work.

**Sources:** [Turbo selector parser](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-scope/src/target_selector.rs), [Git implementation](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-scm/src/git.rs), [index regression tests](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-scm/src/git_index_regression_tests.rs). **Deliver:** selector/range truth table and differential repo fixtures for staged/unstaged/untracked, rename, criss-cross, shallow/missing objects, ignores, Unicode/non-UTF-8 and safe unknown fallback. **Depends:** RA-10 for platform path coverage. **Unblocks:** required filter/affected parity for qualified SCM cases.

### RA-14: Lockfile closure and prune

**Owner:** tasks. **Question:** Which package-manager versions and lockfile features allow reproducible closure and pruning, including workspace links, optional/peer dependencies and patches? A syntactically valid pruned lockfile may still fail installation.

**Sources:** [Turbo lockfile interface](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-lockfiles/src/lib.rs), [closure tests](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-lockfiles/src/prune_closure_tests.rs), [prune orchestration](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-prune/src/lib.rs). **Deliver:** versioned support matrix and parse/prune/reparse plus actual frozen-install fixtures for Bun, npm, pnpm and Yarn formats selected for support; cover aliases, catalogs, peers, patches and Docker layouts. Reject unsupported formats explicitly. **Depends:** RA-13 for workspace selection. **Unblocks:** required prune/lockfile parity only for tested versions.

### RA-15: Task inputs and graph evidence

**Owner:** tasks; graph and build support. **Question:** When can a fresh build input report prove enough to authorize cache lookup and storage for the same immutable view? Package, task and module graphs are different, and arbitrary child or plugin reads are opaque.

**Sources:** [graph integration study](GRAPH-INTEGRATION.md), [Turbo input selection](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-scm/src/input_selection.rs), [task hashing](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-task-hash/src/lib.rs). **Deliver:** versioned evidence schema and fixtures for missing candidates, config/lockfile/environment changes, stale reports, opaque plugins/processes, captured snapshots, generated outputs and change/revert races; incomplete evidence disables both cache reads and writes and taints dependents. **Depends:** RA-04, RA-05, RA-13. **Unblocks:** build/task cache integration and trustworthy affected results.

### RA-16: Cache restore and remote compatibility

**Owner:** tasks; system support. **Question:** Which archive, metadata, namespace, authentication and API behaviors are needed for a safe local/remote cache and actual Turbo v8 interoperability? Matching an endpoint alone does not establish shared keys or hits.

**Sources:** [Turbo remote client](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-api-client/src/lib.rs), [archive restore](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-cache/src/cache_archive/restore.rs), [cache multiplexer](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-cache/src/multiplexer.rs). **Deliver:** compatibility matrix and real-server bidirectional request/response, authenticated artifact round-trip, binary/metadata equivalence, invalid-entry-as-miss, timeout/offline and tier fallback tests; stage/validate restore and inject crash, path traversal, link escape and partial-write failures. Use established libraries; verify integration behavior only. **Depends:** RA-10, RA-15. **Unblocks:** Phase 4 remote/cache gate; shared hits require separately proven key and artifact compatibility.

### RA-17: Watch, scheduling and process lifecycle

**Owner:** tasks; system support. **Question:** How do lost events, pending edits, readiness, cancellation and descendant cleanup interact across watcher backends and OS process scopes? Lost work or premature readiness causes stale or unsafe results.

**Sources:** [Turbo watch coordinator](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-watch/src/lib.rs), [watch state](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-watch/src/state.rs), [child state](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-process/src/child/state.rs). **Deliver:** platform guarantees and real-process fixtures for burst edits, overflow/rediscovery, delete/rename, write loops, readiness loss, capacity deadlock, cancellation/commit races, grandchildren, graceful escalation and Windows job limitations. **Depends:** RA-10, RA-15. **Unblocks:** required watch/process compatibility; Forge readiness is an extension, not upstream parity.

### RA-18: Router dialects and generated types

**Owner:** routing; adapter support. **Question:** What do React Router and TanStack Router independently require for matching, generation and types, versus Hono and Express runtime registration and middleware? A shared route IR must not impose one dialect's dispatch.

**Sources:** [React Router routing](https://reactrouter.com/start/framework/routing), [TanStack routing concepts](https://tanstack.com/router/latest/docs/framework/react/routing/routing-concepts), [Hono routing](https://hono.dev/docs/api/routing), [Express routing](https://expressjs.com/en/guide/routing.html). **Deliver:** four pinned version/generator matrices and differential suites covering nested/index/pathless routes, ranking versus registration order, params, splats, methods, 404/405, middleware/error order, opaque registrations and generated type diagnostics. Run actual runtime dispatch, not extraction alone. **Depends:** RA-03, RA-05. **Unblocks:** independently qualified Phase 7 router and Phase 8 API router gates; pin each framework separately.

### RA-19: React refresh, SSR and Flight boundary

**Owner:** react and render; adapter, compiler and graph support. **Question:** Which exact React, framework and official Flight binding tuples support Refresh, streaming SSR, hydration and client/server/action references without leaking private code? A historical Parcel fixture is not a universal Flight implementation.

**Sources:** [React Server Components](https://react.dev/reference/rsc/server-components), [React server functions](https://react.dev/reference/rsc/server-functions), [legacy Flight fixture](../../../old/tests/apps/tanstack-flight-proof/README.md), [legacy Start fixture](../../../old/tests/apps/tanstack-start/README.md). **Deliver:** S5 Refresh browser proof; per-framework pinned compatibility table and Flight/SSR fixtures for reference manifests, actions, auth/input validation, ordered streaming, abort, CSP, hydration, forms and browser artifact/map scans. Explicitly record unsupported server-function graphs and side-effect/retry semantics. **Depends:** RA-02, RA-04, RA-07, RA-18; Phase 9 precedes Phase 10. **Unblocks:** S5, independently qualified SSR and RSC gates; do not implement a separate Flight protocol.

### RA-20: Vite and Turbo migration

**Owner:** system; adapter and tasks support. **Question:** Which config fields and executable plugin values can be translated with preserved behavior, and when must migration report loss or require trusted execution? Silent conversion can change output paths, TLS or task behavior.

**Sources:** [legacy migration assessment](CURRENT-STATE.md#additional-legacy-documentation-review), [Vite config source](https://github.com/vitejs/vite/blob/744c1c3c6a98234674b51a081467c4c17e16337f/packages/vite/src/node/config.ts), [Turbo task graph builder](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-task-graph/src/builder.rs). **Deliver:** field-by-field migration matrix with unsupported/lossy diagnostics and trusted-config execution warning; pinned real Vite/Turbo example migrations with reviewed config, executable build/serve/task equivalence and packed install tests. Do not write environment files or schemas. **Depends:** RA-06, RA-12, RA-14, RA-18; Vite plugin compatibility remains deferred. **Unblocks:** Phase 11 migration gate for the named examples only.

### RA-21: Defensive trust boundaries

**Owner:** system; plugin, graph, render and tasks support. **Question:** Can untrusted inputs and artifacts be validated at each boundary without treating trusted executable plugins/config as sandboxed? Security properties span cache, generated browser output, actions and file operations.

**Sources:** [shared trust boundaries](../CONTRACTS.md#trust-boundaries), [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/), [Fetch CORS](https://fetch.spec.whatwg.org/#http-cors-protocol), [CSP Level 3](https://www.w3.org/TR/CSP3/). **Deliver:** trust/data-flow and abuse-case matrix; negative fixtures for root-relative file access and replacement races, malicious archive paths, private code/maps/diagnostics in browser output, untrusted action inputs, authorization and secret redaction. Include findings, remediation and independent review. **Depends:** RA-10, RA-11, RA-16, RA-19. **Unblocks:** relevant support claims and Phase 11 security review; no cryptographic analysis.

### RA-22: Publication, recovery and observability

**Owner:** system; dev, build, tasks and topology support. **Question:** Can publication, leases and cleanup remain coherent through cancellation, crashes and concurrent generations, and can operators observe failures without disclosing secrets? Cross-platform atomicity and recovery are unproven.

**Sources:** [shared lifecycle rules](../CONTRACTS.md#operation-and-lifecycle-rules), [Windows ReplaceFile](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-replacefilea), [W3C Trace Context](https://www.w3.org/TR/trace-context/), [Kubernetes probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/). **Deliver:** OS-specific publication/lock recovery and retention policy, fault-injection fixtures for crash before/after pointer swap, stale lock, concurrent writers, old-client leases and stream drain; define readiness/liveness, redacted structured events, metrics and trace propagation with failure tests. **Depends:** RA-05, RA-10, RA-17. **Unblocks:** generation publication and operational release gates, not untested provider CAS guarantees.

### RA-23: Performance fixtures and baselines

**Owner:** quality; dev, build and tasks support. **Question:** What are the reproducible end-to-end costs and noise for equivalent workloads on named hardware, including correctness failures? Architecture alone does not demonstrate a speedup or validate proposed budgets.

**Sources:** [benchmark protocol](../engines/quality/BENCHMARKS.md), [Vite performance guide](https://github.com/vitejs/vite/blob/744c1c3c6a98234674b51a081467c4c17e16337f/docs/guide/performance.md), [Turbo cache multiplexer](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-cache/src/multiplexer.rs). **Deliver:** pinned S/M/L and W fixture manifests plus realistic app, cold/warm reset scripts, correctness checks and raw results for ready/usable, navigation, leaf/fanout HMR, build, local/remote/disabled cache, RSS, bytes and SSR when available; report sample counts, median/p95, uncertainty and failures per platform. Compare only equivalent features; retain beta versus stable baseline labels. **Depends:** RA-06, RA-12, RA-15, RA-16, RA-17; SSR comparisons additionally RA-19. **Unblocks:** measured baseline and review of existing regression policy, not a new threshold or a speed claim.

### RA-24: Legacy test mapping

**Owner:** quality; engine owners review their rows. **Question:** Which frozen legacy tests encode reusable behavioral cases, and which assert narrow or misleading proxies that need replacement? Historical counts and named suites do not prove present support.

**Sources:** [legacy traceability assessment](CURRENT-STATE.md), [task planner tests](../../../old/tests/workspace-task-plan.test.ts), [topology runtime tests](../../../old/tests/topology-runtime.test.ts), [Start middleware tests](../../../old/tests/apps/tanstack-start/native-multi-action-middleware.test.ts), [Flight fixture](../../../old/tests/apps/tanstack-flight-proof/README.md). **Deliver:** case-level inventory mapping each selected legacy test to new engine, parity row, new fixture and oracle, with port/rewrite/reject rationale and uncovered cases; fresh run records only for newly ported suites. Cover binary cache restore, HMR/recovery, routing, middleware, Flight and actual transport. **Depends:** RA-05 for contract mapping; RA-18/19/25-28 for respective executable replacements. **Unblocks:** Phase 9/10 legacy suite and release evidence; never modify or repair `old/`.

## P2: Topology and deferred integrations

### RA-25: Independent releases and activation

**Owner:** topology; build and system support. **Question:** How can independently built frontend/backend releases form a pinned composition, including cross-unit dependency cycles, without treating session generations as globally ordered? A release graph and an activation primitive need explicit ownership.

**Sources:** [topology plan TOP-0 through TOP-2](../engines/topology/PLAN.md), [topology research](TOPOLOGY.md), [HTTP caching RFC 9111](https://www.rfc-editor.org/rfc/rfc9111.html). **Deliver:** release identity, compatibility and SCC policy, ingress ownership and provider-specific atomic activation design; fixtures for two build sessions, cyclic compatibility, conflict/opaque route rejection, CAS race, crash, rollback, retention and old/new clients. **Depends:** RA-05, RA-12, RA-22 and build manifest publication. **Unblocks:** TOP-0/1/2 only after their separate proofs; no claim of topology support from Phase 6 alone.

### RA-26: HTTP placement and path composition

**Owner:** topology; routing, build and adapter support. **Question:** Which semantics survive in-process versus actual HTTP placement and independently published path mounts? Dispatch ownership and remote failure cannot be inferred from local calls.

**Sources:** [topology acceptance matrix](../engines/topology/SPEC.md#acceptance-matrix), [HTTP semantics RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html), [HTTP caching RFC 9111](https://www.rfc-editor.org/rfc/rfc9111.html). **Deliver:** T1-T4 fixtures with real servers for auth, body/headers, deadlines, unknown side effects, route conflicts, encoded paths, deep links, CSS/assets, independent publish and rollback. **Depends:** RA-18, RA-25 and qualified server/ingress adapters. **Unblocks:** TOP-3/4 per passing fixture, not RPC or queues.

### RA-27: In-page remote, SSR and frames

**Owner:** topology; react, render, css and adapter support. **Question:** How are remote versions, singleton dependencies, CSS isolation and SSR/hydration pins coordinated, and what isolation does a cross-origin frame actually enforce? Import maps do not implement a release lifecycle.

**Sources:** [HTML import maps](https://html.spec.whatwg.org/multipage/webappapis.html#import-maps), [CSP Level 3](https://www.w3.org/TR/CSP3/), [Fetch CORS](https://fetch.spec.whatwg.org/#http-cors-protocol), [topology research](TOPOLOGY.md). **Deliver:** T5-T7 browser fixtures for remote mount/unmount, independently released versions, incompatible singleton and cyclic remote dependencies, SSR/hydration pinning, stale clients, CSS conflicts, real cross-origin frames, CSP, credentialed CORS and verified message channels. **Depends:** RA-09, RA-19, RA-21, RA-25 and qualified loaders. **Unblocks:** TOP-5/6 per fixture; Module Federation is outside 1.0 unless separately approved.

### RA-28: RPC, queues and mixed composition

**Owner:** topology; adapter and system support. **Question:** What guarantees do selected real RPC and queue adapters offer, and how do independent units behave during partial failure and rollback? Queues are not interchangeable with request/response and may redeliver effects.

**Sources:** [topology plan TOP-7 through TOP-9](../engines/topology/PLAN.md), [W3C Trace Context](https://www.w3.org/TR/trace-context/), [Kubernetes probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/). **Deliver:** pinned protocol/broker and adapter contracts plus T9 real-transport tests for authorization, deadlines, ordering, redelivery, idempotency, dead letters, unknown outcomes and trace mapping; T8 mixed path/remote/frame/HTTP/queue fixture with independent publish, old/new clients, partial outage and rollback. **Depends:** RA-22, RA-26, RA-27 and individually qualified selected adapters. **Unblocks:** TOP-7/8/9 only with per-row evidence on applicable platforms; no automatic protocol translation.

### RA-29: Deferred Vite plugin compatibility

**Owner:** adapter; plugin and dev support. **Question:** After the initial React Router and TanStack framework milestones, which explicitly bounded Vite hooks can be supported without promising Rolldown ABI or output-hook fidelity? Plugin lifecycle and emitted assets differ between dev and build.

**Sources:** [Vite plugin container](https://github.com/vitejs/vite/blob/744c1c3c6a98234674b51a081467c4c17e16337f/packages/vite/src/node/server/pluginContainer.ts), [Vite build](https://github.com/vitejs/vite/blob/744c1c3c6a98234674b51a081467c4c17e16337f/packages/vite/src/node/build.ts), [Vite parity matrix](VITE.md#parity-matrix). **Deliver:** supported/rejected hook and version matrix, lifecycle/order/map/emission fixtures using pinned real plugins, and explicit diagnostics for unsupported hooks. **Depends:** RA-05, RA-06, RA-12, RA-18, RA-19 and completion of the applicable initial framework milestone. **Unblocks:** only the documented later compatibility subset.