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
namespace imports from exactly `@tanstack/react-start`. It excludes type-only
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

## Isolated browser caller lowering

`lower_browser_caller(source, syntax, function_id)` emits a separate JavaScript
module after checking the whole AST against the verified structural plan. It
accepts one named value import of `createServerFn` (aliases allowed) followed
by one direct `export const` with `createServerFn(...).handler(inlineFunction)`.
The factory options must resolve to `GET` (the default) or `POST`. One inline
`.validator(...)` may precede the handler; it runs only in the provider. Extra
runtime imports, declarations, directives, and unsupported fluent steps are rejected.
Explicit, attribute-free `import type` declarations stay in the private provider.
Neither the handler nor any other source expression is copied into the output.

The emitted wrapper targets `@tanstack/react-start` **1.170.1** with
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

An isolated action may import `createMiddleware` from `@tanstack/react-start`,
declare private constants initialized directly with
`createMiddleware({ type: 'function' }).server(inlineFunction)`, and attach them
using `.middleware([first, second])` before the optional validator and handler.
Bindings are checked and middleware runs in list order through Start's official
runtime. Client and nested middleware and other middleware options are unsupported.

Multi-action modules support separate direct exports with inline handlers and
optional inline validators. They reject cross-action references, middleware and
private declarations. App modules can import or re-export generated callers;
arbitrary package graph lowering is not implemented.

`route-v1` supports static `server.handlers` in React file routes with the
configured Rust compiler. The server keeps the handlers for Start to dispatch;
the browser omits the handler definitions and proven handler-only `.server`
imports. Computed or opaque options and route-handler middleware are unsupported.