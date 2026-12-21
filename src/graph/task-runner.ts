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

export class WorkspaceTaskRunner {
  constructor(private readonly options: WorkspaceTaskRunnerOptions) {}

  async run(nodes: readonly TaskNode[], executor: TaskExecutor): Promise<void> {
    const byId = new Map<string, TaskNode>();
    for (const node of nodes) {
      const id = `${node.name}:${node.task}`;
      if (byId.has(id)) throw new Error(`Duplicate workspace task: ${id}`);
      byId.set(id, node);
    }

    const state = new Map<string, "pending" | "running" | "done">();
    const running = new Map<string, Promise<void>>();
    for (const id of byId.keys()) state.set(id, "pending");

    const visit = async (id: string, chain: Set<string>): Promise<void> => {
      const node = byId.get(id);
      if (!node) throw new Error(`Unknown workspace task dependency: ${id}`);
      if (state.get(id) === "done") return;
      if (chain.has(id)) {
        throw new Error(`Workspace task cycle detected at ${id}`);
      }
      if (state.get(id) === "running") {
        await running.get(id);
        return;
      }

      chain.add(id);
      for (const dependency of node.dependsOn ?? []) {
        await visit(dependency, chain);
      }
      chain.delete(id);

      if (state.get(id) === "done") return;
      const active = running.get(id);
      if (active) return active;

      state.set(id, "running");
      const execution = this.runCached(node, executor);
      running.set(id, execution);
      await execution;
      running.delete(id);
      state.set(id, "done");
    };

    const roots = [...byId.keys()];
    const limit = Math.max(1, this.options.parallelism ?? 1);
    let cursor = 0;

    const worker = async () => {
      while (cursor < roots.length) {
        const id = roots[cursor++];
        if (id) await visit(id, new Set());
      }
    };

    await Promise.all(Array.from({ length: Math.min(limit, roots.length) }, () => worker()));
  }

  private async runCached(node: TaskNode, executor: TaskExecutor): Promise<void> {
    if (node.persistent || node.cache === false) {
      await executor(node);
      return;
    }

    const packageRoot = node.root ?? this.options.root;
    const inputPaths = await this.resolveInputs(packageRoot, node.inputs);
    const key = await this.options.cache.computeKey({
      task: `${node.name}:${node.task}`,
      inputs: inputPaths,
      env: node.env,
      toolVersion: Bun.version,
    });

    const cached = await this.options.cache.restore(key);
    if (cached) {
      for (const [path, content] of Object.entries(cached)) {
        await Bun.write(`${packageRoot}/${path}`, content);
      }
      return;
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
