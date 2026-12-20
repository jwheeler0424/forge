import type { ForgeConfig } from "./types.ts";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mergeValues(lower: unknown, higher: unknown): unknown {
  if (Array.isArray(lower) && Array.isArray(higher)) {
    return [...lower, ...higher].filter((value, index, values) => {
      if (isRecord(value) && typeof (value as { name?: unknown }).name === "string") {
        const name = (value as { name: string }).name;
        return (
          values.findIndex((candidate) => isRecord(candidate) && candidate.name === name) === index
        );
      }
      return values.indexOf(value) === index;
    });
  }

  if (isRecord(lower) && isRecord(higher)) {
    const merged: Record<string, unknown> = { ...lower };
    for (const [key, value] of Object.entries(higher)) {
      merged[key] = key in merged ? mergeValues(merged[key], value) : value;
    }
    return merged;
  }

  return higher;
}

export function mergeForgeConfigs(...configs: Partial<ForgeConfig>[]): ForgeConfig {
  let result: ForgeConfig = {};

  for (const config of configs) {
    result = mergeValues(result, config) as ForgeConfig;
  }

  return result;
}
