# Graph Engine: Architecture

Crates `forge-resolve` (over `oxc_resolver`) and `forge-graph`.

## Model

```ts
interface ModuleNode {
  key: ModuleKey;
  type: "js" | "css" | "asset" | "html" | "virtual" | "external";
  contentHash: Digest;
  package?: PackageRef;
  facts: ModuleFacts;
  state: "ok" | "error" | "stale";
}
interface Edge { from: ModuleKey; target: Resolution | { kind: "unknown" | "frontier"; reason: string }; kind: "static" | "dynamic" | "css" | "url" | "worker" | "reference"; names: string[]; specifier: string | null }
```

`reference` edges cross environments (a client reference, server function, or worker) and are never followed for bundling within the source environment.

## Resolution
Order: plugin `resolve` → virtual → alias → `tsconfig` paths → `oxc_resolver` with the environment's conditions and main fields. Results are canonicalized by realpath; dedupe rules pin singletons such as `react`. Failures list the attempted conditions and paths. Resolution outside the workspace and `node_modules` roots is rejected unless allowed by config.

## Boundaries

```ts
interface BoundaryRule { env: EnvName | "browser"; deny: Matcher; reason: string }
```

Built in: `*.server.*`, `server-only` marker imports, and `node:`/`bun:` builtins are denied in browser environments; `*.client.*` is denied in `rsc`. Adapters add rules. Rules are evaluated on the graph **after** environment-specific pruning, so removed server code is not a false positive.

## Invalidation
A change updates the file's content hash; if unchanged, stop. Otherwise mark nodes stale in every environment, re-resolve importers when a file is created, deleted, or a manifest changes, and return the affected set. Failed modules keep the last good result alongside the error.

## Concurrency
A single writer applies batched updates; readers request an environment and explicit partial or closed coverage as defined in [SPEC](SPEC.md#interface). Partial snapshots follow eager edges and retain deferred lazy edges as an unresolved frontier; dev can request a frontier target or invalidated visited node as an entry in a new snapshot. Closed snapshots traverse all statically resolvable local edges and report unknown and external edges, without asserting complete runtime or task inputs.

Each snapshot has a session-unique ID distinct even within one generation and captures its covered graph, source, transforms, maps, assets, facts and declared inputs consistently. A leased handle exposes only captured nodes, never live reads or implicit frontier traversal; mismatch, uncaptured access and closed handles fail explicitly. Publication or later discovery creates a new snapshot, while old leases retain their original data until closed.

## Queries
`why(module)`, `importers`, `closure`, `cycles`, `inputs(entries)` (used by task hashing), export to JSON, DOT, Mermaid.

## Package boundaries
Packages may carry tags; `boundaries` config allows or denies dependencies by tag, and flags imports of undeclared dependencies or files outside a package.
