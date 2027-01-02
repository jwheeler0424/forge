export interface WorkspacePackage {
  name: string;
  root: string;
  dependencies: string[];
}

export class WorkspaceDag {
  private readonly edges = new Map<string, Set<string>>();

  private constructor(
    readonly packages: WorkspacePackage[],
    readonly root: string,
  ) {
    for (const pkg of packages) {
      this.edges.set(pkg.name, new Set());
      for (const dependency of pkg.dependencies) {
        if (packages.some((candidate) => candidate.name === dependency)) {
          this.edges.get(pkg.name)?.add(dependency);
        }
      }
    }
  }

  static async discover(root: string): Promise<WorkspaceDag> {
    const packagePath = `${root}/package.json`;
    const rootPackage = (await Bun.file(packagePath).json()) as {
      workspaces?: string[] | { packages?: string[] };
      dependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
      optionalDependencies?: Record<string, string>;
    };

    const patterns = Array.isArray(rootPackage.workspaces)
      ? rootPackage.workspaces
      : (rootPackage.workspaces?.packages ?? []);

    const packages: WorkspacePackage[] = [];
    for (const pattern of patterns) {
      const glob = new Bun.Glob(`${pattern}/package.json`);
      for await (const file of glob.scan({ cwd: root, absolute: true, onlyFiles: true })) {
        const normalized = file.replaceAll("\\", "/");
        const packageJson = (await Bun.file(normalized).json()) as {
          name?: string;
          dependencies?: Record<string, string>;
          devDependencies?: Record<string, string>;
          peerDependencies?: Record<string, string>;
          optionalDependencies?: Record<string, string>;
        };
        if (!packageJson.name) continue;
        const directory = normalized.slice(0, normalized.lastIndexOf("/"));
        packages.push({
          name: packageJson.name,
          root: directory,
          dependencies: [
            ...Object.keys(packageJson.dependencies ?? {}),
            ...Object.keys(packageJson.devDependencies ?? {}),
            ...Object.keys(packageJson.peerDependencies ?? {}),
            ...Object.keys(packageJson.optionalDependencies ?? {}),
          ].filter(
            (name, index, names) => name !== packageJson.name && names.indexOf(name) === index,
          ),
        });
      }
    }

    return new WorkspaceDag(
      [...packages].sort((left, right) => left.name.localeCompare(right.name)),
      root,
    );
  }

  async addEdge(from: string, to: string): Promise<void> {
    if (!this.edges.has(from) || !this.edges.has(to)) {
      throw new Error(`Unknown workspace package in DAG edge: ${from} -> ${to}`);
    }
    this.edges.get(from)?.add(to);
    if (this.hasCycle()) {
      this.edges.get(from)?.delete(to);
      throw new Error(`Workspace cycle detected: ${from} -> ${to}`);
    }
  }

  topologicalOrder(): string[] {
    const state = new Map<string, "visiting" | "visited">();
    const order: string[] = [];

    const visit = (name: string) => {
      const current = state.get(name);
      if (current === "visiting") throw new Error(`Workspace cycle detected at ${name}`);
      if (current === "visited") return;

      state.set(name, "visiting");
      for (const dependency of this.edges.get(name) ?? []) visit(dependency);
      state.set(name, "visited");
      order.push(name);
    };

    for (const pkg of this.packages) visit(pkg.name);
    return order;
  }

  hasCycle(): boolean {
    try {
      this.topologicalOrder();
      return false;
    } catch (error) {
      return error instanceof Error && error.message.startsWith("Workspace cycle detected");
    }
  }
}
