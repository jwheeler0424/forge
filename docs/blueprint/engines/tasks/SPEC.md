# Tasks Engine Specification, Draft V1

## Objective and boundary

Plan and execute workspace tasks with observable ordering, explainable cache keys and validated restoration. The package graph describes workspace relationships, the task graph describes task ordering, and the graph engine's environment-specific module graph describes resolved source relationships. They are independent models with different nodes and edges: none can be inferred completely from another. Scriptless transit nodes participate in task dependency and hash propagation.

## Interface

```ts
interface TaskId { packageId: string; name: string }
interface TaskSelection { filters: readonly string[] }
interface PlannedTask {
  id: TaskId;
  command: readonly string[] | null;
  persistent: boolean;
  ready?: { port: number } | { http: string } | { log: string };
  outputs: readonly string[];
}
interface TaskPlan {
  nodes: readonly PlannedTask[];
  dependencies: readonly { task: TaskId; requires: TaskId; kind: "completion" | "readiness" }[];
}
interface TaskExecution {
  id: TaskId;
  attempt: number;
  status: "executed" | "cache-hit" | "failed" | "blocked" | "cancelled";
  exitCode?: number;
  cacheReason?: string;
  outputs: readonly string[];
}
type TaskEvent =
  | { kind: "started" | "ready" | "not-ready"; id: TaskId; attempt: number }
  | { kind: "finished"; execution: TaskExecution };
interface TaskRun {
  events: AsyncIterable<TaskEvent>;
  completion: Promise<Outcome<readonly TaskExecution[]>>;
  cancel(): Promise<void>;
}
interface TaskService {
  plan(request: TaskSelection, context: OperationContext): Promise<Outcome<TaskPlan>>;
  run(plan: TaskPlan, context: OperationContext): Promise<Outcome<TaskRun>>;
}
```

`TaskSelection`, `PlannedTask`, events and run handles are task-engine-owned contracts. A scriptless transit node has a null command and propagates dependencies and inputs without spawning a process. Input key material includes resolved task definition, command/arguments, selected source and config bytes, dependency results, relevant lockfile data, explicit environment values, runtime/tool versions and target platform when relevant. JIT and dependency-output inputs are captured only after the relevant prerequisites complete; a readiness edge does not imply finalized outputs. Unknown, undeclared or unprovably stable inputs disable both cache reads and writes for the affected task; propagate that uncertainty to dependent keys that consume its result. Pass-through environment values are unknown inputs unless the task has an explicit, defensible declaration that they cannot affect outputs. Arbitrary task determinism cannot be inferred.

A cache lookup, execution and optional store must refer to the same complete input view. Prefer executing against an immutable captured view; otherwise use a mechanism that proves the task observed the keyed bytes and that all inputs remained stable throughout execution, including change-and-revert races. A pre/post digest alone cannot prove this. If consistency or dependency tracking cannot be established, execute uncached and explain why; an observed change invalidates both a pending hit and a store. Cache policy also honors explicit read and write disabling independently.

## Build input evidence

The following is a proposed versioned build-to-task contract, not an implemented API. The build integration owns the report and the task engine validates and consumes it; the graph engine owns the referenced snapshots.

```ts
interface BuildTaskInputReport {
  schemaMajor: number;
  task: TaskId;
  generation: Generation;
  snapshots: readonly { environment: EnvironmentId; snapshot: SnapshotId }[];
  script: { manifest: SourceId; name: string; command: string; invocation: readonly string[]; fingerprint: Digest };
  inputs: readonly { kind: string; identity: string; fingerprint: Digest; origin: string }[];
  missing: readonly { candidate: string; watch: string; origin: string }[];
  completeness: { kind: "complete" } | { kind: "unknown"; reasons: readonly string[] };
}
```

The report covers the actual selected build invocation and all its environments, reachable module and asset bytes, compiler and plugin transforms, config and resolution files, lockfile facts, relevant environment values, generated or dependency inputs and observed absence or directory membership that affect resolution. Identity, origin and fingerprints must distinguish each input; missing candidates and watches are evidence of absence, not file hashes. Include configuration, tool and report schema versions and the script definition and invocation in key material. The snapshot ID is an opaque session identity, not a portable cache key: derive portable key material from canonical captured content and policy, not the ID. Do not expose secret values in reports or diagnostics.

Before a cache lookup, obtain fresh evidence for the current task and exact invocation, validate report major, task, generation, environment, snapshot handles, script provenance, capture identity and completeness, and combine it with independently declared task inputs and dependency results. A prior execution's report alone cannot authorize a hit: an unobserved new dependency or changed script could otherwise be missed. The report must be complete for the entire execution, not just for module discovery. Only a known Forge-controlled invocation with a pre-execution complete capture and a guarantee that execution consumes that capture can supply this evidence. A report produced after execution may diagnose inputs or inform future discovery, but cannot retroactively validate that run's lookup or store without those guarantees.

Opaque shell scripts and external processes may spawn children, read arbitrary files, environment, network, clock or other state, and run plugins outside Forge's observation. A module crawl, static environment scan or successful prior run cannot establish their full inputs or determinism. A wrapper is not sufficient proof by itself. Use a defensible explicit contract or an enforceable complete observation/capture mechanism; otherwise mark evidence unknown, explain the reason, and disable both reads and writes, including for dependent keys that consume an uncertain result. An unsupported report version, missing report, stale snapshot, incomplete plugin inputs or unresolved dynamic behavior is unknown rather than an empty input set. Declaring a value does not make an uncontrolled or nondeterministic process stable.

## Scheduling and watch

Readiness is a dependency condition, not a resource release. Bound finite running work by configured execution capacity and bound persistent residents separately by an explicit finite resident limit; a resident retains its reservation from launch through exit and cleanup, including while ready. Validate that the selected readiness chains and resident limit can make progress, reserving execution capacity for required finite dependents or rejecting an unschedulable plan with a diagnostic. Probes and queued tasks must not bypass these limits. Cancellation prevents new dispatch, stops affected processes and waits for cleanup before releasing their reservations.

Watch mode retains and coalesces changes received while work is running, marks affected attempts superseded, and starts a non-overlapping follow-up after the affected work is stopped or settled. Source edits, even change-and-revert, cannot make an in-flight mutable view cacheable; preserve pending changes and recapture before rerun. JIT and dependency-output evidence is captured after the relevant successful completion and before lookup, bound to that attempt and immutable input view; readiness alone is not completion. Track output ownership and publication provenance so Forge-generated writes or restores do not trigger their own producer indefinitely, while changed producer outputs still invalidate actual downstream consumers. Never discard an external or ambiguous edit merely because its path is an output: conservatively re-evaluate it. Detect cycles or unstable self-triggering output/input configurations and diagnose rather than spin. On lost watch events, rescan and invalidate uncertain evidence before using cache.

## Persistent lifecycle and outputs

Persistent tasks are never cached. Their readiness state begins `not-ready`, becomes `ready` only when the configured probe succeeds, and returns to `not-ready` on probe loss, exit or cancellation. TCP and HTTP probes are repeated; a log probe remains ready until process exit or cancellation because one matching line cannot signal subsequent loss. Probe deadlines and retry intervals are explicit execution options. Emit transitions in order and assign a new monotonically increasing attempt number per restarted task; a readiness edge can start its dependent only while the producer is ready. On readiness loss, stop or block affected dependents and rerun them only after a new ready transition; never treat readiness as successful process completion. Completion edges require successful exit and cannot depend on a persistent task. Missing readiness configuration on a readiness edge is a planning error. Report probe failures, unexpected exit and cancellation; cancel process groups, await cleanup and emit each terminal result once. `TaskRun.completion` settles after all processes and cleanup finish, so it remains pending for a healthy persistent task until it exits or is cancelled. Cancellation returns `Outcome.cancelled` after cleanup; terminal events still identify affected tasks and any known outputs.

Outputs are concrete owned paths actually produced or restored under declared output roots, not a promise that a ready persistent task has finished writing. Downstream tasks may consume persistent outputs only through an explicitly declared live-input contract; absent that contract, readiness conveys no output consistency and dependent caching is disabled. User tasks can mutate external state and undeclared files; cancellation and failure do not guarantee rollback of their side effects.

## Cache safety

Use a versioned action key and artifact manifest with established libraries for defensive integrity and authentication operations. Validate authenticated remote responses according to the selected protocol, then validate archive members, budgets, destination containment and link behavior before staging restoration. Reject unsupported special files. Local corruption is a miss with a diagnostic; remote unavailability does not execute untrusted data. Turborepo endpoint compatibility and shared artifact hits are separate testable claims.

Restore only paths owned by the task's declared outputs; never delete or replace unrelated files. Resolve ownership and reject ambiguous overlapping output roots, including ancestor/descendant and aliasing paths, unless an explicit exclusive owner and ordering cover every writer and reader. Acquire cross-process locks with overlap-aware ancestor/descendant exclusion for the canonical affected roots before rechecking ownership, symlink/junction containment and destination state; hold them through restore, recovery and publication. Acquire multiple locks in a deterministic order. Path operations must resist link swaps during use, not merely check `realpath` once. If safe containment or locking cannot be provided, treat the hit as unusable and run without restoring it.

Extract validated entries to private staging on the target filesystem. Before changing owned destinations, durably record a recovery journal and preserve the prior owned state; install only manifest-owned paths. Serialize cancellation and supersession with the durable completion record: if cancellation registers before that record, restore or recover prior owned state under the locks and return cancelled; after that record, report the completed hit rather than claiming rollback. Apply the same eligibility check to cache writes at their commit point. Recover incomplete transactions under the same locks before allowing another restore or a Forge-managed consumer to observe those roots; on unrecoverable ambiguity, fail closed with a diagnostic. Remove backups and journal only after the durable completion record. Atomic replacement of an individual file or pointer may be used where supported, but no universal atomic rename of directories or all output roots is assumed. External processes that ignore Forge's locks can observe intermediate files; the contract does not promise atomic visibility to them.

## Acceptance

Use pinned Turborepo comparisons for graph selection, transit nodes, filters, failure modes, environment behavior and watch reruns. Independently test binary output, permissions, concurrent restore, cancellation, malicious archives, symlink/junction races and input changes during execution, including change-and-revert and unknown inputs bypassing reads and writes. Crash at each journal/install step, recover before readers proceed, and verify unrelated files survive, overlapping roots are rejected or exclusively ordered, and no partial restore is treated as success. Test readiness acquisition, loss, re-acquisition, unexpected exits, dependent cancellation and live outputs.

Contract fixtures must also cover a complete current report versus missing, stale, incompatible, incomplete and post-execution-only reports; changed script provenance, plugins, external processes, missing candidates and each reported input; and uncertainty propagation to consumers. Exercise finite plus persistent capacity, unschedulable readiness chains, queued edits during execution, JIT capture after completion, cancellation races, generated output changes, external edits to outputs and watch-loop prevention.