#!/usr/bin/env bun

import { dirname, resolve } from "node:path";

import { FORGE_VERSION } from "../src/index.ts";
import { loadForgeConfig } from "../src/config/loader.ts";
import { createTypeScriptBridge } from "../src/core/ts-bridge.ts";
import { ForgeDevServer } from "../src/dev/server.ts";
import { WorkspaceDag } from "../src/graph/workspace-dag.ts";
import { WorkspaceTaskRunner } from "../src/graph/task-runner.ts";
import { ContentCache } from "../src/build/cache.ts";
import { buildProject } from "../src/build/bundler.ts";
import { TopologyCompiler } from "../src/build/topology-compiler.ts";
import { convertViteConfig } from "../src/migration/vite.ts";
import { convertTurboJson } from "../src/migration/turborepo.ts";
import { pathToFileURL } from "node:url";

const commands = new Set(["dev", "build", "start", "run", "check", "graph", "migrate"]);

function usage(): string {
  return `Forge ${FORGE_VERSION}\n\nUsage: forge <command> [options]\n\nCommands:\n  dev      Start the development server\n  build    Build the configured project\n  start    Start built output\n  run      Run a workspace task\n  check    Verify types and client/server boundaries\n  graph    Inspect the workspace and module graphs\n  migrate  Convert Vite or Turborepo config to Forge config\n`;
}

export async function mainAsync(args: string[] = Bun.argv.slice(2)): Promise<number> {
  let explicitConfigPath: string | undefined;
  const configIndex = args.indexOf("--config");
  if (configIndex !== -1) {
    const configPath = args[configIndex + 1];
    if (!configPath) {
      console.error("Missing value for --config");
      return 1;
    }

    explicitConfigPath = configPath;
    try {
      await loadForgeConfig({ root: process.cwd(), configPath });
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      return 1;
    }

    args = args.filter((_, index) => index !== configIndex && index !== configIndex + 1);
  }

  if (args[0] === "migrate") {
    const fromIndex = args.indexOf("--from");
    const outputIndex = args.indexOf("--output");
    const source = fromIndex >= 0 ? args[fromIndex + 1] : undefined;
    const output =
      outputIndex >= 0 ? (args[outputIndex + 1] ?? "forge.config.json") : "forge.config.json";

    if (source !== "vite" && source !== "turborepo") {
      console.error("Migration source must be vite or turborepo");
      return 1;
    }

    try {
      let converted;
      if (source === "turborepo") {
        const turbo = await Bun.file(`${process.cwd()}/turbo.json`).json();
        converted = convertTurboJson(turbo);
      } else {
        const jsonConfig = `${process.cwd()}/vite.config.json`;
        if (await Bun.file(jsonConfig).exists()) {
          converted = convertViteConfig(await Bun.file(jsonConfig).json());
        } else {
          const candidates = [
            "vite.config.ts",
            "vite.config.mts",
            "vite.config.js",
            "vite.config.mjs",
          ];
          const configPath = candidates
            .map((name) => `${process.cwd()}/${name}`)
            .find((path) => Bun.file(path).size > 0);
          if (!configPath) throw new Error("vite.config.ts, .mts, .js, .mjs, or .json not found");
          const url = pathToFileURL(configPath);
          url.searchParams.set("forge-migrate", crypto.randomUUID());
          const module = await import(url.href);
          converted = convertViteConfig((module.default ?? module) as never);
        }
      }

      await Bun.write(resolve(process.cwd(), output), JSON.stringify(converted, null, 2));
      console.log(`Converted ${source} config to ${output}`);
      return 0;
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      return 1;
    }
  }

  if (["dev", "build", "start", "run", "check", "graph", "migrate"].includes(args[0] ?? "")) {
    let config;
    try {
      config = await loadForgeConfig({ root: process.cwd(), configPath: explicitConfigPath });
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      return 1;
    }

    const command = args[0];
    const rest = args.slice(1);
    const projectRoot = explicitConfigPath ? dirname(resolve(explicitConfigPath)) : process.cwd();

    if (command === "dev") {
      await new ForgeDevServer({ config, root: projectRoot }).start();
      return 0;
    }

    if (command === "build") {
      const entrypoints = Object.values(config.topology?.services ?? {})
        .map((service) => `${projectRoot}/${service.entry}`)
        .filter((entrypoint) => Bun.file(entrypoint).size > 0);
      if (entrypoints.length === 0) {
        console.error("No build entrypoints found in topology configuration");
        return 1;
      }

      const result = await buildProject({
        entrypoints,
        outdir: `${projectRoot}/dist`,
        target: "bun",
        development: config.mode === "development",
      });
      if (!result.success) {
        console.error("Forge build failed");
        return 1;
      }

      if (config.topology) {
        await new TopologyCompiler(projectRoot).emit(config.topology);
      }
      return 0;
    }

    if (command === "start") {
      const candidates = [`${projectRoot}/dist/monolith.js`, `${projectRoot}/dist/index.js`];
      const entry = candidates.find((path) => Bun.file(path).size > 0);
      if (!entry) {
        console.error("No built entrypoint found under dist/");
        return 1;
      }
      const processHandle = Bun.spawn(["bun", "run", entry], {
        stdout: "inherit",
        stderr: "inherit",
        stdin: "inherit",
      });
      return processHandle.exited;
    }

    if (command === "run") {
      const task = rest[0];
      if (!task) {
        console.error("Missing task name");
        return 1;
      }

      try {
        const dag = await WorkspaceDag.discover(projectRoot);
        const nodes = [];
        for (const pkg of dag.packages) {
          const packageJson = (await Bun.file(`${pkg.root}/package.json`).json()) as {
            scripts?: Record<string, string>;
          };
          if (!packageJson.scripts?.[task]) continue;
          nodes.push({
            name: pkg.name,
            task,
            dependsOn: pkg.dependencies
              .filter((dependency) =>
                dag.packages.some((candidate) => candidate.name === dependency),
              )
              .map((dependency) => `${dependency}:${task}`),
            cache: config.tasks?.[task]?.cache !== false,
            root: pkg.root,
            inputs: config.tasks?.[task]?.inputs,
            outputs: config.tasks?.[task]?.outputs,
          });
        }

        if (nodes.length === 0) {
          console.error(`No workspace package defines task: ${task}`);
          return 1;
        }

        const runner = new WorkspaceTaskRunner({
          root: projectRoot,
          cache: new ContentCache(`${projectRoot}/${config.cache?.dir ?? ".forge/cache"}`),
          parallelism: 4,
        });

        await runner.run(nodes, async (node) => {
          const pkg = dag.packages.find((candidate) => candidate.name === node.name);
          if (!pkg) throw new Error(`Unknown workspace package: ${node.name}`);
          const packageJson = (await Bun.file(`${pkg.root}/package.json`).json()) as {
            scripts?: Record<string, string>;
          };
          if (!packageJson.scripts?.[node.task]) return;
          const processHandle = Bun.spawn(["bun", "run", node.task], {
            stdout: "inherit",
            stderr: "inherit",
            stdin: "inherit",
            cwd: pkg.root,
          });
          const exitCode = await processHandle.exited;
          if (exitCode !== 0)
            throw new Error(`Task ${node.name}:${node.task} failed with exit code ${exitCode}`);
        });
        return 0;
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        return 1;
      }
    }

    if (command === "check") {
      const bridge = await createTypeScriptBridge();
      return bridge.check(rest);
    }

    if (command === "graph") {
      try {
        const dag = await WorkspaceDag.discover(projectRoot);
        console.log(dag.topologicalOrder().join(" -> "));
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
      }
      return 0;
    }
  }

  return main(args);
}

export function main(args: string[] = Bun.argv.slice(2)): number {
  const [command, ...rest] = args;

  if (!command || command === "--help" || command === "-h") {
    console.log(usage());
    return 0;
  }

  if (command === "--version" || command === "-v") {
    console.log(FORGE_VERSION);
    return 0;
  }

  if (!commands.has(command)) {
    console.error(`Unknown command: ${command}`);
    console.log(usage());
    return 1;
  }

  console.log(`forge ${command}${rest.length ? ` ${rest.join(" ")}` : ""}`);
  return 0;
}

if (import.meta.main) {
  const exitCode = await mainAsync();
  if (exitCode !== 0) process.exit(exitCode);
}
