# Quality Engine: Concept

## Purpose
Testing, linting, formatting, and type checking with no extra setup, cached and workspace-aware.

## Principles
- Use Bun's tools (D-029); add only what needs Forge's graphs.
- Tests see the same resolution, transforms, CSS, and env as the app.
- Never weaken a check to make a run pass; report skipped work.

## Scope
`forge test|lint|fmt|check|verify`, app-aware test preload, browser end-to-end runner integration, affected test selection, boundary and route checks, CI presets.

## Non-goals
A test framework, linter, formatter, or type checker.
