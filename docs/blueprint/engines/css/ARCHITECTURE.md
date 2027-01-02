# CSS Engine: Architecture

## Pipeline

```mermaid
flowchart LR
  S[source] --> PP[preprocessor] --> PC[postcss compat] --> P[forge-css parse] --> FW[CSS framework] --> V[validate] --> G[graph] --> M[modules] --> L[lower and minify: Bun] --> O[order and split] --> D[delivery]
```

## `forge-css`
- Tokenizer and parser per CSS Syntax Level 3, including error recovery rules.
- Green/red lossless tree; typed views for `@import`, `@layer`, `@media`, `@supports`, `@container`, `@keyframes`, `@font-face`, unknown at-rules, selectors, and custom properties.
- Value parsing only where analysis needs it: `url()`, `var()`, functions, numbers with units. Unknown syntax is preserved verbatim.
- Printer reproduces input byte for byte when unmodified.

## Contracts

```ts
interface CssProcessor {           // default: Bun (D-016)
  process(input: CssInput, targets: Targets): Promise<CssOutput>;  // code, map, moduleExports
}
interface Preprocessor { extensions: string[]; compile(input, ctx): Promise<{ css; map; dependencies }> }
interface CssFramework {
  claims(sheet: SheetFacts): boolean;
  generate(sheet: CssInput, candidates: CandidateSet, ctx): Promise<{ css; map; dependencies }>;
}
```

## CSS Modules
Class names are a pure function of project-relative path, local name, and configured pattern, so client, SSR, and prerender agree. TypeScript declarations are written to `.forge/types`. `composes` creates graph edges.

## Cascade order
The authoritative order is the depth-first import order from each entry, adjusted by `@layer`. When splitting would let two chunks load in an order that differs from the unsplit order for overlapping selectors and properties, the engine merges them or reports `FORGE_CSS_ORDER`. It never silently reorders.

## Delivery
Per-environment manifest of route and chunk to stylesheets and preloads. SSR emits links (or inline critical CSS) in order with the request nonce; dynamic imports wait for their CSS before evaluating.

## HMR
A stylesheet change replaces its link or style tag after the new one loads. Changed module export names propagate to importers as a JS update. A parse error keeps the last good sheet.

## Tailwind
Peer mode: Forge supplies candidates and dependencies to the app's compiler, and runs `@plugin`/`@config` JavaScript through that compiler. Native mode (later): scanner in Rust over the graph and `@source` globs, theme and utility tables, variants, `@apply`; enabled per feature only on differential equality (D-018).

## Validation
Rules have codes and severities: parse errors, unresolved `@import`/`url()`, undefined custom property without fallback, duplicate `@keyframes` names across a chunk, unused module classes, target-unsupported features that cannot be lowered.
