# Topology and Deployment

## Monolith

```ts
export default {
  topology: {
    mode: "monolith",
    artifact: "bundle",
    services: {
      web: { workspace: "apps/web", entry: "src/index.ts", transport: "in-process", artifact: "bundle" },
      api: { workspace: "apps/api", entry: "src/index.ts", transport: "in-process", artifact: "bundle" },
    },
  },
};
```

The compiler emits `dist/monolith.ts`, with `/web` and `/api` route metadata and a Bun.serve router.

## Microservices

```ts
export default {
  topology: {
    mode: "microservices",
    artifact: "bundle",
    services: {
      api: { workspace: "apps/api", entry: "src/index.ts", port: 4000, transport: "http2", artifact: "bundle" },
    },
  },
};
```

The compiler emits:

```text
dist/
  api/entry.ts
  topology.manifest.json
```

## Transports

`TransportAdapters.describe()` supports:

- `http2`
- `rpc`
- `queue`
- `in-process`

HTTP/2, RPC, and queue protocol implementations need runtime transport tests before release parity claims.

## Docker

`DockerDeployAdapter` emits:

- `Dockerfile`
- `compose.yaml`
- Service ports
- Health checks

## Standalone

`StandaloneDeployAdapter` invokes Bun compile/AOT for service targets that are not bundles:

```bash
bun build <entry> --compile --aot --outfile <output>
```

AOT is experimental and exit code 0 is required for success.

## API

```ts
const compiler = new TopologyCompiler(process.cwd());
await compiler.emit(topology);

const docker = new DockerDeployAdapter(process.cwd());
await docker.emit(topology);

const standalone = new StandaloneDeployAdapter(process.cwd());
await standalone.emit(topology);
