# Vue Engine: Architecture

## Pipeline
`Foo.vue` → parse descriptor once (cached) → a facade module importing `?vue&type=script`, `?vue&type=template`, and `?vue&type=style&index=n` submodules → each passes through the normal pipeline (TS through Oxc, styles through the CSS engine).

Submodule IDs are derived from real files, not virtual, so source maps and watching work.

## HMR
Compare the new descriptor with the previous one: template-only change → rerender; script change → component reload; style change → CSS update only; scoped-flag change → reload.

## SSR
Template compiled with SSR codegen in server environments; used CSS modules recorded for asset injection; `UiRenderer` implemented with `vue/server-renderer`.

## Contract note
The compiler is JavaScript, so `.vue` parsing runs in the host. Results are cached by content hash to bound the cost.
