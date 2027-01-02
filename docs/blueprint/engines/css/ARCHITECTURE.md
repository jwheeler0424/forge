# CSS Engine: Architecture

## Pipeline

```mermaid
flowchart LR
  S[source] --> PP[preprocessor] --> PC[postcss compat] --> P[forge-css parse] --> FW[CSS framework] --> V[validate] --> G[graph] --> M[modules] --> L[Lightning backend: qualification gated] --> O[order and split] --> D[delivery]
```

## `forge-css`
- Tokenizer and parser per CSS Syntax Level 3, including error recovery rules.
- Green/red lossless tree; typed views for `@import`, `@layer`, `@media`, `@supports`, `@container`, `@keyframes`, `@font-face`, unknown at-rules, selectors, and custom properties.
- Value parsing only where analysis needs it: `url()`, `var()`, functions, numbers with units. Unknown syntax is preserved verbatim.
- Printer reproduces input byte for byte when unmodified.

## Semantic backend
Lightning CSS `1.0.0-alpha.72` is the planned semantic backend, subject to Phase 0 qualification (D-016), not an installed dependency. Its normalized AST is not Forge's lossless tree. Forge owns the graph, cascade, processor interfaces and custom at-rules; framework transforms consume their rules before backend processing, and unowned unknown rules and declarations must survive. If a transformation cannot establish preservation, retain authored syntax or diagnose and withhold unsafe output.

Lightning's `error_recovery` can ignore invalid rules and declarations. Never silently emit that reduced output: preserve the affected syntax or diagnose it. Its dependency analysis can replace URLs with placeholders and, depending on `remove_imports`, remove imports. Reconcile placeholders and backend records against Forge's ordered occurrences and asset resolver before emission. Its import record includes supports and media but no layer field, so obtain named or anonymous layers from Forge's tree; never infer or discard them. Compose maps across preprocessing, framework and backend stages, distinguishing identity from unavailable. Pass explicit environment browser targets and CSS Modules settings, including naming and scope options; qualify the mapping instead of assuming defaults match Forge.

The backend is a potential Forge tool-time dependency, not an application dependency or browser runtime. Only after qualification and separate dependency approval, disable Lightning's default Cargo features and enable the smallest explicitly justified set: `sourcemap` for maps and `visitor` only if needed are candidates, subject to actual build and behavior verification. Review MPL-2.0 obligations and every resolved transitive license for the shipped tool artifacts; do not assume disabling features removes all transitive dependencies.

## Contracts

```ts
interface CssProcessor {
  process(request: CssRequest, context: OperationContext): Promise<Outcome<CssProduct>>;
}
interface CssStageProduct {
  css: Uint8Array;
  map: SourceMap;
  dependencies: readonly CssDependency[];
}
interface Preprocessor {
  extensions: string[];
  compile(input: CssInput, ctx: OperationContext): Promise<Outcome<CssStageProduct>>;
}
interface CssFramework {
  claims(sheet: SheetFacts): boolean;
  generate(sheet: CssInput, candidates: CandidateSet, ctx: OperationContext): Promise<Outcome<CssStageProduct>>;
}
```

The typed product, ordered dependency occurrences and map states are specified in [SPEC](./SPEC.md). Preprocessor and framework outputs follow the same provenance and map-state requirements. The default Sass adapter invokes the application's Dart Sass `sass` peer. `grass` is not a default or planned Forge Sass compiler; any optional restricted adapter requires separate consent, a defined supported subset and differential evidence.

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
Rules have codes and severities: parse errors, unresolved `@import`/`url()`, undefined custom property without fallback, duplicate `@keyframes` names across a chunk, unused module classes, target-unsupported features that cannot be lowered. Undefined custom properties are advisory because inheritance and runtime CSS prevent a general static proof.
