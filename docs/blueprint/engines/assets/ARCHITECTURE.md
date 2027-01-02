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
type AssetRef = { url(env: Environment, importer?: string): string };
```

## Flows
- **Import:** the query selects the mode; the module is a generated virtual module exporting a URL, string, or initializer.
- **Workers:** a new entry in a `worker` environment with its own graph.
- **HTML:** a Forge HTML tokenizer and tree builder (WHATWG rules needed for entry documents, lossless for untouched bytes). Module scripts, stylesheets, and local `src`/`href`/`srcset` become edges. Plugins return structured edits; attribute values are always escaped.
- **Public directory:** served at `base` and copied verbatim. A collision between a public file and an emitted file is an error.

## Inline rule
Inline below `build.inlineLimit` (default 4096 bytes), except SVG used in CSS masks where encoding rules apply, and never for HTML, workers, or explicitly `?url`.

## Security
Dev serves only graph assets, public files, and configured allow-list roots, after realpath checks. Dotfiles and `.env*` are denied. Correct `Content-Type` with `X-Content-Type-Options: nosniff`.

## Manifest
Source path → output file, integrity hash, imports, CSS, and preload hints; one schema shared by build, render, and deploy.
