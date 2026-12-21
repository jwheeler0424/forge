# Forge Step-Version Implementation Plan

## Version Policy

- `0.1.x`: package skeleton and foundation API
- `0.2.x`: correctness and CLI vertical slice
- `0.3.x`: workspace tasks and cache execution
- `0.4.x`: runnable topology and deployment artifacts
- `0.5.x`: framework depth and RSC integration
- `0.6.x`: release hardening and benchmark baselines
- `0.7.x`: full framework matrix and example fixtures
- `1.0.0`: verified public release

## Step 0.2.0: Correctness and CLI (complete)

### Scope

- Replace remaining placeholder paths in CLI output and command dispatch.
- Make `--config` anchor build, start, graph, run, dev, and check paths.
- Strengthen hot-swap generation handles and drain accounting.
- Add module-graph edge kinds and reliable invalidate/rebuild behavior.
- Add boundary guard source-code verification for directives and import edges.

### Acceptance

- `forge dev`, `forge build`, `forge start`, `forge run`, `forge check`, and `forge graph` execute or return a specific unsupported-action error.
- Explicit config paths are tested on Windows and Linux.
- Old hot-swap generations remain until every acquired handler is released.
- Client/server bleed is detected through source and import analysis.

### Verification

- `bun test --check`
- `bun --check`
- CLI smoke tests for every command
- Live Bun.serve start/stop and WebSocket upgrade tests

## Step 0.3.0: Workspace Tasks and Cache (complete)

### Scope

- Implement topological task scheduling with configurable parallelism.
- Add task `dependsOn`, `inputs`, `outputs`, `cache`, and `persistent` behavior.
- Hash file content, environment, task configuration, and tool version.
- Restore and save cache archives atomically.
- Add cache hit/miss reporting and workspace task CLI output.

### Acceptance

- A 3-service workspace executes tasks in dependency order.
- Cycle detection rejects invalid DAGs with a package path in the error.
- Identical builds restore 100% cache hits.
- Changed inputs invalidate only affected task cache entries.

### Verification

- 3-service integration fixture
- Parallel task execution test
- Cache hit and miss tests
- Full suite and type gate

## Step 0.4.0: Runnable Topology and Deployment (complete)

### Scope

- Emit and execute a real monolith Bun.serve entrypoint.
- Emit one runnable entrypoint per microservice plus the topology manifest.
- Preserve HTTP/2, RPC, queue, and in-process transports using explicit adapters.
- Generate working Docker and Compose output.
- Compile JS bundles and declaration artifacts; isolate AOT behind a verified Bun CLI path.

### Acceptance

- Monolith fixture starts and routes two services in process.
- Microservice fixture builds and starts isolated entries.
- Docker adapter builds an image or passes a Docker Compose config check in CI.
- Standalone output reports a clear success/failure result.

### Verification

- Both topology modes integration tested
- Docker/Compose validation in CI
- Bun build and AOT smoke tests
- 100% cache-hit fixture

## Step 0.5.0: Framework Depth (complete)

### Scope

- Expand RSC primitive from directive/serialization helpers to streamed flight output and boundary AST checks.
- TanStack Router: virtual route tree, code splitting, loaders, and HMR.
- TanStack Start: SSR streaming, Server Functions, and boundary guard.
- React Router: framework route discovery, loaders/actions, SSR, and route HMR.
- Waku: RSC entry generation, directive split, and flight streaming.
- Next.js: selected App Router, RSC, Server Actions, API routes, middleware, and SSR behavior.

### Acceptance

- Every plugin has detection, virtual entry, route generation, boundary declarations, and hot-swap/restart behavior.
- End-to-end fixtures start, hot-swap routes, reject boundary bleed, and produce builds.
- Unsupported Next.js features are documented as explicit gaps rather than silently accepted.

### Verification

- Fixture per framework
- HMR and boundary integration tests
- Production build per framework
- Public plugin authoring tests

## Step 0.6.0: Hardening and Release Prep (complete)

### Scope

- Run real cold/warm benchmarks against baseline fixtures.
- Add JSONC/TOML fuzzing and DAG cycle fuzzing.
- Add Windows and Linux CI matrix, package audit, and frozen-lockfile install.
- Complete quickstart, plugin authoring, API reference, migration, and troubleshooting docs.
- Establish remote-cache v2 contract only after v1 local-cache stability.

### Acceptance

- CI passes on Windows and Linux.
- Package has zero runtime dependencies.
- Public exports match generated declarations and README examples.
- Benchmarks have recorded baselines and no hidden wall-clock assumptions.

### Verification

- CI matrix
- Package packing and install smoke test
- Benchmark report
- Fuzz and property tests
- Dependency/license audit

## Step 1.0.0: Public Release

### Release Gate

- All 0.2.0–0.7.0 acceptance criteria pass.
- No documented placeholder behavior remains in CLI or framework/plugin entrypoints.
- Every implementation-plan checkbox has a matching executable test or integration fixture.
- README, architecture, quickstart, and plugin docs match the shipped API.
- Package version and package exports are updated from the latest step version to `1.0.0` after the gate is green.
