# Assets Engine: Architecture

## Model

```ts
interface Asset {
  key: ModuleKey;
  digest: Digest;
  mime: string;
  size: number;
  mode: "file" | "inline" | "raw" | "worker" | "wasm";
  fileName?: string;  // assets/<name>-<hash><ext>
}
```

Published `AssetRef` is defined by the [asset spec](./SPEC.md); URL rendering may use environment and importer context before publication. References and product IDs are scoped to their producing build, not globally identified by generation or URL.

## Flows
- **Import:** the query selects the mode; the module is a generated virtual module exporting a URL, string, or initializer.
- **Workers:** a new entry in a `worker` environment with its own graph.
- **HTML:** a Forge HTML tokenizer and tree builder (WHATWG rules needed for entry documents, lossless for untouched bytes). Module scripts, stylesheets, and local `src`/`href`/`srcset` become edges. Plugins return structured edits; attribute values are always escaped.
- **Public directory:** served at `base` and copied verbatim. A collision between a public file and an emitted file is an error.
- **Plugin emission:** materialize the pinned plugin snapshot's captured bytes, including unreferenced emissions, with owner and environment intact. Validate portable names and collisions with every output class; resolve tracked JS literals and structured CSS/HTML URL nodes using context-aware rendering, not textual search. See [SPEC](./SPEC.md).

## Inline rule
Inline below `build.inlineLimit` (default 4096 bytes), except SVG used in CSS masks where encoding rules apply, and never for HTML, workers, or explicitly `?url`.

## Security
Dev serves only graph assets, public files, and configured allow-list roots using the handle-bound, race-aware access contract in [SPEC](./SPEC.md), not a prior realpath check alone. Dotfiles and `.env*` are denied. Correct `Content-Type` with `X-Content-Type-Options: nosniff`.

## Manifest
Graph source or plugin emission identity and owner → output file, integrity hash, imports, CSS, and preload hints; one validated generation-bound schema shared by build, render, and deploy. For composition, bind each environment's manifest and asset IDs to the exact release, generation, owner-qualified snapshot, schema and producer version in the [render contract](../render/SPEC.md). The [topology revision](../topology/SPEC.md) pins those build products and derived route artifacts, not one shared generation across units. Validate bindings before resolving URLs against the producing release; retain immutable bytes for the declared client and rollback horizon independently of request leases.
