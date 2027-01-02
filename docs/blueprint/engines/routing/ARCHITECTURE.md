# Routing Engine: Architecture

Crate `forge-route` (IR, validation, matching, codegen); TypeScript `routing/` (sources, dialect host).

## IR

```ts
type Segment =
  | { t: "static"; value: string }
  | { t: "param"; name: string; pattern?: string; prefix?: string; suffix?: string }
  | { t: "optional"; inner: Segment[] }
  | { t: "splat"; name?: string; capture: "string" | "segments" };

interface RouteNode {
  id: string;
  parent?: string;
  kind: "route" | "layout" | "index" | "pathless" | "group" | "mount" | "middleware";
  segments: Segment[];
  methods?: string[] | "*";
  order: number;                      // registration order
  behaviors: Behavior[];              // loader, action, component, beforeLoad, middleware, handler, errorBoundary…
  source: { file: string; span: Span };
  certainty: "static" | "introspected" | "opaque";
  meta: Record<string, unknown>;      // dialect-owned
}

interface RouteGraph { dialect: string; app: string; basePath: string; nodes: RouteNode[] }
```

Several graphs can exist per app (a client router and an API router); cross-graph path overlaps are reported.

## Dialect contract

```ts
interface RouterDialect {
  name: string;
  sources: RouteSource[];
  parsePath(raw: string): Segment[] | Diagnostic;
  precedence: { kind: "registration" } | { kind: "ranked"; rank: RankSpec };
  matching: { caseSensitive: boolean; trailingSlash: "strict" | "ignore" | "redirect"; multiple: "first" | "branch" | "all" };
  execution: "nested-parallel" | "onion" | "linear";
  validate?(graph): Diagnostic[];
  generate?(graph, ctx): GeneratedFile[];
  splitting?(graph): SplitPlan;
}
```

`precedence`, `matching`, and `execution` are data interpreted in Rust, so matching needs no JavaScript callbacks. A `RankSpec` is an ordered list of scoring rules per segment type.

## Matching and explanation
Routes compile to a segment trie (ranked dialects) or an ordered matcher list (registration dialects). `forge routes match <method> <path>` prints every candidate, why it lost, and the resulting execution chain.

## Validation
Duplicate or ambiguous patterns, unreachable routes (shadowed by earlier registration), missing files, param name conflicts along a branch, invalid splat position, conflicting layouts, boundary violations in behaviors. Adapters add framework rules.

## Dialects (initial)

| Dialect        | Precedence                            | Execution                                      | Notes                                                                              |
| -------------- | ------------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------- |
| `tanstack`     | ranked: index, static, dynamic, splat | nested-parallel with serial `beforeLoad`       | `$param`, `{-$opt}`, `_pathless`, `(group)`, `[escape]`, `.lazy`, virtual routes   |
| `react-router` | ranked by specificity                 | onion middleware, parallel loaders/actions     | `:p`, `?`, `*`, `layout`, `index`, `prefix`; no middleware on 404/405              |
| `express`      | registration                          | linear with error handlers and `next('route')` | path-to-regexp v8 syntax, sub-router mounts, Express 4 syntax is a separate option |
| `hono`         | registration                          | onion                                          | `route()` copies routes at call time, so mount order matters                       |

## Static analysis of imperative routers
Follow the resolved app/router binding through calls with literal paths, mounts, and cross-module exports. A non-literal path, loop, or conditional registration yields an `opaque` node. Optional introspection (`routes.introspect: true`) imports the app in a child process with server listen suppressed and reads the dialect's registry where the framework exposes one (Hono `app.routes`; Express needs a recording wrapper). Introspection executes user code and is therefore opt-in.

## Generation
Output is deterministic, sorted, headed "generated", written only when content changes, and never overwrites a file lacking the header.

| Dialect           | Output                                                                          |
| ----------------- | ------------------------------------------------------------------------------- |
| `tanstack`        | `routeTree.gen.ts` with full-path, route-ID, and search/param type augmentation |
| `react-router`    | `+types/*` declarations under `.forge/types`, route manifest                    |
| `hono`, `express` | Param types, client path union, route table, OpenAPI-shaped JSON                |
