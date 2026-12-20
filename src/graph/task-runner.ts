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
    if (node.cache === false) {
      await executor(node);
      return;
    }

    const key = await this.options.cache.computeKey({
      task: `${node.name}:${node.task}`,
      inputs: node.inputs ?? [node.name, node.task],
      env: node.env,
      toolVersion: Bun.version,
    });

    const cached = await this.options.cache.restore(key);
    if (cached) return;

    await executor(node);

    const files: Record<string, string> = {};
    for (const output of node.outputs ?? []) {
      const glob = new Bun.Glob(output);
      for await (const file of glob.scan({ cwd: this.options.root, onlyFiles: true })) {
        files[file.replaceAll("\\", "/")] = await Bun.file(`${this.options.root}/${file}`).text();
      }
    }
    await this.options.cache.save(key, files);
  }
}
