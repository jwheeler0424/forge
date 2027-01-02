# Tasks Engine: Concept

## Purpose
Run workspace work once: in the right order, in parallel, and never twice for the same inputs. This replaces Turborepo.

## Principles
- **A wrong cache hit is worse than a miss.** Anything uncertain disables caching for that task and says so.
- Every hash is explainable.
- Environment is declared, not inherited (D-027).
- Restored output is untrusted until verified.
- Native knowledge beats configuration: Forge builds report their own inputs.

## Scope
Package and task graphs, configuration, hashing, scheduling, local and remote cache, env modes, logs, persistent tasks, filters, affected, watch, prune, summaries, toolchains.

## Non-goals
A CI system, hosted cache, or package manager.

## Terms
**Package graph** (manifest dependencies), **task graph** (what must run), **transit node** (no script, carries dependencies), **input hash**, **task hash**, **artifact**.
