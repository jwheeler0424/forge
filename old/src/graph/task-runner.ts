import type { ContentCache } from "../build/cache.ts";

export interface TaskNode {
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

export interface WorkspaceTaskRunnerOptions {
  root: string;
  cache: ContentCache;
  parallelism?: number;
}

export type TaskExecutor = (node: TaskNode) => void | Promise<void>;

function planTasks(byId: ReadonlyMap<string, TaskNode>) {
  const prerequisites = new Map<string, string[]>();
  const remaining = new Map<string, number>();
  const dependents = new Map<string, string[]>();
  const ready: string[] = [];

  for (const [id, node] of byId) {
    const dependencies = [...new Set(node.dependsOn)].sort();
    prerequisites.set(id, dependencies);
    remaining.set(id, dependencies.length);
    if (dependencies.length === 0) ready.push(id);
    for (const dependency of dependencies) {
      if (!byId.has(dependency)) {
        throw new Error(`Unknown workspace task dependency: ${dependency}`);
      }
      const downstream = dependents.get(dependency);
      if (downstream) downstream.push(id);
      else dependents.set(dependency, [id]);
    }
  }

  const unchecked = new Map(remaining);
  const reachable = [...ready];
  for (const id of reachable) {
    for (const dependent of dependents.get(id) ?? []) {
      const count = unchecked.get(dependent)! - 1;
      unchecked.set(dependent, count);
      if (count === 0) reachable.push(dependent);
    }
  }

  if (reachable.length !== byId.size) {
    let id = [...unchecked].find(([, count]) => count > 0)![0];
    const visited = new Set<string>();
    while (!visited.has(id)) {
      visited.add(id);
      id = prerequisites.get(id)!.find((dependency) => unchecked.get(dependency)! > 0)!;
    }
    throw new Error(`Workspace task cycle detected at ${id}`);
  }

  return { prerequisites, remaining, dependents, ready };
}

export class WorkspaceTaskRunner {
  constructor(private readonly options: WorkspaceTaskRunnerOptions) {}

  async run(nodes: readonly TaskNode[], executor: TaskExecutor): Promise<void> {
    const byId = new Map<string, TaskNode>();
    for (const node of nodes) {
      const id = `${node.name}:${node.task}`;
      if (byId.has(id)) throw new Error(`Duplicate workspace task: ${id}`);
      byId.set(id, node);
    }

    const { prerequisites, remaining, dependents, ready } = planTasks(byId);
    const cacheKeys = new Map<string, string>();
    const limit = Math.max(1, Math.floor(this.options.parallelism ?? 1) || 1);
    ready.sort().reverse();

    await new Promise<void>((resolve, reject) => {
      let active = 0;
      let failure: { reason: unknown } | undefined;

      const execute = async (id: string) => {
        try {
          const dependencyKeys = prerequisites
            .get(id)!
            .map((dependency) => cacheKeys.get(dependency));
          const key = await this.runCached(byId.get(id)!, executor, dependencyKeys);
          if (key !== undefined) cacheKeys.set(id, key);
          if (!failure) {
            const previousSize = ready.length;
            for (const dependent of dependents.get(id) ?? []) {
              const count = remaining.get(dependent)! - 1;
              remaining.set(dependent, count);
              if (count === 0) ready.push(dependent);
            }
            if (ready.length !== previousSize) ready.sort().reverse();
          }
        } catch (reason) {
          failure ??= { reason };
        }
        active--;
        dispatch();
      };

      const dispatch = () => {
        while (!failure && active < limit && ready.length > 0) {
          active++;
          void execute(ready.pop()!);
        }
        if (active === 0) {
          if (failure) reject(failure.reason);
          else resolve();
        }
      };

      dispatch();
    });
  }

  private async runCached(
    node: TaskNode,
    executor: TaskExecutor,
    dependencyKeys: readonly (string | undefined)[],
  ): Promise<string | undefined> {
    if (node.persistent || node.cache === false || dependencyKeys.includes(undefined)) {
      await executor(node);
      return undefined;
    }

    const packageRoot = node.root ?? this.options.root;
    const inputPaths = await this.resolveInputs(packageRoot, node.inputs);
    const ownKey = await this.options.cache.computeKey({
      task: `${node.name}:${node.task}`,
      inputs: inputPaths,
      env: node.env,
      toolVersion: Bun.version,
      platform: process.platform,
      architecture: process.arch,
    });
    const key = dependencyKeys.length
      ? new Bun.CryptoHasher("sha256")
          .update(JSON.stringify([ownKey, dependencyKeys]))
          .digest("hex")
      : ownKey;

    const cached = await this.options.cache.restore(key);
    if (cached) {
      for (const [path, content] of Object.entries(cached)) {
        await Bun.write(`${packageRoot}/${path}`, content);
      }
      return key;
    }

    await executor(node);

    const files: Record<string, string> = {};
    for (const output of node.outputs ?? []) {
      const glob = new Bun.Glob(output);
      for await (const file of glob.scan({ cwd: packageRoot, onlyFiles: true })) {
        files[file.replaceAll("\\", "/")] = await Bun.file(`${packageRoot}/${file}`).text();
      }
    }
    await this.options.cache.save(key, files);
    return key;
  }

  private async resolveInputs(root: string, patterns?: readonly string[]): Promise<string[]> {
    try {
      if (!patterns || patterns.length === 0) {
        const paths: string[] = [];
        for (const pattern of [
          "package.json",
          "src/**",
          "app/**",
          "pages/**",
          "bunfig.toml",
          "bun.lock",
          "bun.lockb",
          "package-lock.json",
          "pnpm-lock.yaml",
          "yarn.lock",
          "forge.config.*",
        ]) {
          const glob = new Bun.Glob(pattern);
          for await (const file of glob.scan({ cwd: root, onlyFiles: true })) {
            paths.push(`${root}/${file}`.replaceAll("\\", "/"));
          }
        }
        return [...new Set(paths)].sort();
      }

      const paths: string[] = [];
      for (const pattern of patterns) {
        const absolute = pattern.startsWith("/") || /^[A-Za-z]:[\\/]/.test(pattern);
        if (absolute) {
          paths.push(pattern);
          continue;
        }
        const glob = new Bun.Glob(pattern);
        for await (const file of glob.scan({ cwd: root, onlyFiles: true })) {
          paths.push(`${root}/${file}`.replaceAll("\\", "/"));
        }
      }
      return [...new Set(paths)].sort();
    } catch (error) {
      if (error instanceof Error && error.message.includes("ENOENT")) return [];
      throw error;
    }
  }
}
