# Forge Step-Version Implementation Tasks

Source roadmap: docs/IMPLEMENTATION_STEPS.md

## Step 0.2.0: Correctness and CLI (complete)
- [x] Remove remaining placeholder behavior and tighten CLI path ownership.
- [x] Strengthen hot-swap generation handle/drain accounting.
- [x] Verify source boundary and graph invalidation behavior.
- [x] Run CLI and live-server verification.

## Step 0.3.0: Workspace Tasks and Cache (complete)
- [x] Implement topological task scheduling and cache output restoration.
- [x] Add cache hit/miss and content-key fixtures.

## Step 0.4.0: Runnable Topology (complete)
- [x] Emit runnable monolith and microservice entries.
- [x] Verify Docker and transport adapters and deployment metadata.

## Step 0.5.0: Framework Depth (complete)
- [x] Implement RSC streaming and migration conversion foundations.
- [x] Add route-manifest and virtual-entry behavior for five framework plugins.

## Step 0.6.0: Hardening (complete)
- [x] Add benchmark, migration, fuzzing, CI matrix, package smoke tests, and docs gates.

## Step 0.7.0: Framework Matrix and Examples (complete)
- [x] Register 19 framework integrations.
- [x] Add framework example package/config/source fixtures.
- [x] Add RSC directive, Server Action, and server/client import analysis.
- [x] Add 10,000-route heap-budget coverage.

## Step 1.0.0: Release
- [ ] Run final release gate and update package version.

## Completed Foundation

## Phase 3
- [x] Implement bidirectional module graph and reverse closures.
- [x] Implement singleton/config/restart reachability classification.
- [x] Implement generation-based hot-swap registry.
- [x] Implement restarter and HMR hub.
- [x] Implement dev-server integration.
- [x] Run Phase 3 exit tests.

## Phase 4
- [x] Implement workspace DAG and cycle detection.
- [x] Implement content-addressed cache.
- [x] Implement Bun.build bundler wrapper.
- [x] Implement monolith and microservice topology emitters.
- [x] Implement artifacts and Docker/standalone adapters.
- [x] Run Phase 4 exit tests.

## Phase 5
- [x] Implement RSC primitive and boundary checks.
- [x] Implement TanStack Router plugin.
- [x] Implement TanStack Start plugin.
- [x] Implement React Router plugin.
- [x] Implement Waku plugin.
- [x] Implement Next.js plugin.
- [x] Run Phase 5 exit fixtures.

## Phase 6
- [x] Add benchmarks and parser fuzz tests.
- [x] Add quickstart and plugin authoring docs.
- [x] Add CI matrix and dependency audit checks.
- [x] Run final v1 gate.
