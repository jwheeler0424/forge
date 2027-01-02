# Vue Engine: Concept

## Purpose
Vue 3 support as a UI adapter (`ui-vue`): single-file components, HMR, and SSR.

## Principles
- Use the application's `@vue/compiler-sfc`; SFC semantics follow its version.
- Each SFC block is a graph module with correct source maps.
- The same contracts as React; if Vue needs a core change, the contract was too narrow and is generalized.

## Scope
`.vue` files, `<script setup>`, templates, scoped and module styles, preprocessors in blocks, external `src` blocks, custom blocks via plugins, SSR, hydration, Vue Router dialect, TanStack Router and Start Vue variants.

## Non-goals
Vue 2. Nuxt in 1.x. Type checking of templates (delegated to `vue-tsc` as a task).
