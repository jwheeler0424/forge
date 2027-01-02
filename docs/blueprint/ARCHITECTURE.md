# Forge Platform Architecture

Decision IDs refer to [DECISIONS.md](./DECISIONS.md).

## 1. Layers

```mermaid
flowchart TD
  CLI[CLI and JS API] --> Delivery
  subgraph Delivery
    dev
    build
    tasks
    quality
  end
  subgraph Application
    routing
    render
    ui[react / vue / solid]
  end
  subgraph Language
    compiler
    graph
    css
    assets
  end
  subgraph Extension
    plugin
    adapter
  end
  Delivery --> Application --> Language --> system
  Delivery --> Extension --> system
  Language --> Extension
```

Dependencies point downward. `system` depends on nothing in Forge. Application engines never import delivery engines; they contribute *plans* that delivery engines execute. Adapters depend only on published contracts.

## 2. Processes

| Process     | Runtime    | Contents                                                                  | Lifetime            |
| ----------- | ---------- | ------------------------------------------------------------------------- | ------------------- |
| Host        | Bun        | CLI, config, plugin host, dev server, scheduler, Rust kernel (in-process) | One command         |
| Runner      | Bun child  | Server/SSR/RSC modules in dev                                             | Restarted on demand |
| Config/eval | Bun child  | Executing `forge.config.ts` and route config files                        | One evaluation      |
| Task        | OS process | One task script                                                           | One task            |

Untrusted-by-reliability code (user modules, route config) never runs in the host. Plugins do, because they are part of the build (D-025).

## 3. Repository layout

```text
crates/
  forge-base/      ids, paths, spans, diagnostics, hashing
  forge-resolve/   environment-aware resolution over oxc_resolver
  forge-graph/     module graph, boundaries, invalidation
  forge-compile/   parse, analyze, transform
  forge-css/       CSS syntax tree, graph, validation
  forge-route/     route IR, validation, matching tables, codegen
  forge-task/      workspace graph, task planning, hashing
  forge-napi/      the only crate exposing symbols to JavaScript
packages/forge/src/
  system/ plugin/ adapter/ compiler/ graph/ css/ assets/
  routing/ render/ dev/ build/ tasks/ quality/ cli/
adapters/
  ui-react/ ui-vue/ ui-solid/
  router-tanstack/ router-react-router/ router-hono/ router-express/
  framework-tanstack-start/ framework-react-router/
  css-tailwind/ css-sass/ css-postcss/
  compat-vite/ deploy-docker/ deploy-standalone/ cache-s3/
conformance/       oracle tests with their own lockfile (D-010)
```

Rules, enforced by a test in CI:
- A `src/<engine>/` directory imports another engine only through its `index.ts`.
- Adapters import only `@designersimage/forge` public subpaths.
- Only `forge-napi` depends on `napi`.

## 4. Core data model

```ts
type EnvName = string; // "client" | "ssr" | "rsc" | "server" | adapter-defined

interface Environment {
  name: EnvName;
  consumer: "browser" | "server";
  runtime: "browser" | "bun" | "edge";
  conditions: readonly string[];
  define: Readonly<Record<string, string>>;
}

interface ModuleKey {
  env: EnvName;
  path: string;   // canonical, realpath-resolved, or "virtual:<plugin>/<id>"
  query: string;  // normalized and sorted
}

interface Diagnostic {
  code: `FORGE_${string}`;
  severity: "error" | "warning" | "info";
  message: string;
  span?: { file: string; start: number; end: number }; // UTF-8 bytes
  chain?: string[];   // import or task chain that led here
  help?: string;
  plugin?: string;
}
```

## 5. Main flows

### Transform (shared by dev and build, D-004)

```mermaid
flowchart LR
  R[resolve] --> L[load] --> P[plugin pre] --> F[framework transform] --> N[plugin normal] --> C[Oxc: TS, JSX, define] --> Q[plugin post] --> A[analyze imports] --> G[graph update]
```

Each stage returns code, a source map, discovered dependencies, and diagnostics. The result is cached under:

```text
blake3(forge version, kernel ABI, env, module key, source hash,
       plugin fingerprints, transform options, declared dependency hashes)
```

### Build

Config → detect adapters → collect plans (entries, routes, environments) → for each environment crawl and transform → boundary check → link (D-011) → CSS and assets → manifests → server entries → atomic publish.

### Dev update

Watch event → content hash (ignore no-op saves) → invalidate per environment → HMR boundary walk → browser patch, runner invalidation, or restart → report reason.

### Task run

Discover packages → plan task graph → compute hashes in dependency order → restore or execute → store → summarize.

## 6. Configuration

```ts
export default defineConfig({
  adapters: [react(), tanstackRouter()],
  plugins: [],
  environments: {},
  dev: {}, build: {}, css: {}, routes: {},
  tasks: { build: { dependsOn: ["^build"] } },
  cache: { remote: undefined },
});
```

Merge order: built-in defaults < adapter defaults < root config < package config < CLI flags. Arrays replace unless they contain `"$extends"`. The resolved config is immutable, serializable, and printable (`forge config --explain`, showing each value's origin).

## 7. Storage

```text
.forge/
  cas/          content-addressed blobs
  actions/      action key → result manifest
  deps/         pre-bundled dependencies per environment
  types/        generated declarations
  runs/         run summaries and traces
  lock          advisory lock for writers
```

Writes go to a temporary file and are renamed. Corrupt or unreadable entries are misses, never errors.

## 8. Concurrency and errors

- Rust uses a bounded `rayon` pool; every long call runs off the JavaScript thread and returns a promise.
- Each dev change set has a monotonically increasing generation. Results from a superseded generation are discarded.
- All async work takes an `AbortSignal`.
- Expected failures are diagnostics, not thrown strings. A thrown error is a Forge bug and prints with a bug-report block.
- Exit codes: 0 success, 1 failed task or build, 2 usage or config error, 130 interrupted.

## 9. Security requirements

| Risk                                                     | Control                                                                                                      |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Path traversal (cache restore, dev file serving, output) | One `SafePath` type in `forge-base`; every write and serve is checked after realpath                         |
| Symlink and junction escape                              | Checked during archive and restore, including Windows                                                        |
| Poisoned remote cache                                    | Signed artifacts, size and entry limits, verify before extracting (D-028)                                    |
| DNS rebinding                                            | `Host` allow list on every dev and preview request                                                           |
| Cross-site HMR or API abuse                              | Origin check and per-session token on the HMR socket                                                         |
| Secret exposure                                          | Public env prefix only; server modules blocked from browser graphs; source maps scanned                      |
| Command injection                                        | Task commands run only from workspace manifests and config; arguments passed as arrays                       |
| SSRF in prerender and proxy                              | Fixed targets from config; no request-controlled hosts                                                       |
| Server functions                                         | IDs are not authorization; Forge documents and preserves framework CSRF checks                               |
| Supply chain                                             | Zero third-party runtime dependencies; crate allowlist; `cargo` and `bun audit` in CI; provenance on publish |

## 10. Performance budgets

Targets to be baselined in Phase 1 on fixed fixtures (S: 100, M: 1,000, L: 10,000 modules; W: 50 packages) and then enforced in CI. A regression over 10% fails.

| Measure                           | Target                                  |
| --------------------------------- | --------------------------------------- |
| CLI cold start to `--version`     | < 50 ms                                 |
| `forge dev` ready, M              | < 500 ms                                |
| HMR server processing, one module | < 30 ms                                 |
| Fully cached `forge run build`, W | < 500 ms                                |
| Production build, M               | No slower than the pinned Vite baseline |
| Dev RSS, M                        | < 400 MB                                |

## 11. Platforms

Linux x64 and arm64 (glibc and musl), macOS arm64 and x64, Windows x64 MSVC. Windows arm64 later. Every release gate runs on Linux, macOS, and Windows.

## 12. Versioning

Semantic versioning. Three independently versioned contracts: plugin API, adapter contracts, and kernel ABI. Loading a mismatched major fails with a diagnostic naming both versions. Cache format changes bump a key prefix; old entries are simply misses.
