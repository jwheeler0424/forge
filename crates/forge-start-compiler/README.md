# Forge Start Compiler

This standalone Rust library uses [Oxc 0.163.0](https://docs.rs/oxc_semantic/0.163.0/oxc_semantic/)
to parse one TypeScript or TSX module and identify calls to TanStack Start's
`createServerFn`. Its minimum Rust version is 1.98. Run from the repository root:

```sh
cargo +stable test --locked --manifest-path crates/forge-start-compiler/Cargo.toml
```

```rust
use forge_start_compiler::{Syntax, analyze_server_functions};

let analysis = analyze_server_functions(
    "import { createServerFn as make } from '@tanstack/react-start'; make();",
    Syntax::Ts,
)?;
assert_eq!(analysis.calls[0].local_name, "make");
# Ok::<(), forge_start_compiler::AnalysisError>(())
```

The analyzer resolves lexical bindings rather than matching identifier text. It
recognizes named value imports and static dot or string-literal members of value
namespace imports from exactly the selected Start package. It excludes type-only
imports, shadowed names, and dynamic properties. It does not follow assignments
or re-exports, perform TypeScript type checking, or emit code from the analysis API.

Each call carries its local import name and half-open UTF-8 byte ranges for the
import specifier, callee, and call. On syntax failure, the library returns Oxc
diagnostic messages and labeled byte ranges instead of partial results. The AST
and symbol tables stay in the local arena; all returned data is owned.

`Analysis::inspections` classifies direct named exported declarations with
literal GET/POST options, inline handlers, and optional validators. The library
emits browser and SSR callers plus private providers without copying handler
source into either caller. Forge generates the server-only resolver and uses
the same action ID in all targets.

To run opt-in build analysis, build the executable with
`cargo +stable build --locked --manifest-path crates/forge-start-compiler/Cargo.toml`.
Pass the absolute path to the executable (use `.exe` on Windows) as
`rustCompiler` to `buildTanStackStart`. The result includes `rustAnalysis` for
both targets. To compile actions, also pass `serverFunctionModules`, an explicit
list of app-relative `src/` paths, or `serverFunctionDirectory`, an opt-in
`src/` subdirectory whose immediate `.functions.ts` and `.functions.tsx` files
are selected. Forge CLI projects can set these options under `tanstackStart`
in `forge.config.ts`. Use the default Start server and middleware. The
`lower-many-v1` command emits byte-framed browser and SSR callers and one
provider per action. A single action keeps its path-based ID; moving that
module to multiple actions changes its IDs to path-and-binding IDs, so reload
clients from the matching build. `lower-v1` remains available for one action.
No executable is needed to run the emitted app.

## Framework Selection

Existing Rust functions and CLI invocations default to React. Explicit selection
matches resolved value bindings from the exact selected package, not the spelling
of a local alias or the presence of a different framework's import:

| CLI value | Rust variant       | Action and RPC package  | File route package       |
| --------- | ------------------ | ----------------------- | ------------------------ |
| `react`   | `Framework::React` | `@tanstack/react-start` | `@tanstack/react-router` |
| `vue`     | `Framework::Vue`   | `@tanstack/vue-start`   | `@tanstack/vue-router`   |
| `solid`   | `Framework::Solid` | `@tanstack/solid-start` | `@tanstack/solid-router` |

In Rust, append `framework: Framework` to the existing argument list and use
`analyze_server_functions_for_framework`, `lower_browser_caller_for_framework`,
`lower_ssr_caller_for_framework`, `lower_server_provider_for_framework`,
`lower_many_server_functions_for_framework`,
`lower_many_server_functions_for_file_for_framework`, or
`lower_route_handler_for_framework`. Return types, function IDs, provider export
names, and parser modes are unchanged.

For native build integration, pass two trailing argv tokens (`--framework`,
then the lowercase value) to each source command. Keep passing the module as
UTF-8 on stdin:

```text
forge-start-compiler <ts|tsx> [--framework react|vue|solid]
forge-start-compiler lower-v1 <ts|tsx> <id> <filename> [--framework react|vue|solid]
forge-start-compiler lower-many-v1 <ts|tsx> <filename> [--framework react|vue|solid]
forge-start-compiler route-v1 <ts|tsx> [--framework react|vue|solid]
forge-start-compiler env-v1 <ts|tsx> <browser|server> [--framework react|vue|solid]
forge-start-compiler --abi
```

The flag is optional, trailing, and accepted at most once; `--abi` takes no
flag and still reports `FORGE_START_COMPILER 1`. Invalid arguments exit 2 with
no stdout. A wrong-framework factory contributes no calls to analysis; an
unsupported lowering or route exits 1 with no stdout. Existing version 1
headers, UTF-8 byte lengths, payload order, and analysis diagnostics are
unchanged. Generated browser, SSR, and provider RPC imports use the selected
Start package with `/client-rpc`, `/ssr-rpc`, and `/server-rpc` respectively.
The Rust executable does not infer a framework or check installed package
versions; the caller must select the matching framework and runtime.

## Isolated browser caller lowering

`lower_browser_caller(source, syntax, function_id)` emits a separate JavaScript
module after checking the whole AST against the verified structural plan. It
accepts one named value import of `createServerFn` (aliases allowed) followed
by one direct `export const` with `createServerFn(...).handler(inlineFunction)`.
The factory options must resolve to `GET` (the default) or `POST`. One inline
`.validator(...)` may precede the handler; it runs only in the provider. Extra
runtime imports, declarations, directives, and unsupported fluent steps are rejected.
Explicit, attribute-free `import type` declarations stay in the private provider.
Handler and validator expressions are omitted from callers.

The default React wrapper targets `@tanstack/react-start` **1.170.1** with
`@tanstack/start-client-core` **1.170.40** and `@tanstack/start-server-core`
**1.169.46**. Forge checks this tuple before lowering. The browser uses the official
`@tanstack/react-start/client-rpc` export and retains the `createServerFn`
wrapper so the runtime receives the method and handles the caller response.
The wrapper shape matches the browser caller branch of
`@tanstack/start-plugin-core` **1.173.1**.

The caller supplies a stable ID matching `[A-Za-z0-9_-]+` that must also be
used by the provider. Consume the output as already-transformed browser code;
do not send it through the server-function transform again. Forge handles
registration and `TSS_SERVER_FN_BASE` consistently in both bundles. The input
source is unchanged. A validator may reference one private, preceding function
declaration or function-valued `const`. One named value import from a relative
`.server` module is supported only when its resolved references stay inside the
inline handler. Neither is copied into a caller.

An isolated action may import `createMiddleware` from the selected Start package,
declare private constants initialized directly with
`createMiddleware({ type: 'function' })`, and attach them with `.middleware(...)`.
The supported graph includes inline client and server callbacks and arrays of
earlier middleware. For this isolated-action path, callers preserve the client
graph and omit server callbacks; the provider keeps the full graph. Bindings
are checked and middleware runs in list order through Start's runtime.

Multi-action modules support separate direct exports with inline handlers and
optional inline validators. Actions can share the static function middleware
described above. Browser callers emit shared client middleware once and omit
server callbacks. Older static SSR projection paths can omit server callbacks
too; the shared dynamic case below retains them in SSR. Cross-action references,
opaque middleware graphs, and other private declarations are rejected. App
modules can import or re-export generated callers; arbitrary package graph
lowering is not implemented.

For multiple actions in the same module, a statically known nested mixed
middleware graph with a runtime global selector can share a canonical provider.
In this shared dynamic case, the SSR caller retains server callbacks and action
validators, matching pinned upstream; the browser projection excludes server
code and private imports.
The [multi-action fixture](../../tests/apps/tanstack-start/native-multi-action-middleware.test.ts)
compares upstream and Forge selector evaluation order, middleware identity, and
calls across SSR, browser, and provider projections. It also checks SSR and
browser RPC, including an action named `options`. A global-loader case matches
upstream SSR and provider identity, not arbitrary opaque loader behavior.

The shared dynamic graph can also include a proven named imported middleware
leaf. The browser uses a target-resolved projection; SSR and the canonical
provider retain the original server-resolved import, and other action providers
forward to the canonical provider. The React multi-action fixture verifies two
actions with a browser-mapped leaf, target-specific behavior, shared middleware
identity and call order in SSR and hydrated browser RPC, and no private server
code in browser assets. The [Rust tests](./tests/analysis.rs) check provider
forwarding and import/declaration order. A dev test verifies that editing the
server leaf triggers an update and changes both action results; source-map
accuracy for this case is not tested.

For two or more actions sharing a dynamic graph, a named imported boolean
selector is also supported when the compiler proves that every use of the
binding is a middleware conditional selector. The browser-resolved module must
consist solely of a direct `export const` with the imported name initialized to
`true` or `false`. The browser projection uses that literal; SSR and the
canonical provider retain the original server-resolved import and its
safety-checked graph, which need not have the browser's literal-only shape.
The multi-action fixture checks different browser and server choices and
private-data exclusion. Dev rebuilds when either target changes. Host tests
verify that bundling uses pinned browser and server source snapshots even if
files change, disappear, or are renamed during the build; a subsequent rebuild
picks up the new graph.

This does not support arbitrary imported selectors, opaque graphs, or re-entry
into the action module. Mapped-target tests reject direct, transitive, and
dynamic re-entry, as well as tested browser selector side effects, unsupported
selector shapes or uses, and unproven loader paths. Apart from the proven
middleware leaf or boolean selector and supported Start import, shared dynamic
providers reject unproven static runtime imports, dynamic imports, `require`,
`createRequire`, and other unproven loader capabilities, including tested
aliases and constructor-based paths. `SharedDynamicMiddlewareRuntimeImport`
reports applicable runtime import failures; other unsupported shapes can report
different diagnostics.
Explicit `import type` is allowed, as are inline type-only specifiers alongside
the supported existing Start runtime import. Standalone inline-type imports
remain rejected when their evaluation or side effects are unproven.

The [compiler tests](./tests/analysis.rs) cover stable conditional selectors,
including `true || globalThis.mustNotRun` and `false && globalThis.mustNotRun`
when the dynamic operand cannot execute. Strict `===` and `!==` comparisons
are supported when both operands are projectable and statically proven boolean
expressions, including supported aliases, negation, and short-circuit expressions.
Loose comparisons, non-boolean operands, calls, and unproven dynamic operands
are not supported in these comparisons. An eagerly evaluated dynamic alias
remains unstable even if a later expression short-circuits. The
[multi-action fixture](../../tests/apps/tanstack-start/native-multi-action-middleware.test.ts)
checks that a getter-based unstable predicate is rejected before it or application
code executes. Other opaque selector shapes can be rejected as unsupported.

The [imported middleware fixture](../../tests/apps/tanstack-start/native-imported-middleware.test.ts)
also exercises isolated actions with named imported middleware, static
re-exports, browser mappings, and conditional package exports across React,
Vue, and Solid. Its React browser-mapping case includes a bounded cyclic
side-effect graph through the middleware, barrel, and effect module, with
target-specific effects in order and shared middleware identity. The Rust graph planner also
accepts cyclic side-effect imports and single named re-exports when each
re-export chain resolves to a supported middleware declaration. Initialization
modules may themselves have one supported middleware export. Unresolved export
cycles, ambiguous re-exports, mutable or opaque factories, duplicate references,
and unproven private server import graphs remain unsupported.
In dev, the fixture also checks resolved browser and server dependencies and
package-manifest watches, last-good retention after failed builds, and recovery
when a missing local candidate within the admitted app or package boundary is
created. A successful graph change removes stale watches; unrelated siblings
do not trigger rebuilds.

`lower-graph-v1` is experimental graph validation followed by ordinary entry
lowering. Browser and server target assignments are checked for graph validity,
but are not used during emission. This command does not provide graph-aware
middleware lowering; unsupported entry modules fail without output. The host
remains responsible for filesystem and target ownership. Direct default-export
identifiers must resolve to proven runtime bindings; unresolved globals are
rejected even when they might exist at runtime.

`graph-v1` retains its existing `FORGE_START_GRAPH_INPUT 1` and
`FORGE_START_GRAPH 1` byte framing. The host resolves each dependency under
browser conditions, rewrites every returned UTF-8 byte span to its aligned
canonical target, and loads one projected ESM module per identity. It must not
concatenate or execute modules in the returned vector order; the ESM loader
preserves cyclic binding identity and initialization order. SSR and providers
continue to use original server-resolved modules. Rust tests verify the cyclic
protocol and native ESM behavior; the Start fixture verifies the bounded graph
described above, not arbitrary cyclic graphs.

`route-v1` handles statically proven server options on file routes from the
selected Router package, including supported local aliases for route options,
handlers, and middleware. `server.handlers` may be a ternary whose condition
is a boolean literal or resolves to one through private local `const` aliases.
Both branches must resolve to supported handler maps, even the inactive branch.
The browser projection removes the server options and their proven private
declarations and imports. The guard projection keeps
the original source with the recognized server key masked, for the downstream
guard check; it is not the server bundle input. The server build retains the
original route for Start to dispatch. Opaque options are rejected.

Separately, Forge's opt-in ordinary React Start route splitting groups eligible
`component`, `errorComponent`, and `notFoundComponent` closures into separate
lazy entries by default, keeping `pendingComponent` and the loader eager. Static
`codeSplitGroupings` can include `pendingComponent` and eligible named loaders
in explicit groups. The [route split fixture](../../tests/apps/tanstack-start/native-auto-route-components.test.ts)
checks matched SSR entry preloads and stylesheets, styled browser navigation,
and explicit loader/component build groups. Transform and runtime cases cover a
separate loader group with local component closures, as well as a private
pure multi-binding declaration owned entirely by one split closure. Effectful,
unused, eager-shared, or cross-group siblings prevent that declaration from
moving as a unit; separately shared declarations and imports can stay eager to
preserve effects and identity. Imported route components stay eager to preserve
their identity and preload behavior. TypeScript enums or namespaces, and `Route`
uses other than supported hook calls, force conservative fallback for local
splitting. Ambiguous or unsupported closures remain eager, and a failed explicit
group keeps all groups eager. Arbitrary route properties are not split.

An eligible lazy local route closure can read an eager mutable binding as a live
binding, including updates made by an eager loader; writes moved into the lazy
closure prevent the split. The route split fixture also checks a shared imported
binding across routes. Cross-module dependencies and globals remain subject to
conservative identity and safety proofs.

## Environment Projection

`env-v1` projects one app-owned module for one target. It recognizes direct
calls through named imports (including aliases) and static namespace members
from the selected public Start package. Browser output selects `.client(...)`;
SSR and server output select `.server(...)`. A missing isomorphic branch is a
no-op. Calling an opposite-target `*OnlyFn` throws without retaining its callback.

Use inline arrow/function expressions or callback identifiers. Configure
isomorphic implementations in one chain. The compiler preserves shared code,
removes proven exclusive captures and import bindings, and rejects unsupported
helper uses or surviving private edges rather than returning a partial result.
Exit 1 has no stdout. Success is `FORGE_START_ENV 1\n<byte length>\n` followed
immediately by that many UTF-8 bytes (including zero for empty input). The
caller owns app-file admission; the CLI does not traverse dependencies.