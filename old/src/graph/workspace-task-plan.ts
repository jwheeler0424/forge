import type { ForgeConfig } from "../config/types.ts";
import type { TaskNode } from "./task-runner.ts";
import type { WorkspacePackage } from "./workspace-dag.ts";

export interface WorkspaceTaskPlanOptions {
  packages: readonly Readonly<
    Omit<WorkspacePackage, "dependencies"> & {
      dependencies: readonly string[];
    }
  >[];
  scripts: ReadonlyMap<string, Readonly<Partial<Record<string, string>>>>;
  task: string;
  tasks?: ForgeConfig["tasks"];
  targetPackage?: string;
}

type PlanPackage = WorkspaceTaskPlanOptions["packages"][number];

const scriptName = /^[a-zA-Z0-9_][a-zA-Z0-9_.:-]*$/;

export function planWorkspaceTasks(options: WorkspaceTaskPlanOptions): TaskNode[] {
  const { packages, scripts, task, tasks, targetPackage } = options;
  const byName = new Map<string, PlanPackage>();
  for (const pkg of packages) {
    if (byName.has(pkg.name)) throw new Error(`Duplicate workspace package: ${pkg.name}`);
    byName.set(pkg.name, pkg);
  }

  const globPattern = (pattern: string) => {
    const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`^${escaped.replaceAll("*", ".*").replaceAll("?", ".")}$`);
  };
  const targets =
    targetPackage === undefined
      ? undefined
      : [
          ...new Set(
            targetPackage
              .split(",")
              .map((pattern) => pattern.trim())
              .filter(Boolean),
          ),
        ].flatMap((pattern) => {
          if (!pattern.includes("*") && !pattern.includes("?")) {
            const exact = byName.get(pattern);
            return exact ? [exact] : [];
          }
          const matcher = globPattern(pattern);
          return packages.filter((pkg) => matcher.test(pkg.name));
        });
  if (targetPackage !== undefined && (!targets || targets.length === 0)) {
    throw new Error(`Unknown workspace package: ${JSON.stringify(targetPackage)}`);
  }

  const hasScript = (name: string, script: string) => {
    const known = scripts.get(name);
    return known !== undefined && Object.hasOwn(known, script) && Boolean(known[script]);
  };

  const pending = new Map<string, [PlanPackage, string]>();
  const enqueue = (pkg: PlanPackage, script: string) => {
    const id = `${pkg.name}:${script}`;
    if (!pending.has(id)) pending.set(id, [pkg, script]);
    return id;
  };

  for (const pkg of targets ?? packages) {
    if (hasScript(pkg.name, task)) enqueue(pkg, task);
  }

  const nodes: TaskNode[] = [];
  for (const [id, [pkg, script]] of pending) {
    const config = tasks && Object.hasOwn(tasks, script) ? tasks[script] : undefined;
    const dependencies = new Set<string>();
    const addCaretDependencies = (prerequisite: string) => {
      const workspaceDependencies = new Set(pkg.dependencies);
      for (const name of workspaceDependencies) {
        const dependency = byName.get(name);
        if (!dependency) continue;
        if (hasScript(name, prerequisite)) {
          dependencies.add(enqueue(dependency, prerequisite));
        } else {
          for (const next of dependency.dependencies) workspaceDependencies.add(next);
        }
      }
    };

    if (config?.dependsOn === undefined) {
      addCaretDependencies(script);
    } else {
      for (const [index, reference] of config.dependsOn.entries()) {
        const caret = reference.startsWith("^");
        const prerequisite = caret ? reference.slice(1) : reference;
        if (!scriptName.test(prerequisite) || prerequisite !== prerequisite.trim()) {
          throw new Error(
            `Unsupported dependency ${JSON.stringify(reference)} in tasks.${script}.dependsOn[${index}]; ` +
              "expected a local script name or ^script (package-qualified references and patterns are unsupported)",
          );
        }
        if (caret) {
          addCaretDependencies(prerequisite);
        } else {
          if (!hasScript(pkg.name, prerequisite)) {
            throw new Error(
              `Workspace task ${id} requires missing script ${JSON.stringify(prerequisite)}`,
            );
          }
          dependencies.add(enqueue(pkg, prerequisite));
        }
      }
    }

    nodes.push({
      name: pkg.name,
      task: script,
      dependsOn: [...dependencies],
      root: pkg.root,
      cache: config?.cache !== false,
      persistent: config?.persistent,
      inputs: config?.inputs?.slice(),
      outputs: config?.outputs?.slice(),
    });
  }
  return nodes;
}
