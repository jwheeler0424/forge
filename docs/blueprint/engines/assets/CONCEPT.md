# Assets Engine: Concept

## Purpose
Handle everything that is neither JavaScript nor CSS: images, fonts, media, text, data, WebAssembly, workers, HTML entries, and the public directory.

## Principles
- An asset reference is a graph edge; no asset is found by string search at the end.
- Output names are content-addressed and URLs respect `base` in every environment.
- SSR and browser always compute the same URL.
- Only referenced or public files are served or emitted.

## Scope
`?url`, `?raw`, `?inline`, `?worker`, `?sharedworker`, `?init` (Wasm), `new URL('./x', import.meta.url)`, HTML entry parsing and injection, multi-page apps, public copy, inline-size threshold, MIME types, preload metadata, manifests.

## Non-goals
Image processing pipelines and CDNs. These are plugins (which may use `Bun.Image`).
