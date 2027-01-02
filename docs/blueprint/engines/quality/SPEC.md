# Quality Engine Specification, Draft V1

## Objective and boundary

Orchestrate project test, lint, formatting and type-check tools through the task engine. The initial default is Bun's toolchain; compatibility with other test or lint ecosystems is adapter-specific and not implied by command names.

## Interface

System owns `Outcome`, `OperationContext` and `Diagnostic` ([shared contracts](../../CONTRACTS.md)); quality owns these request and result types. Execution is delegated to the task engine and selected tool adapter.

```ts
interface QualityRequest {
  checks: readonly ("test" | "lint" | "format" | "types" | "boundaries")[];
  packages: readonly string[];
  affectedOnly: boolean;
}
interface QualityResult {
  checks: readonly {
    name: string;
    status: "passed" | "failed" | "skipped";
    diagnostics: readonly Diagnostic[];
    discovery?: { roots: readonly string[]; configuration: readonly SourceId[]; files: readonly SourceId[]; tests: number | "unknown"; complete: boolean };
    selection?: { mode: "affected" | "full"; coverage: "known" | "unknown"; reason?: string };
  }[];
}
interface QualityService {
  run(request: QualityRequest, context: OperationContext): Promise<Outcome<QualityResult>>;
}
```

Generate needed route and CSS declarations before type checks; generation failures prevent a passing type check. Each test adapter reports its discovery roots, configuration and observed files/count where available, including whether discovery is complete. A passing test check requires successful execution and complete discovery of at least one test, unless an explicit project policy permits an empty suite; unknown discovery is not an empty suite. Missing tools, unsupported transforms, zero tests without that policy, discovery failures and skipped checks remain visible and cannot be reported as passing. Preserve tool exit status and diagnostics; cancellation returns the shared cancelled outcome and performs teardown.

Affected-only selection uses the current graph, test and tool configuration, declared inputs and generated dependencies. Dynamic imports, incomplete graphs, configuration changes or unknown runtime dependencies broaden selection to all potentially affected tests; if no bounded set is provable, run the full configured scope and mark coverage unknown. A full run does not prove dynamic dependencies or tests discovered by unobservable runtime mechanisms are complete. Report the reason and unknown coverage rather than silently claiming a complete affected set; policy decides whether unknown coverage blocks a release. Browser runners are application-provided integrations with explicit readiness and teardown.

## Acceptance

Validate exit codes, actual test discovery, empty and unknown suites, missing dependencies, generated type freshness, graph-triggered reruns, deterministic cache inputs, cancellation and cleanup on failure. Compare affected-only results with full runs on fixtures that include dynamic imports, incomplete graphs, unobservable runtime dependencies and configuration changes; verify unknown coverage remains visible even after broadening. A full configured run remains the release gate, subject to the project's explicit unknown-coverage policy.