# Benchmarking

Forge includes `BenchmarkRecorder` for reproducible cold/warm timing data.

```ts
import { BenchmarkRecorder } from "@designersimage/forge";

const benchmark = new BenchmarkRecorder();
benchmark.record("cold-start", coldStartMs);
benchmark.record("warm-build", warmBuildMs);

console.log(benchmark.report());
```

Release comparisons must use the same fixture, machine, Bun version, cache state, and output shape for both Forge and the baseline tool. Report median and P95, cold and warm separately, and include memory usage for workspace-heavy fixtures.
