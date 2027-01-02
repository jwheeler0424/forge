# CSS Engine: Concept

## Purpose
Treat styles as a first-class graph: parse, import, analyze, validate, transform, split, and deliver them correctly in every rendering mode.

## Problem
CSS handling is usually a chain of string transforms. Order bugs appear only in production, unused or duplicated rules ship unnoticed, SSR flashes unstyled content, and each CSS framework brings its own watcher.

## Principles
- **Order is semantics.** No optimization may change the cascade.
- Lossless syntax tree: diagnostics and edits point at authored source.
- One import graph, shared with JavaScript.
- Standard CSS first; frameworks and preprocessors are adapters.
- Optimizations are provably safe or opt-in.

## Capabilities

| Need (from NOTES)           | Meaning here                                                                      |
| --------------------------- | --------------------------------------------------------------------------------- |
| AST                         | Lossless CST plus typed at-rules and selectors                                    |
| Import and graph            | `@import`, `url()`, `composes`, `@reference`, JS imports                          |
| Processing and rendering    | Preprocess, framework generation, lowering, SSR delivery                          |
| Framework support           | Tailwind, Sass, Less, PostCSS adapters                                            |
| Validation and verification | Syntax, unresolved references, unknown custom properties, order conflicts         |
| Consolidation               | Deduplicate imports and identical rules where cascade-safe; merge files per chunk |
| Optimization                | Minify, split per route, critical CSS, dead CSS-Module class removal              |

## Non-goals
A design system, runtime CSS-in-JS (works through the JS pipeline; adapters may add extraction), or a new preprocessor language.
