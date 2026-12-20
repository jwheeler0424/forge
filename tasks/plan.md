# Implementation Plan: Forge v1

Source spec: docs/IMPLEMENTATION_PLAN.md

## Overview

Complete Phases 3–6 from the implementation plan, preserving Bun-native, zero-runtime-dependency, and phase-gate constraints.

## Architecture Decisions

- Graph reachability is conservative: unknown or singleton-adjacent changes restart.
- The hot-swap registry owns generations and drain state; request handlers remain outside graph logic.
- HMR and server lifecycle use Bun.serve and WebSockets without Node-only dependencies.
- Workspace DAG scheduling is content-addressed and deterministic.
- Topology compilation emits either one monolith entry or per-service entries.
- Framework plugins share RSC/boundary primitives and self-detect project conventions.

## Task Order

1. Step 0.2.0: complete correctness and CLI integration.
2. Step 0.3.0: complete workspace task execution and cache behavior.
3. Step 0.4.0: complete runnable topology, build, and deployment behavior.
4. Step 0.5.0: complete framework-specific plugin depth and RSC behavior.
5. Step 0.6.0: complete benchmarks, CI, docs, and release hardening.
6. Step 1.0.0: final package, exports, and release gate.

## Verification

- Focused red-green test per module.
- `bun test --check` after each phase.
- `bun --check` after each phase.
- CLI/build smoke checks where applicable.
- Mark implementation-plan items only after executable checks pass.
