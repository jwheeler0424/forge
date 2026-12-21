# Testing

## Scripts

```bash
bun run test:all
bun run test:unit
bun run test:e2e
bun run build
bun --check
```

## Unit and Edge Suites

`tests/exhaustive-edge-cases.test.ts` covers configuration, plugins, boundaries, graph, cache, and task failures.

`tests/vite-turborepo-e2e.test.ts` covers Vite/Turborepo compatibility behavior.

`tests/framework-matrix.test.ts` covers framework registration and 19 example fixtures.

`tests/release-e2e.test.ts` covers HMR, watch, CLI, build, migration, and package build behavior.

## HMR Testing

Test:

- WebSocket open
- WebSocket close
- Cross-origin upgrade rejection
- Update payload
- Restart payload
- Error payload
- Watch coalescing
- Client removal

## Cache Testing

Test:

- Same input/key reuse
- Changed file content
- Changed environment
- Changed tool version
- Cache miss
- Cache hit
- Output restoration
- Persistent task cache bypass

## Task Testing

Test:

- Topological order
- Parallel limit
- Duplicate tasks
- Unknown dependencies
- Dependency cycles
- Task failure exit codes
- Package working directories

## Framework Testing

Every framework fixture must verify:

- Detection
- Config loading
- Virtual entry generation
- Route manifest generation
- Client/server boundaries
- SSR or framework runtime where applicable
- Production build

## RSC Testing

Test:

- `use client`
- `use server`
- Server Action extraction
- Client/server import bleed
- `.client.*` imports
- `.server.*` imports
- Flight stream chunks

## Package Testing

Test:

- `package.json` bin mapping
- Zero runtime dependencies
- Tarball pack contents
- Local project install
- `bunx` resolution
- Global package resolution
- CLI `--version`
