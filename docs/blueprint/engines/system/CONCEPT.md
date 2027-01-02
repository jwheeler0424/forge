# System Engine: Concept

## Purpose
The foundation every other engine stands on: how Forge starts, reads configuration, reports problems, touches the file system, caches bytes, runs processes, and loads the Rust kernel.

## Problem
Toolchains accumulate several path normalizers, hashers, loggers, and config loaders. Their disagreements become cache misses, Windows-only bugs, and traversal holes.

## Principles
- One implementation of each primitive, used by all engines.
- No ambient state: services are passed in an explicit `Context`.
- Every failure a user can cause is a diagnostic with a code.
- Deterministic: the same inputs and config give the same resolved values and keys.

## Scope
CLI and programmatic API, config loading and merging, env files and modes, diagnostics and reporting, logging and tracing, safe paths and globbing, content-addressed store, process supervision, cancellation, kernel loading, platform detection, `doctor`, `why`.

## Non-goals
Any knowledge of bundling, CSS, routes, tasks, or frameworks. A background daemon (D-030).

## Terms
- **Context:** the services available to one command.
- **Action:** a cacheable computation identified by a key.
- **Blob:** immutable bytes addressed by their hash.
- **Kernel:** the loaded Rust addon.
