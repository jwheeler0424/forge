import type { ForgeConfig, WorkspaceTaskConfig } from "../config/types.ts";

export interface TurboMigrationInput {
  pipeline?: Record<
    string,
    {
      dependsOn?: string[];
      inputs?: string[];
      outputs?: string[];
      cache?: boolean;
      persistent?: boolean;
    }
  >;
  tasks?: Record<
    string,
    {
      dependsOn?: string[];
      inputs?: string[];
      outputs?: string[];
      cache?: boolean;
      persistent?: boolean;
    }
  >;
}

export function convertTurboJson(input: TurboMigrationInput): ForgeConfig {
  const source = input.tasks ?? input.pipeline ?? {};
  const tasks: Record<string, WorkspaceTaskConfig> = {};

  for (const [name, task] of Object.entries(source)) {
    tasks[name] = {
      dependsOn: task.dependsOn,
      inputs: task.inputs,
      outputs: task.outputs,
      cache: task.cache ?? true,
      persistent: task.persistent,
    };
  }

  return { tasks };
}
