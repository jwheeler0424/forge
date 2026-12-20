export type ModuleKind = "client" | "ssr" | "rsc" | "server" | "shared";

export interface ModuleGraphEdge {
  importer: string;
  target: string;
  kind: ModuleKind;
}

export class ModuleGraph {
  private readonly forward = new Map<string, Set<string>>();
  private readonly reverse = new Map<string, Set<string>>();

  addEdge(importer: string, target: string, kind: ModuleKind = "shared"): void {
    if (!this.forward.has(importer)) this.forward.set(importer, new Set());
    if (!this.reverse.has(target)) this.reverse.set(target, new Set());
    this.forward.get(importer)?.add(target);
    this.reverse.get(target)?.add(importer);
  }

  invalidate(files: readonly string[]): void {
    for (const file of files) {
      const targets = this.forward.get(file);
      if (targets) {
        for (const target of targets) {
          this.reverse.get(target)?.delete(file);
        }
        this.forward.delete(file);
      }

      const importers = this.reverse.get(file);
      if (importers) {
        for (const importer of importers) {
          this.forward.get(importer)?.delete(file);
        }
        this.reverse.delete(file);
      }
    }
  }

  forwardClosure(start: string): string[] {
    return this.closure(start, this.forward);
  }

  reverseClosure(start: string): string[] {
    return this.closure(start, this.reverse);
  }

  reverseImporters(start: string): string[] {
    const closure = this.reverseClosure(start);
    return closure.filter((file) => file !== start);
  }

  hasEdge(importer: string, target: string): boolean {
    return this.forward.get(importer)?.has(target) ?? false;
  }

  private closure(start: string, graph: Map<string, Set<string>>): string[] {
    const found = new Set<string>();
    const queue = [start];

    while (queue.length > 0) {
      const current = queue.shift();
      if (!current || found.has(current)) continue;
      found.add(current);
      for (const next of graph.get(current) ?? []) {
        if (!found.has(next)) queue.push(next);
      }
    }

    return [...found];
  }
}
