# Plugin Engine: Concept

## Purpose
Let users and adapters change what happens inside the pipeline without forking it.

## Problem
Hook systems grown from a bundler inherit bundler assumptions: every hook sees every module, environment is an afterthought, state leaks between builds, and failures do not say which plugin caused them. The legacy host additionally passes only `{ id, code }`.

## Principles
- A small set of well-defined hooks; no access to engine internals.
- Every module hook declares a filter, so Rust decides whether JavaScript is called at all.
- Every hook call knows its environment and command.
- Outputs are validated; attribution is automatic.
- Same hooks in dev and build; exceptions are stated per hook.

## Scope
Definition, ordering, filtering, virtual modules, asset emission, lifecycle, timeouts, fingerprinting for cache keys, inspection.

## Non-goals
Sandboxing (D-025). Vite/Rollup compatibility, which is `compat-vite` (D-024). Choosing which implementation fills a capability, which is the adapter engine.

## Plugin or adapter?
Write a **plugin** to change a module, add a virtual module, or react to a lifecycle event. Write an **adapter** to teach Forge a framework, router, tool, or target.
