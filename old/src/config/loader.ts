import { resolve } from "node:path";

import { mergeForgeConfigs } from "./merger.ts";
import { parseConfigFile } from "./parsers.ts";
import type { ForgeConfig } from "./types.ts";

export interface LoadForgeConfigOptions {
  root?: string;
  configPath?: string;
  workspace?: string;
}

const configNames = [
  "forge.config.ts",
  "forge.config.mts",
  "forge.config.js",
  "forge.config.mjs",
  "forge.config.json",
  "forge.config.jsonc",
  "forge.config.toml",
];

async function exists(path: string): Promise<boolean> {
  return Bun.file(path).exists();
}

async function findConfig(dir: string, dotConfig = false): Promise<string | undefined> {
  const names = dotConfig
    ? ["forge.ts", "forge.mts", "forge.js", "forge.mjs", "forge.json", "forge.jsonc", "forge.toml"]
    : configNames;

  for (const name of names) {
    const path = dotConfig ? `${dir}/.config/${name}` : `${dir}/${name}`;
    if (await exists(path)) return path;
  }
  return undefined;
}

function normalizeRoot(root?: string): string {
  return resolve(root ?? process.cwd()).replaceAll("\\", "/");
}

async function workspaceOverrides(root: string): Promise<string[]> {
  const packagePath = `${root}/package.json`;
  if (!(await exists(packagePath))) return [];

  const packageJson = (await Bun.file(packagePath).json()) as {
    workspaces?: string[] | { packages?: string[] };
  };
  const patterns = Array.isArray(packageJson.workspaces)
    ? packageJson.workspaces
    : (packageJson.workspaces?.packages ?? []);

  const files: string[] = [];
  for (const pattern of patterns) {
    const glob = new Bun.Glob(`${pattern}/forge.config.{ts,mts,js,mjs,json,jsonc,toml}`);
    for await (const file of glob.scan({ cwd: root, absolute: true, onlyFiles: true })) {
      files.push(file.replaceAll("\\", "/"));
    }

    const dotGlob = new Bun.Glob(`${pattern}/.config/forge.{ts,mts,js,mjs,json,jsonc,toml}`);
    for await (const file of dotGlob.scan({ cwd: root, absolute: true, onlyFiles: true })) {
      files.push(file.replaceAll("\\", "/"));
    }
  }

  return [...new Set(files)].sort();
}

export async function loadForgeConfig(options: LoadForgeConfigOptions = {}): Promise<ForgeConfig> {
  const root = normalizeRoot(options.root);
  const configs: ForgeConfig[] = [];

  if (options.configPath) {
    const explicit = await parseConfigFile(
      Bun.resolveSync(".", options.configPath).replaceAll("\\", "/"),
    );
    configs.push(explicit);
  } else {
    for (const workspaceConfig of await workspaceOverrides(root)) {
      if (!options.workspace || workspaceConfig.includes(`/${options.workspace}/`)) {
        configs.push(await parseConfigFile(workspaceConfig));
      }
    }

    const dotConfig = await findConfig(root, true);
    if (dotConfig) configs.push(await parseConfigFile(dotConfig));

    const rootConfig = await findConfig(root);
    if (rootConfig) configs.push(await parseConfigFile(rootConfig));
  }

  return mergeForgeConfigs({}, ...configs);
}
