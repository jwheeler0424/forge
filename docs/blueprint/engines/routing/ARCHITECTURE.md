# Routing Engine: Architecture

Status: draft for review; interfaces and dialect behavior require pinned conformance evidence.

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
  source: { id: SourceId; span?: Span; module?: ModuleKey };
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
  sources: readonly RouteSourceSpec[];
  parsePath(raw: string): Outcome<readonly Segment[]>;
  precedence: { kind: "registration" } | { kind: "ranked"; rank: RankSpec };
  matching: { caseSensitive: boolean; trailingSlash: "strict" | "ignore" | "redirect"; multiple: "first" | "branch" | "all" };
  execution: "nested-parallel" | "onion" | "linear";
  validate?(graph: RouteGraph): Outcome<void>;
  generate?(graph: RouteGraph, ctx: OperationContext): Promise<Outcome<readonly GeneratedFile[]>>;
}
```

This illustrative shape is subordinate to the routing [specification](./SPEC.md) and [shared contracts](../../CONTRACTS.md). A dialect may supply data for supported static precedence and matching rules; a rank table or execution label is not a complete model of arbitrary framework behavior. The versioned adapter owns any behavior that cannot be represented soundly and reports it as unsupported or uncertain. Actual execution remains with the framework, not the static matcher.

## Matching and explanation
Routes may compile to a segment trie or an ordered matcher list where the adapter proves that representation sound. `forge routes match <method> <path>` reports known candidates, applicable explanations and completeness; opaque or conditional registrations prevent claims about a definitive winner or execution chain. Runtime middleware, short circuits and errors are governed by the selected framework adapter.

For requests, the host pins a published generation and passes the original request and its routing/render artifacts to the framework adapter. The framework performs matching and dispatch and hands actual request data and dispatch results to its renderer; middleware, redirects, errors and actions remain framework-owned, and non-render responses pass through. Static candidates never become fabricated matched routes. The [render spec](../render/SPEC.md) owns the request and lease lifecycle; the [build spec](../build/SPEC.md) validates the generation's references. These integrations require qualified version tuples, not assumed compatibility across dialect versions.

## Validation
Check duplicate or ambiguous patterns, unreachable routes (shadowed by earlier registration), missing files, param name conflicts along a branch, invalid splat position, conflicting layouts and boundary violations in behaviors. Adapters add version-specific framework rules. A partial graph cannot prove the absence of collisions or unreachable routes.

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
Output is deterministic, sorted, headed "generated" where the format permits, written only when content changes, and published under an explicitly owned output root. A header alone does not establish ownership; validate paths and collisions and never overwrite user-owned files. Reject unsound generation from incomplete graphs. Publication follows the shared generation contract.

| Dialect           | Output                                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `tanstack`        | `routeTree.gen.ts` with full-path, route-ID, and search/param type augmentation                                          |
| `react-router`    | `+types/*` declarations under `.forge/types`, route manifest                                                             |
| `hono`, `express` | Param types, client path union, route table; OpenAPI-shaped JSON only when the adapter has sufficient schema information |

These are proposed outputs, not claims that all route sources or versions can generate them. Unsupported required outputs fail with diagnostics.
