# Adapter Engine: Architecture

## Descriptor

```ts
interface Adapter<K extends Kind = Kind> {
  kind: K;
  name: string;
  contract: 1;
  capabilities: readonly string[];
  peers: Record<string, string>;          // semver ranges the adapter is tested with
  detect?(probe: ProjectProbe): Detection | null;  // manifest and file checks only
  plugins?(ctx: AdapterContext): Plugin[];
  implementation: Contracts[K];
}
```

## Slots

| Kind            | Cardinality per app                   | Contract owner    |
| --------------- | ------------------------------------- | ----------------- |
| `ui`            | one per file extension set            | react, vue, solid |
| `router`        | many (client and API routers coexist) | routing           |
| `framework`     | at most one                           | render            |
| `css-processor` | one                                   | css               |
| `css-framework` | many                                  | css               |
| `preprocessor`  | one per extension                     | css               |
| `linker`        | one                                   | build             |
| `deploy`        | many                                  | build             |
| `cache-storage` | one                                   | tasks             |
| `toolchain`     | many                                  | tasks             |
| `compat`        | many                                  | plugin            |

## Contributions
A framework adapter returns an **application plan** rather than performing a build:

```ts
interface AppPlan {
  environments: Environment[];
  entries: { env: EnvName; id: string }[];
  routeSources: RouteSource[];
  manifests: ManifestSpec[];
  serverHandler?: ModuleRef;       // default-exports fetch(request)
  boundaries: BoundaryRule[];
}
```

Dev and build engines execute the plan. Adapters never start servers or call the linker.

## Detection and selection
1. Read manifests; run each `detect` (no code execution of the project).
2. If configuration lists adapters, use exactly those; report detected-but-unused as info.
3. Otherwise select unambiguous detections and print them; ambiguity is an error with the config snippet to add.
4. Resolve peers from the app's directory; missing or out-of-range peers produce `FORGE_ADP_PEER` with the install command.

## Conformance kits
Each contract exports `conformance(adapter, fixtures)`, a `bun test` suite. First-party and third-party adapters run the same kit; passing it on a pinned peer version is what "supported" means.

## Versioning
Adding an optional capability is minor. Changing required behavior bumps the contract major; the registry rejects mismatches by name.
