# Graph Integration: Tasks, Modules and Input Evidence

Status: proposed design and acceptance gates, not an implementation or benchmark. This study builds on [Turborepo](TURBOREPO.md), whose source review is pinned to [eec4506af83ace1887963207b484b48e277de279](https://github.com/vercel/turborepo/tree/eec4506af83ace1887963207b484b48e277de279). The linked upstream observations concern the inspected code and tests, not every runtime, watcher backend or possible task.

## Independent graphs

Turborepo constructs a workspace [package graph](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-repository/src/package_graph/builder.rs) and expands a separate [task graph](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-task-graph/src/builder.rs). Its task graph can include scriptless transit nodes. These sources do not establish an integrated compiler module graph or automatic discovery of all task inputs.

Forge should retain three distinct graphs: package relationships for workspace selection; task completion and readiness relationships for execution; and an environment-specific module graph for resolution, compilation and linking. A package dependency need not be imported, a module import does not automatically schedule a task, and a task may read inputs outside either graph. Connect them through explicit, versioned evidence, not by treating their edges as interchangeable.

## Input evidence and caching

Turborepo's [input selection](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-scm/src/input_selection.rs) distinguishes default and explicitly selected files; its [task hasher](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-task-hash/src/lib.rs) combines task, file, dependency and environment facts and supports deferred inputs. This is a useful baseline for explainable key composition, not evidence that arbitrary process reads are observed.

Forge's proposed [build task input report](../engines/tasks/SPEC.md#build-input-evidence) binds a schema major, task and generation, environment-specific graph snapshot identities, and script manifest, definition and invocation provenance to captured input identities, fingerprints, missing candidates and completeness. It includes resolution and transform inputs, not merely module source files. Snapshot IDs identify pinned views but are not portable content keys. Capture a fresh complete report before lookup and execute against that same immutable view; combine it with declared task inputs and dependency results. A post-run or previously recorded report cannot by itself authorize a hit or a store for a new run.

An arbitrary external process or plugin can read undeclared files, variables, network or time, spawn children, or change behavior without passing through the graph. Static analysis and observing one execution cannot prove absence of these dependencies or determinism. An explicit contract is useful only when its completeness and stability are defensible or enforced. Unknown, unsupported, stale or incomplete evidence disables both cache reads and writes and propagates to consumers of uncertain results; it is not an empty input list. Verification by repeating a task can reveal nondeterminism, not prove its absence.

## Resolution and watch

The [compiler](../engines/compiler/SPEC.md) supplies binding-aware import facts; the [graph](../engines/graph/SPEC.md) applies environment and resolution conditions. Literal CommonJS loader calls are require edges, while a locally shadowed `require` is an ordinary call. A computed loader call with an unknown target must be diagnosed or preserved only under an explicit supported runtime-external policy; preservation does not make cache evidence complete. Resolution must record missing and higher-priority absent candidates, consulted config and manifests, external decisions and watchable ancestors. A missing file's creation, directory membership change or lost watch event must cause re-resolution or conservative rediscovery.

Turborepo's [watch state](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-watch/src/state.rs) coalesces changes, retains edits during active runs and requests rediscovery after lag; its [coordinator tests](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-watch/src/coordinator_tests.rs) cover a follow-up build using final input and shutdown draining. Forge should likewise retain pending edits, while binding each attempt and JIT capture to its actual view. Track output publication provenance so generated writes do not retrigger their producer indefinitely but changed outputs still invalidate downstream consumers; ambiguous or external edits must not be suppressed. Cancellation and supersession prevent later cache commits and await process cleanup, subject to the specified commit linearization point.

## Scheduling

Turborepo's [scheduler](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-task-executor/src/schedule/state.rs) tracks ready tasks, finite slots, failure policies and draining. Its [validation](https://github.com/vercel/turborepo/blob/eec4506af83ace1887963207b484b48e277de279/crates/turborepo-task-graph/src/validate_engine.rs) rejects dependencies on runnable persistent tasks and requires concurrency greater than their count. Those rules are not readiness probes.

Forge's readiness edges are a deliberate extension: a service may unblock a dependent only while its probe is ready, without claiming the service has completed or its outputs are final. Bound both finite executions and persistent residents, retain the resident reservation through cleanup, and reject or otherwise prevent plans that cannot make progress. Readiness loss blocks or stops affected dependents; do not treat a ready service as a finalized dependency-output input.

## Implementation gates

1. **Graph separation:** demonstrate a workspace dependency without an import, an import without an implied task edge, a scriptless transit node and independent task-only inputs.
2. **Evidence:** exercise every reported input category, script and invocation changes, multiple environments, missing and stale snapshots, unsupported majors, prior/post-run-only reports, incomplete plugins and opaque child processes. Unknown evidence must bypass both cache directions and taint consumers; captured views survive live edits and change-and-revert races.
3. **Resolution:** compare literal and computed require, lexical shadowing, import conditions and supported externals; create a previously missing higher-priority candidate, create a missing parent, delete or rename a target, lose watcher events and recover after failed resolution. Compare incremental results with a clean crawl.
4. **Lifecycle:** test finite and resident limits, multiple readiness chains, impossible capacity, readiness loss and reacquisition, cancellation at dispatch and commit boundaries, and cleanup. Capture JIT and dependency outputs only after successful prerequisites, then retain edits made during the run for a non-overlapping follow-up.
5. **Watch correctness:** verify generated writes and cache restores do not cause producer loops, real changed outputs invalidate consumers, ambiguous external output edits are re-evaluated, and cyclic or unstable configurations terminate with diagnostics.
6. **Evidence before claims:** run pinned differential fixtures for applicable Turborepo behavior and independent Forge contract tests. Record workload, platform, versions and measurements before asserting performance or compatibility; endpoint compatibility does not establish shared cache hits.

## Open decisions

- Define the mechanism that can establish complete capture and immutable execution for each supported build invocation and platform, including plugins and external processes. Until then they remain uncached when completeness is unknown.
- Specify report schema evolution, canonical fingerprints, secret-safe environment representation and the capability negotiation between build and task engines.
- Choose resident and finite capacity configuration, progress validation and handling for non-interruptible services, plus platform-specific watcher and descendant-process guarantees.