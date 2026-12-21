#!/usr/bin/env bun

import { dirname, relative, resolve } from "node:path";

import { FORGE_VERSION } from "../src/index.ts";
import { loadForgeConfig } from "../src/config/loader.ts";
import { createTypeScriptBridge } from "../src/core/ts-bridge.ts";
import { ForgeDevServer } from "../src/dev/server.ts";
import { detectFrameworks } from "../src/frameworks/detection.ts";
import { WorkspaceDag } from "../src/graph/workspace-dag.ts";
import { WorkspaceTaskRunner } from "../src/graph/task-runner.ts";
import { ContentCache } from "../src/build/cache.ts";
import { buildProject } from "../src/build/bundler.ts";
import { ForgePluginHost } from "../src/core/plugin-host.ts";
import type { ForgePlugin } from "../src/core/plugin-types.ts";
import { TopologyCompiler } from "../src/build/topology-compiler.ts";
import { convertViteConfig } from "../src/migration/vite.ts";
import { convertTurboJson } from "../src/migration/turborepo.ts";
import { pathToFileURL } from "node:url";

const commands = new Set(["dev", "build", "start", "run", "check", "graph", "migrate"]);

function configuredPlugins(plugins: readonly unknown[] = []): ForgePluginHost | undefined {
  if (!plugins.length) return undefined;
  const host = new ForgePluginHost();
  for (const plugin of plugins) {
    if (
      !plugin ||
      typeof plugin !== "object" ||
      !("name" in plugin) ||
      typeof plugin.name !== "string"
    ) {
      throw new Error("Forge plugins must be objects with a name");
    }
    host.register(plugin as ForgePlugin);
  }
  return host;
}

function buildBrowserEntry(
  root: string,
  entry: string,
  pluginHost?: ForgePluginHost,
  development = false,
) {
  return buildProject({
    entrypoints: [resolve(root, entry)],
    outdir: resolve(root, "dist"),
    target: "browser",
    development,
    write: !development,
    root,
    pluginHost,
  });
}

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

    explicitConfigPath = resolve(configPath);
    try {
      await loadForgeConfig({ root: process.cwd(), configPath: explicitConfigPath });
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

    if (command === "dev" || command === "build" || command === "start") {
      const scriptName = config.frameworkScripts?.[command];
      if (scriptName) {
        try {
          const manifest = (await Bun.file(resolve(projectRoot, "package.json")).json()) as {
            scripts?: Record<string, string>;
          };
          const script = manifest.scripts?.[scriptName];
          if (typeof script !== "string" || !script.trim()) {
            throw new Error(
              `frameworkScripts.${command} refers to missing package script: ${scriptName}`,
            );
          }
          if (/^\s*(?:(?:bunx|bun x|bun run)\s+)?forge\s/.test(script)) {
            throw new Error(
              `frameworkScripts.${command} must point to a framework script, not Forge: ${scriptName}`,
            );
          }
          return await Bun.spawn([process.execPath, "run", scriptName, ...rest], {
            cwd: projectRoot,
            stdout: "inherit",
            stderr: "inherit",
            stdin: "inherit",
          }).exited;
        } catch (error) {
          console.error(error instanceof Error ? error.message : String(error));
          return 1;
        }
      }
    }

    if (command === "dev") {
      try {
        if (config.server?.html) {
          if (config.server.entry)
            throw new Error("Configure either server.html or server.entry, not both");
          const outdir = resolve(projectRoot, "dist");
          const entry = config.server.html;
          const pluginHost = configuredPlugins(config.plugins);
          const buildBrowser = async () => {
            const browser = await buildBrowserEntry(projectRoot, entry, pluginHost, true);
            if (!browser.success) throw new Error("Forge browser build failed");
            const assets = new Map(
              browser.outputs.map((output) => [
                `/${relative(outdir, resolve(outdir, output.path)).split(/[\\/]/).map(encodeURIComponent).join("/")}`,
                output,
              ]),
            );
            const page = browser.outputs.find((output) => output.type.startsWith("text/html"));
            if (!page) throw new Error("Forge browser build did not emit an HTML document");
            return { assets, page };
          };
          let current = await buildBrowser();
          let pending = Promise.resolve();
          const server = await new ForgeDevServer({
            config,
            root: projectRoot,
            async onChange(paths) {
              const rebuild = pending.then(buildBrowser);
              pending = rebuild.then(
                () => {},
                () => {},
              );
              try {
                current = await rebuild;
                return { type: "update", paths };
              } catch (error) {
                return {
                  type: "error",
                  paths,
                  message: error instanceof Error ? error.message : String(error),
                };
              }
            },
            fetch(request) {
              if (request.method !== "GET" && request.method !== "HEAD") {
                return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
              }
              const pathname = new URL(request.url).pathname;
              const asset = pathname === "/" ? current.page : current.assets.get(pathname);
              if (!asset) return new Response("Not Found", { status: 404 });
              return new Response(request.method === "HEAD" ? null : asset, {
                headers: { "content-type": asset.type, "cache-control": "no-store" },
              });
            },
          }).start();
          console.log(`Forge dev server listening at ${server.url}`);
          return 0;
        }
        const entry = config.server?.entry;
        if (!entry) {
          const frameworks = await detectFrameworks(projectRoot);
          const detected = frameworks.length ? ` Detected: ${frameworks.join(", ")}.` : "";
          throw new Error(
            `No application entry for forge dev.${detected} Set server.entry for a Bun fetch handler or frameworkScripts.dev to run your existing framework compiler.`,
          );
        }
        const module = await import(pathToFileURL(resolve(projectRoot, entry)).href);
        const handler = module.default;
        if (typeof handler !== "function" && typeof handler?.fetch !== "function") {
          throw new Error(
            `server.entry must default-export a fetch handler or an object with fetch: ${entry}`,
          );
        }
        const server = await new ForgeDevServer({
          config,
          root: projectRoot,
          fetch: typeof handler === "function" ? handler : handler.fetch.bind(handler),
        }).start();
        console.log(`Forge dev server listening at ${server.url}`);
        return 0;
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        return 1;
      }
    }

    if (command === "build") {
      let pluginHost: ForgePluginHost | undefined;
      try {
        pluginHost = configuredPlugins(config.plugins);
        if (config.server?.html) {
          if (config.server.entry || config.topology) {
            throw new Error(
              "Browser HTML builds cannot yet be combined with a server entry or topology",
            );
          }
          const browser = await buildBrowserEntry(projectRoot, config.server.html, pluginHost);
          return browser.success ? 0 : 1;
        }
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        return 1;
      }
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
        root: projectRoot,
        pluginHost,
      });
      if (!result.success) {
        console.error("Forge build failed");
        return 1;
      }

      if (config.topology) {
        await new TopologyCompiler(projectRoot).emit(config.topology);
        if (config.topology.mode === "monolith") {
          const monolith = await buildProject({
            entrypoints: [resolve(projectRoot, "dist/monolith.ts")],
            outdir: resolve(projectRoot, "dist"),
            root: projectRoot,
            pluginHost,
          });
          if (!monolith.success) return 1;
        }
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
        const packages = new Map(dag.packages.map((pkg) => [pkg.name, pkg]));
        const runnable = new Set<string>();
        for (const pkg of dag.packages) {
          const packageJson = (await Bun.file(`${pkg.root}/package.json`).json()) as {
            scripts?: Record<string, string>;
          };
          if (packageJson.scripts?.[task]) runnable.add(pkg.name);
        }

        const nodes = dag.packages
          .filter((pkg) => runnable.has(pkg.name))
          .map((pkg) => {
            const dependencies = new Set<string>();
            const visited = new Set<string>();
            const visitDependency = (name: string) => {
              if (runnable.has(name)) {
                dependencies.add(`${name}:${task}`);
                return;
              }
              if (visited.has(name)) return;
              visited.add(name);
              for (const dependency of packages.get(name)?.dependencies ?? []) {
                visitDependency(dependency);
              }
            };
            for (const dependency of pkg.dependencies) visitDependency(dependency);

            return {
              name: pkg.name,
              task,
              dependsOn: [...dependencies],
              cache: config.tasks?.[task]?.cache !== false,
              persistent: config.tasks?.[task]?.persistent,
              root: pkg.root,
              inputs: config.tasks?.[task]?.inputs,
              outputs: config.tasks?.[task]?.outputs,
            };
          });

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
          const processHandle = Bun.spawn(["bun", "run", node.task], {
            stdout: "inherit",
            stderr: "inherit",
            stdin: "inherit",
            cwd: node.root,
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
