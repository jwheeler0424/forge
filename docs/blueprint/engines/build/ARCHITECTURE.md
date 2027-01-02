# Build Engine: Architecture

## Stages
Plan → crawl and transform every environment → discover cross-environment references and repeat until fixed point → verify → link → CSS and assets → manifests → server entries → verify outputs → publish.

## Linker contract (D-011)

```ts
interface Linker {
  link(input: {
    env: Environment;
    entries: EntrySpec[];
    modules: ModuleProvider;      // already resolved and transformed by Forge
    chunking: ChunkPolicy;
    minify: boolean;
    sourcemap: "none" | "external" | "hidden";
  }): Promise<{ chunks: Chunk[]; metafile: Metafile }>;
}
```

The Bun implementation feeds Forge results through `onResolve`/`onLoad` so nothing is transformed twice. Chunk policy offers entry splitting, route splitting, and a vendor group; finer manual control is added only if the linker can honor it exactly.

## Manifest
`forge-manifest.json`, versioned: entries, chunks, static and dynamic imports, CSS, preloads, assets, integrity hashes, server entry, reference maps, routes, build ID.

## Publish
Write to a staging directory, verify, rename into place. Old output is removed only from directories carrying a Forge marker; Forge refuses to clean the project root, a parent, or a source directory.

## Libraries
Entries from `package.json` `exports`; externals default to dependencies and peers; ESM output; `.d.ts` from isolated declarations, with `bun build --dts` as the fallback for code that does not satisfy them.

## Topology
A workspace of services builds as one process (`monolith`) or separate handlers (`services`). The contract is `fetch(Request)`. In-process calls require an explicit client that preserves serialization semantics, so switching topology does not change behavior. Queue and RPC transports are adapters.

## Deploy targets

```ts
interface DeployTarget { validate(manifest): Diagnostic[]; emit(manifest, outDir): Promise<void> }
```

First: static, Bun server, standalone executable (`bun build --compile`), Docker (multi-stage, non-root user, pinned Bun image, health check). Emitting never deploys.

## Analysis
`forge build --analyze` reports chunk composition, duplicates, and why each module is included; size budgets can fail the build.
