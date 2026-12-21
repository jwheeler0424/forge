# Workspace Tasks and Caching

## Workspace Discovery

`WorkspaceDag.discover(root)` reads root workspaces and package manifests.

```ts
const dag = await WorkspaceDag.discover(process.cwd());
console.log(dag.topologicalOrder());
```

## Task Nodes

```ts
interface TaskNode {
  name: string;
  task: string;
  dependsOn?: string[];
  inputs?: string[];
  outputs?: string[];
  cache?: boolean;
  persistent?: boolean;
  env?: Record<string, string | undefined>;
  root?: string;
}
```

## Run Tasks

```ts
const runner = new WorkspaceTaskRunner({
  root: process.cwd(),
  cache: new ContentCache(".forge/cache"),
  parallelism: 4,
});

await runner.run([
  { name: "shared", task: "build", cache: true },
  { name: "api", task: "build", dependsOn: ["shared:build"], cache: true },
], async (node) => {
  console.log(`Executing ${node.name}:${node.task}`);
});
```

## Scheduling

The runner:

- Rejects duplicate package/task nodes
- Rejects unknown dependencies
- Rejects cycles
- Executes dependencies before dependents
- Runs independent tasks with bounded parallelism
- Waits for an in-flight dependency instead of misclassifying it as a cycle

## Cache

Cache keys include:

- Task name
- Sorted input paths and content hashes
- Sorted environment values
- Bun version

If `cache: false`, the runner always executes.

Persistent tasks should set `cache: false`.

## Cache Restoration

Cached files are written relative to the package root. A cache entry includes a `.forge-cache.json` marker.

No marker means a cache miss.

## CLI

```bash
forge run build
```

Forge discovers package scripts and invokes `bun run <task>` inside each package directory.
