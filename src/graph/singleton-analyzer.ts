import type { HotSwapPolicy } from "../config/types.ts";
import { ModuleGraph } from "./module-graph.ts";

export type UpdateAction = "restart" | "hot-swap";

export class SingletonAnalyzer {
  constructor(
    private readonly graph: ModuleGraph,
    private readonly policy: HotSwapPolicy,
  ) {}

  classify(changedFiles: readonly string[]): UpdateAction {
    for (const file of changedFiles) {
      if (this.matches(file, this.policy.forceRestart) || this.isConfigFile(file)) {
        return "restart";
      }

      if (this.matches(file, this.policy.forceHotSwap)) {
        continue;
      }

      if (this.reachesSingleton(file) || this.matches(file, this.policy.singletonPatterns)) {
        return "restart";
      }
    }

    return "hot-swap";
  }

  private reachesSingleton(file: string): boolean {
    for (const reachable of this.graph.forwardClosure(file)) {
      if (this.matches(reachable, this.policy.singletonPatterns)) return true;
    }
    return false;
  }

  private isConfigFile(file: string): boolean {
    return /(^|\/)(forge\.config\.[^/]+|\.env[^/]*|package\.json|bunfig\.toml)$/.test(
      file.replaceAll("\\", "/"),
    );
  }

  private matches(file: string, patterns: readonly string[]): boolean {
    const normalized = file.replaceAll("\\", "/");
    return patterns.some((pattern) => {
      const glob = pattern
        .replace(/[.+^${}()|\\]/g, "\\$&")
        .replaceAll("**", ".*")
        .replaceAll("*", "[^/]*")
        .replaceAll("?", ".");
      return new RegExp(`^${glob}$`).test(normalized) || normalized.includes(pattern);
    });
  }
}
