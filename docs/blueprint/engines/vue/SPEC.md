# Vue Engine Specification, Draft V1

## Objective and boundary

Support Vue single-file components using the application's version-matched Vue compiler as an adapter, without adding it to the core runtime. This follows the initial React and router milestone.

## Interface

System owns `ModuleKey` and `SourceId` ([shared contracts](../../CONTRACTS.md)); the Vue adapter owns `SfcBlock`. Required planning and compilation failures use the shared `Outcome` contract.

```ts
interface VueAdapterOptions {
  include: readonly string[];
  template: Readonly<Record<string, unknown>>;
  sourceMaps: boolean;
}
interface SfcBlock {
  owner: ModuleKey;
  kind: "script" | "template" | "style" | "custom";
  index: number;
  source: SourceId;
  attributes: Readonly<Record<string, string | boolean>>;
}
```

Resolve Vue, its SFC compiler and any requested preprocessors from the consuming workspace; validate their version compatibility and runtime identity before use. Record pinned peers and qualify SFC compilation, preprocessors, HMR, SSR and hydration independently. Missing or incompatible peers, unsupported block languages and unhandled required custom blocks are diagnostics, not silently omitted blocks or a different compiler.

One descriptor identifies script, template, styles and custom blocks; each compiled block retains its full owner `ModuleKey`, original locations and dependencies, including external `src` files and preprocessor inputs. Scoped and module CSS goes through the CSS engine. Client and server compiles use framework-correct code generation and preserve source maps and CSS ownership. Template-only updates rerender when the Vue runtime supports it; incompatible edits explicitly reload or remount. SSR uses the qualified Vue renderer and does not imply support for arbitrary application frameworks or router integrations.

## Acceptance

Compare SFC script setup, template, scoped styles, CSS modules, external blocks, preprocessors and emitted maps against each pinned upstream compiler/runtime tuple. Test peer failures, unsupported custom blocks and preprocessors, HMR state, SSR and hydration in a browser. Vue Router, TanStack Vue Router and Vue Start are separately qualified adapters, not implied by SFC support.