# Performance and Memory

## Goals

Forge targets performance across:

- Cold start
- Warm rebuild
- HMR latency
- File-watch coalescing
- Workspace task throughput
- Cache hit latency
- Heap growth
- RSS growth
- Route-manifest scale

## Watch Coalescing

The dev server collects file events into a set and broadcasts after 25 milliseconds of inactivity.

## Hot-Swap Registry

Old generations remain only for acquired handlers. They are released after no longer in use.

## Cache

Task cache keys include content hashes for existing input files. Reordering input patterns does not change the key.

## Tasks

Set bounded parallelism:

```ts
new WorkspaceTaskRunner({
  root: process.cwd(),
  cache,
  parallelism: 4,
});
```

Use persistent tasks for dev commands and cache them as false.

## Route Scale

`FrameworkRouteManifest` should generate virtual entry strings from route lists. The 10,000-route resource test enforces a 64 MB heap-growth limit.

## Benchmarking

```ts
const recorder = new BenchmarkRecorder();
recorder.record("cold-start", 180);
recorder.record("cold-start", 160);
console.log(recorder.report());
```

Report median and P95, cold and warm separately. Keep machine, OS, Bun version, cache state, and fixtures identical between comparisons.
