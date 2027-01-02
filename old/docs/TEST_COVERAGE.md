# Forge Test Coverage

## Unit and Edge Suites

- Configuration discovery, formats, precedence, merge, and schema validation
- Plugin host phase ordering, async pipelines, Vite adapter hooks, mixed plugins, and boundaries
- Module graph closure, invalidation, singleton classification, hot-swap generations, and restarts
- Workspace DAG cycles, parallel tasks, cache keys, output restore, persistent tasks, and failures
- RSC directives, Server Actions, server/client imports, and route manifests
- Framework registry/detection and 19 example fixtures
- Migration conversion for Vite and Turborepo
- Benchmarks, cache, Docker, topology, and package metadata

## E2E Suites

- Real Bun.serve HTTP and WebSocket HMR lifecycle
- Watch callback and restart payload delivery
- Origin rejection for HMR upgrades
- CLI build, graph, check, and migration subprocesses
- Monolith and microservice topology artifact emission
- Cache hit output restoration
- CLI package build

## Commands

```bash
bun run test:all
bun run test:unit
bun run test:e2e
bun run build
bun --check
```
