# Plugin Engine: Architecture

## Contract

```ts
interface Plugin {
  name: string;                 // unique
  api: 1;                       // plugin API major
  version?: string;             // part of the fingerprint
  order?: "pre" | "post";
  apply?(env: ApplyEnv): boolean;

  config?(config: UserConfig, env: ApplyEnv): Partial<UserConfig> | void;
  configResolved?(config: ResolvedConfig): void;
  start?(ctx: PluginContext): void;

  resolve?: Hook<{ filter: Filter }, (req: ResolveRequest, ctx) => Resolved | null>;
  load?:    Hook<{ filter: Filter }, (mod: ModuleKey, ctx) => Loaded | null>;
  transform?: Hook<{ filter: Filter; stage?: "source" | "compiled" }, (mod: Source, ctx) => Transformed | null>;
  html?(doc: HtmlDocument, ctx): HtmlEdit[] | void;

  devServer?(server: DevServerApi): void | Disposer;
  hotUpdate?(update: HotUpdate, ctx): ModuleKey[] | "reload" | "restart" | void;

  bundle?(manifest: ReadonlyBuildManifest, ctx): void;
  end?(result: BuildResult): void;
  dispose?(reason: "close" | "restart"): void;
}

interface Filter { path?: Pattern; query?: Pattern; code?: string[]; env?: EnvName[] }

interface PluginContext {
  env: Environment;
  command: "dev" | "build";
  resolve(spec: string, importer: ModuleKey): Promise<Resolved | null>;
  emit(asset: EmittedAsset): AssetRef;
  addDependency(path: string): void;
  report(diagnostic: PluginDiagnostic): void;
  signal: AbortSignal;
}
```

## Semantics

| Hook              | Mode                              | Notes                                                  |
| ----------------- | --------------------------------- | ------------------------------------------------------ |
| `resolve`, `load` | first non-null wins               |                                                        |
| `transform`       | sequential chain                  | Must return a source map or declare `map: "unchanged"` |
| `config`          | sequential merge                  | Cannot add plugins or adapters                         |
| `hotUpdate`       | sequential; strongest action wins | restart > reload > module list                         |
| lifecycle         | sequential                        | Disposers run in reverse order                         |

Order: `pre`, adapter plugins, user plugins, Forge transforms, `post`; ties keep declaration order. `forge plugins` prints the effective order per environment.

## Virtual modules
Public IDs are `virtual:<plugin>/<name>`; internal paths carry the same prefix and are not resolvable from the file system. Virtual content is hashed into the graph like any module.

## Filtering
Path and code filters are compiled once into the kernel. Modules matching no filter never cross into JavaScript. A module hook without a filter is a registration error.

## Caching
A plugin fingerprint is its name, version, options (canonical JSON), and source hash for local plugins. Non-serializable options or `cacheable: false` disable caching for modules it matches, with one warning.

## Isolation and errors
Each call is wrapped: duration traced, timeout enforced, thrown errors converted to `FORGE_PLG_HOOK` with plugin, hook, and module. One plugin instance per build; environment-specific state must be keyed by `ctx.env.name`.
