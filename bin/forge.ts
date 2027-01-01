#!/usr/bin/env bun

import { dirname, extname, isAbsolute, relative, resolve, sep } from "node:path";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { rmSync, statSync, watch, type FSWatcher } from "node:fs";
import { tmpdir } from "node:os";

import { FORGE_VERSION } from "../src/index.ts";
import { loadForgeConfig } from "../src/config/loader.ts";
import { createTypeScriptBridge } from "../src/core/ts-bridge.ts";
import { ForgeDevServer } from "../src/dev/server.ts";
import type { HmrPayload } from "../src/dev/hmr-hub.ts";
import { buildTanStackStart, tanstackStartPlugin } from "../src/plugins/tanstack-start.ts";
import { servePublicFile } from "../src/plugins/tanstack-start-assets.ts";
import { resolveStartBasePaths } from "../src/plugins/tanstack-start-env-vars.ts";
import { runMiddlewareResolutionWorker } from "../src/plugins/tanstack-start-middleware.ts";
import { prerenderStartPaths } from "../src/plugins/tanstack-start-prerender.ts";
import { tanstackRouterWatchDirectories } from "../src/plugins/tanstack-router.ts";
import { BrowserReload } from "../src/dev/browser-reload.ts";
import { ordinaryStartReactUpdate } from "../src/dev/start-react-refresh.ts";
import { flightStartReactUpdate } from "../src/dev/flight-refresh-rebase.ts";
import {
  isFlightProviderEdit,
  proveFlightProviderRevision,
} from "../src/dev/flight-provider-revision.ts";
import {
  ordinaryStartAssetPaths,
  ordinaryStartStylesheetUpdate,
  startFlightStylesheetUpdate,
} from "../src/dev/start-flight-css.ts";
import { detectFrameworks } from "../src/frameworks/detection.ts";
import { WorkspaceDag } from "../src/graph/workspace-dag.ts";
import { WorkspaceTaskRunner } from "../src/graph/task-runner.ts";
import { planWorkspaceTasks } from "../src/graph/workspace-task-plan.ts";
import { ContentCache, HttpRemoteCache } from "../src/build/cache.ts";
import { buildProject } from "../src/build/bundler.ts";
import { ForgePluginHost } from "../src/core/plugin-host.ts";
import type { ForgePlugin } from "../src/core/plugin-types.ts";
import { TopologyCompiler } from "../src/build/topology-compiler.ts";
import { runTopology } from "../src/build/topology-runtime.ts";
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
  reactCompiler = false,
) {
  return buildProject({
    entrypoints: [resolve(root, entry)],
    outdir: resolve(root, "dist"),
    target: "browser",
    development,
    publicPath: development ? "/" : undefined,
    write: !development,
    root,
    pluginHost,
    reactCompiler,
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

    const cliPluginHost = configuredPlugins(config.plugins);
    await cliPluginHost?.runConfigResolved(config);
    const nativeStart = config.plugins?.includes(tanstackStartPlugin);
    const appLifecycle = command === "dev" || command === "build" || command === "start";
    const startFlight = config.tanstackStart?.flight;
    const prerenderPaths = config.tanstackStart?.prerenderPaths;
    if (command === "build" && prerenderPaths?.length && !nativeStart) {
      console.error(
        "tanstackStart.prerenderPaths requires a Forge-managed tanstackStartPlugin build",
      );
      return 1;
    }
    if (appLifecycle && startFlight && !nativeStart) {
      console.error("TanStack Start Flight requires tanstackStartPlugin");
      return 1;
    }
    const routeStylesheets = config.tanstackStart?.routeStylesheets;
    if (
      appLifecycle &&
      !nativeStart &&
      (routeStylesheets !== undefined || config.tanstackStart?.lazyRouteCss)
    ) {
      console.error("Native Start route stylesheets require the tanstackStartPlugin");
      return 1;
    }
    if (
      appLifecycle &&
      !nativeStart &&
      (config.tanstackStart?.serverFunctionDirectory !== undefined ||
        config.tanstackStart?.serverFunctionModules?.length)
    ) {
      console.error("Native Start server functions require the tanstackStartPlugin");
      return 1;
    }

    if (nativeStart && appLifecycle) {
      try {
        if (
          config.frameworkScripts?.[command] ||
          config.server?.html ||
          config.server?.entry ||
          config.topology
        ) {
          throw new Error(
            "Native TanStack Start cannot be combined with a framework script, manual entry, or topology",
          );
        }
        const outdir = resolve(projectRoot, "dist");
        const { publicBase } = resolveStartBasePaths(config.tanstackStart?.base);
        const buildStart = (
          outputDir: string,
          flightDevGeneration?: string,
          flightProviderParcelGeneration?: string,
          provisionalMiddlewareFiles?: Set<string>,
        ) =>
          buildTanStackStart({
            root: projectRoot,
            outdir: outputDir,
            rustCompiler: config.tanstackStart?.rustCompiler,
            base: config.tanstackStart?.base,
            basepath: config.tanstackStart?.router?.basepath,
            serverFunctionModules: config.tanstackStart?.serverFunctionModules,
            serverFunctionDirectory: config.tanstackStart?.serverFunctionDirectory,
            reactCompiler: config.reactCompiler,
            flight: startFlight,
            flightDevGeneration,
            flightProviderParcelGeneration,
            routeStylesheets,
            dev: command === "dev",
            lazyRouteCss: command === "build" && config.tanstackStart?.lazyRouteCss,
            autoSplitRouteComponents:
              command === "build" && config.tanstackStart?.autoSplitRouteComponents,
            provisionalMiddlewareFiles,
          });
        if (command === "dev") {
          const scratch = await mkdtemp(resolve(tmpdir(), "forge-start-dev-"));
          const srcRoot = resolve(projectRoot, "src");
          const workspaceWatchers = new Map<string, FSWatcher>();
          const workspaceChanges = new Map<string, Set<string>>();
          const watchKey = (file: string) =>
            process.platform === "win32" ? file.toLowerCase() : file;
          let workspaceFiles = new Map<string, Set<string>>();
          let workspaceTimer: ReturnType<typeof setTimeout> | undefined;
          const cleanup = () => {
            clearTimeout(workspaceTimer);
            for (const watcher of workspaceWatchers.values()) watcher.close();
            rmSync(scratch, { recursive: true, force: true });
          };
          const buildGeneration = async (provisionalMiddlewareFiles?: Set<string>) => {
            const generation = await mkdtemp(resolve(scratch, "generation-"));
            try {
              const flightDevGeneration = startFlight
                ? crypto.randomUUID().replaceAll("-", "")
                : undefined;
              const { serverEntry, ...output } = await buildStart(
                generation,
                flightDevGeneration,
                undefined,
                provisionalMiddlewareFiles,
              );
              const {
                default: handler,
                withFlightRevision,
                withFlightDevResponse,
              } = await import(pathToFileURL(serverEntry).href);
              const fetch: (request: Request) => Promise<Response> | Response =
                handler.fetch.bind(handler);
              const assetPaths = startFlight
                ? []
                : await ordinaryStartAssetPaths(generation, publicBase);
              return {
                ...output,
                directory: generation,
                fetch,
                originalFetch: fetch,
                flightDevGeneration,
                withFlightDevResponse: withFlightDevResponse as
                  | ((
                      inject: (response: Response, nonce?: string) => Response,
                      run: () => ReturnType<typeof fetch>,
                    ) => ReturnType<typeof fetch>)
                  | undefined,
                withFlightRevision: withFlightRevision as
                  | ((
                      provider: unknown,
                      run: () => ReturnType<typeof fetch>,
                    ) => ReturnType<typeof fetch>)
                  | undefined,
                revisionUrl: undefined as string | undefined,
                assetPaths,
              };
            } catch (error) {
              await rm(generation, { recursive: true, force: true });
              throw error;
            }
          };
          try {
            let current = await buildGeneration();
            const canonicalSrcRoot = await realpath(srcRoot);
            let flightRefreshPins = [current];
            const flightGenerations = new Map<string, typeof current.fetch>();
            const flightRevisions = new Map<string, typeof current.fetch>();
            const flightRefreshAssets = new Map<string, string>();
            const ordinaryAssets = new Map<string, typeof current.fetch>();
            const publishAssets = (generation: typeof current) => {
              if (generation.flightDevPrefix)
                flightGenerations.set(generation.flightDevPrefix, generation.fetch);
              for (const path of generation.assetPaths) ordinaryAssets.set(path, generation.fetch);
            };
            publishAssets(current);
            let pending = Promise.resolve();
            const browserReload = new BrowserReload();
            const enqueue = <Result>(run: () => Promise<Result>) => {
              const rebuild = pending.then(run);
              pending = rebuild.then(
                () => {},
                () => {},
              );
              return rebuild;
            };
            const rebuild = async (paths: string[]): Promise<HmrPayload> => {
              let next: typeof current | undefined;
              let candidateDirectory: string | undefined;
              const provisionalMiddlewareFiles = new Set<string>();
              try {
                const pinned = current;
                if (
                  pinned.withFlightRevision &&
                  pinned.flightDevPrefix &&
                  isFlightProviderEdit(projectRoot, paths, pinned)
                ) {
                  candidateDirectory = await mkdtemp(resolve(scratch, "revision-"));
                  const candidate = {
                    ...(await buildStart(
                      candidateDirectory,
                      pinned.flightDevGeneration,
                      crypto.randomUUID().replaceAll("-", ""),
                      provisionalMiddlewareFiles,
                    )),
                    directory: candidateDirectory,
                  };
                  if (
                    candidate.flightProviderEntry &&
                    (await proveFlightProviderRevision(projectRoot, pinned, candidate))
                  ) {
                    const provider = await import(
                      pathToFileURL(candidate.flightProviderEntry).href
                    );
                    if (typeof provider.openFlight !== "function")
                      throw new Error("Invalid Flight revision provider");
                    const revisionUrl = `${pinned.flightDevPrefix}flight?forge-revision=${crypto.randomUUID().replaceAll("-", "")}`;
                    const scope = pinned.withFlightRevision;
                    const fetch: typeof pinned.fetch = (request) =>
                      scope(provider, () => pinned.originalFetch(request));
                    watchWorkspaceFiles(candidate.workspaceWatchFiles);
                    flightRevisions.set(revisionUrl, fetch);
                    current = { ...pinned, ...candidate, fetch, revisionUrl };
                    return { type: "update", paths, flightRevision: revisionUrl };
                  }
                  await rm(candidateDirectory, { recursive: true, force: true });
                  candidateDirectory = undefined;
                }
                next = await buildGeneration(provisionalMiddlewareFiles);
                const updateStylesheet = startFlight
                  ? startFlightStylesheetUpdate
                  : ordinaryStartStylesheetUpdate;
                const stylesheet = await updateStylesheet(paths, current, next);
                const flightRefresh =
                  startFlight && !stylesheet
                    ? await flightStartReactUpdate(paths, current, next, flightRefreshPins)
                    : undefined;
                const reactRefresh =
                  !startFlight && !stylesheet
                    ? await ordinaryStartReactUpdate(paths, current, next)
                    : flightRefresh?.patch;
                watchWorkspaceFiles(next.workspaceWatchFiles);
                publishAssets(next);
                if (flightRefresh) {
                  for (const [url, code] of flightRefresh.assets)
                    flightRefreshAssets.set(url, code);
                }
                if (next.flightRefreshGraph) {
                  if (stylesheet || flightRefresh) flightRefreshPins.push(next);
                  else flightRefreshPins = [next];
                } else {
                  flightRefreshPins = [];
                }
                current = next;
                return {
                  type: "update",
                  paths,
                  ...(stylesheet && { stylesheet }),
                  ...(reactRefresh && { reactRefresh }),
                };
              } catch (error) {
                if (candidateDirectory)
                  await rm(candidateDirectory, { recursive: true, force: true }).catch(() => {});
                if (next)
                  await rm(next.directory, { recursive: true, force: true }).catch(() => {});
                watchWorkspaceFiles([
                  ...current.workspaceWatchFiles,
                  ...provisionalMiddlewareFiles,
                ]);
                return {
                  type: "error",
                  message: error instanceof Error ? error.message : String(error),
                };
              }
            };
            const watchWorkspaceFiles = (files: readonly string[]) => {
              files = files.filter(
                (file) => !watchKey(file).startsWith(watchKey(canonicalSrcRoot + sep)),
              );
              const parents = new Set<string>();
              const watchedFiles = new Map<string, Set<string>>();
              for (const file of files) {
                let parent = dirname(file);
                while (true) {
                  try {
                    if (statSync(parent).isDirectory()) break;
                  } catch {}
                  const next = dirname(parent);
                  if (next === parent) throw new Error(`Cannot watch middleware path ${file}`);
                  parent = next;
                }
                parents.add(parent);
                const component = relative(parent, file).split(sep)[0]!;
                const key = watchKey(resolve(parent, component));
                const targets = watchedFiles.get(key) ?? new Set<string>();
                targets.add(file);
                watchedFiles.set(key, targets);
              }
              const added = new Map<string, FSWatcher>();
              try {
                for (const parent of parents) {
                  if (workspaceWatchers.has(parent)) continue;
                  const watcher = watch(parent, (_event, filename) => {
                    if (!filename) return;
                    const key = watchKey(resolve(parent, filename));
                    const targets = workspaceFiles.get(key);
                    if (!targets) return;
                    const snapshot = workspaceChanges.get(key) ?? new Set<string>();
                    for (const target of targets) snapshot.add(target);
                    workspaceChanges.set(key, snapshot);
                    clearTimeout(workspaceTimer);
                    workspaceTimer = setTimeout(() => {
                      const changes = [...workspaceChanges.values()];
                      workspaceChanges.clear();
                      void enqueue(async () => {
                        const paths = [...new Set(changes.flatMap((targets) => [...targets]))];
                        if (!paths.length) return;
                        const payload = await rebuild(paths);
                        browserReload.record(payload);
                        devServer.hmr.broadcast(payload);
                      });
                    }, 25);
                  });
                  watcher.on("error", () => {
                    watcher.close();
                    if (workspaceWatchers.get(parent) === watcher) workspaceWatchers.delete(parent);
                  });
                  added.set(parent, watcher);
                }
              } catch (error) {
                for (const watcher of added.values()) watcher.close();
                throw error;
              }
              for (const [parent, watcher] of workspaceWatchers) {
                if (parents.has(parent)) continue;
                watcher.close();
                workspaceWatchers.delete(parent);
              }
              for (const [parent, watcher] of added) workspaceWatchers.set(parent, watcher);
              workspaceFiles = watchedFiles;
            };
            const devServer = new ForgeDevServer({
              config,
              root: srcRoot,
              browserReload,
              async fetch(request) {
                const { pathname: path, search } = new URL(request.url);
                const publicFile = await servePublicFile(projectRoot, publicBase, request);
                if (publicFile) return publicFile;
                if (startFlight) {
                  if (new URLSearchParams(search).has("forge-revision")) {
                    const revision = flightRevisions.get(path + search);
                    if (!revision) return new Response(null, { status: 404 });
                    if (request.method !== "GET")
                      return new Response(null, { status: 405, headers: { allow: "GET" } });
                    return revision(request);
                  }
                  const patch = flightRefreshAssets.get(path + search);
                  if (patch && (request.method === "GET" || request.method === "HEAD"))
                    return new Response(request.method === "HEAD" ? null : patch, {
                      headers: {
                        "content-type": "text/javascript; charset=utf-8",
                        "cache-control": "no-store",
                      },
                    });
                  if (new URLSearchParams(search).has("forge-refresh-from"))
                    return new Response(null, { status: 404 });
                  const prefix = /^\/_forge\/start\/dev-[a-f0-9]{32}\//.exec(path)?.[0];
                  if (prefix)
                    return (
                      flightGenerations.get(prefix)?.(request) ??
                      new Response(null, { status: 404 })
                    );
                } else if (request.method === "GET" || request.method === "HEAD") {
                  const serveAsset = ordinaryAssets.get(path);
                  if (serveAsset) return serveAsset(request);
                }
                const { version } = browserReload.snapshot();
                const generation = current;
                if (generation.withFlightDevResponse) {
                  let injected = false;
                  const response = await generation.withFlightDevResponse(
                    (response, nonce) => {
                      return browserReload.injectResponse(
                        response,
                        version,
                        generation.refreshBootstrap,
                        generation.revisionUrl,
                        nonce,
                        () => {
                          injected = true;
                        },
                      );
                    },
                    () => generation.fetch(request),
                  );
                  // Middleware can replace or conceal a stream, so any injection makes
                  // the final response's cache provenance ambiguous, including 304s.
                  return injected
                    ? browserReload.finalizeInjectedResponse(response)
                    : browserReload.finalizeHtmlResponse(response);
                }
                const response = await generation.fetch(request);
                const prepared =
                  request.method === "HEAD"
                    ? response
                    : browserReload.injectResponse(
                        response,
                        version,
                        generation.refreshBootstrap,
                        generation.revisionUrl,
                      );
                return browserReload.finalizeHtmlResponse(prepared);
              },
              onChange(paths) {
                return enqueue(() => rebuild(paths.map((path) => `src/${path}`)));
              },
            });
            watchWorkspaceFiles(current.workspaceWatchFiles);
            await cliPluginHost?.runDevServer?.(devServer);
            const server = await devServer.start();
            process.once("exit", cleanup);
            console.log(`Forge dev server listening at ${server.url}`);
            return 0;
          } catch (error) {
            cleanup();
            throw error;
          }
        }
        if (command === "build") {
          const { serverEntry } = await buildStart(outdir);
          if (prerenderPaths?.length) {
            const { default: handler } = await import(pathToFileURL(serverEntry).href);
            await prerenderStartPaths({
              outdir,
              basepath: config.tanstackStart?.router?.basepath ?? config.tanstackStart?.base,
              handler,
              paths: prerenderPaths,
              crawlLinks: config.tanstackStart?.prerenderCrawlLinks,
              maxPages: config.tanstackStart?.prerenderMaxPages,
              maxRedirects: config.tanstackStart?.prerenderMaxRedirects,
            });
          }
          return 0;
        }
        const serverEntry = resolve(outdir, "server.mjs");
        if (!(await Bun.file(serverEntry).exists()))
          throw new Error("Run forge build before forge start");
        const { default: handler } = await import(pathToFileURL(serverEntry).href);
        const server = Bun.serve({
          hostname: config.server?.host ?? "127.0.0.1",
          port: config.server?.port ?? 3000,
          fetch: handler.fetch.bind(handler),
        });
        console.log(`Forge ${command} server listening at ${server.url}`);
        return 0;
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        return 1;
      }
    }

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
            const browser = await buildBrowserEntry(
              projectRoot,
              entry,
              pluginHost,
              true,
              config.reactCompiler,
            );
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
          const browserReload = new BrowserReload();
          const externalWatchers = new Map<string, FSWatcher>();
          let externalFiles = new Set<string>();
          let externalTimer: ReturnType<typeof setTimeout> | undefined;
          const inside = (parent: string, child: string) => {
            const path = relative(parent, child);
            return (
              path === "" || (path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path))
            );
          };
          const syncExternalWatchers = () => {
            const directories = tanstackRouterWatchDirectories(projectRoot)
              .filter((directory) => !inside(projectRoot, directory))
              .sort((left, right) => left.length - right.length)
              .filter(
                (directory, index, all) =>
                  !all.slice(0, index).some((parent) => inside(parent, directory)),
              );
            for (const [directory, watcher] of externalWatchers) {
              if (!directories.includes(directory)) {
                watcher.close();
                externalWatchers.delete(directory);
              }
            }
            externalFiles = new Set(
              [...externalFiles].filter((path) =>
                directories.some((directory) => inside(directory, resolve(projectRoot, path))),
              ),
            );
            if (!externalFiles.size && externalTimer) {
              clearTimeout(externalTimer);
              externalTimer = undefined;
            }
            for (const directory of directories) {
              if (externalWatchers.has(directory)) continue;
              try {
                const watcher = watch(directory, { recursive: true }, (_event, filename) => {
                  if (!filename || externalWatchers.get(directory) !== watcher) return;
                  const path = resolve(directory, filename);
                  if (!inside(directory, path) || inside(projectRoot, path)) return;
                  externalFiles.add(relative(projectRoot, path).replaceAll("\\", "/"));
                  if (externalTimer) clearTimeout(externalTimer);
                  externalTimer = setTimeout(async () => {
                    externalTimer = undefined;
                    const changed = [...externalFiles];
                    externalFiles = new Set<string>();
                    const payload = await onChange(changed);
                    browserReload.record(payload);
                    devServer.hmr.broadcast(payload);
                  }, 25);
                });
                watcher.on("error", () => {
                  watcher.close();
                  if (externalWatchers.get(directory) === watcher)
                    externalWatchers.delete(directory);
                });
                externalWatchers.set(directory, watcher);
              } catch {}
            }
          };
          const onChange = async (paths: string[]) => {
            let hotResult: "restart" | "hot-swap" | void = undefined;
            for (const plugin of cliPluginHost?.registered() ?? []) {
              hotResult =
                (await plugin.onHotUpdate?.({ file: paths[0], files: paths, modules: [] })) ??
                hotResult;
            }
            if (hotResult === "restart") return { type: "restart" as const, paths };
            const rebuild = pending.then(buildBrowser);
            pending = rebuild.then(
              () => {},
              () => {},
            );
            try {
              current = await rebuild;
              syncExternalWatchers();
              return { type: "update" as const, paths };
            } catch (error) {
              return {
                type: "error" as const,
                paths,
                message: error instanceof Error ? error.message : String(error),
              };
            }
          };
          const devServer = new ForgeDevServer({
            config,
            root: projectRoot,
            browserReload,
            onChange,
            async fetch(request) {
              if (request.method !== "GET" && request.method !== "HEAD") {
                return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
              }
              const pathname = new URL(request.url).pathname;
              const wantsHtml = request.headers
                .get("accept")
                ?.split(",")
                .some((value) => value.trim().split(";", 1)[0] === "text/html");
              const asset =
                current.assets.get(pathname) ??
                (pathname === "/" || (wantsHtml && !extname(pathname)) ? current.page : undefined);
              if (!asset) return new Response("Not Found", { status: 404 });
              const body =
                request.method === "HEAD"
                  ? null
                  : asset.type.startsWith("text/html")
                    ? await browserReload.injectHtml(asset)
                    : asset;
              return new Response(body, {
                headers: { "content-type": asset.type, "cache-control": "no-store" },
              });
            },
          });
          await cliPluginHost?.runDevServer?.(devServer);
          const server = await devServer.start();
          syncExternalWatchers();
          process.once("exit", () => {
            if (externalTimer) clearTimeout(externalTimer);
            for (const watcher of externalWatchers.values()) watcher.close();
          });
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
        const devServer = new ForgeDevServer({
          config,
          root: projectRoot,
          fetch: typeof handler === "function" ? handler : handler.fetch.bind(handler),
        });
        await cliPluginHost?.runDevServer?.(devServer);
        const server = await devServer.start();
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
          const browser = await buildBrowserEntry(
            projectRoot,
            config.server.html,
            pluginHost,
            false,
            config.reactCompiler,
          );
          return browser.success ? 0 : 1;
        }
        if (config.topology?.mode === "microservices") {
          await new TopologyCompiler(projectRoot).build(config.topology, pluginHost);
          return 0;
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
        reactCompiler: config.reactCompiler,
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
            reactCompiler: config.reactCompiler,
          });
          if (!monolith.success) return 1;
        }
      }
      return 0;
    }

    if (command === "start") {
      if (config.topology?.mode === "microservices") {
        const shutdown = new AbortController();
        const stop = () => shutdown.abort();
        process.on("SIGINT", stop);
        process.on("SIGTERM", stop);
        try {
          await runTopology(projectRoot, { services: rest, signal: shutdown.signal });
          return 0;
        } catch (error) {
          console.error(error instanceof Error ? error.message : String(error));
          return 1;
        } finally {
          process.off("SIGINT", stop);
          process.off("SIGTERM", stop);
        }
      }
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
      const task = rest.find((arg) => !arg.startsWith("-") && arg !== "--config");
      if (!task) {
        console.error("Missing task name");
        return 1;
      }

      try {
        const filterIndex = rest.indexOf("--filter");
        const sinceIndex = rest.indexOf("--since");
        const affected = rest.includes("--affected");
        const dryRun = rest.includes("--dry-run") || rest.includes("--dry");
        const shouldWatch = rest.includes("--watch");
        const parallelIndex = rest.indexOf("--parallel");
        const targetPackage = filterIndex >= 0 ? rest[filterIndex + 1] : undefined;
        const since = sinceIndex >= 0 ? rest[sinceIndex + 1] : undefined;
        const parallelism = parallelIndex >= 0 ? Number(rest[parallelIndex + 1]) : 4;
        if (targetPackage?.startsWith("-") || since?.startsWith("-")) {
          console.error("Missing value for workspace run option");
          return 1;
        }
        if (affected && !since) {
          console.error("--affected requires --since");
          return 1;
        }
        const dag = await WorkspaceDag.discover(projectRoot);
        const runnable = new Set<string>();
        for (const pkg of dag.packages) {
          const packageJson = (await Bun.file(`${pkg.root}/package.json`).json()) as {
            scripts?: Record<string, string>;
          };
          if (packageJson.scripts?.[task]) runnable.add(pkg.name);
        }

        const scripts = new Map<string, Readonly<Partial<Record<string, string>>>>();
        for (const pkg of dag.packages) {
          const packageJson = (await Bun.file(`${pkg.root}/package.json`).json()) as {
            scripts?: Record<string, string>;
          };
          scripts.set(pkg.name, packageJson.scripts ?? {});
        }
        const nodes = planWorkspaceTasks({
          packages: dag.packages.map((pkg) => ({
            name: pkg.name,
            root: pkg.root,
            dependencies: pkg.dependencies,
          })),
          scripts,
          task,
          tasks: config.tasks,
          targetPackage,
        }).filter((node) => runnable.has(node.name));

        if (nodes.length === 0) {
          console.error(`No workspace package defines task: ${task}`);
          return 1;
        }

        if (affected && since) {
          let diffRange = since;
          if (!since.includes("..")) {
            const mergeBase = Bun.spawn(["git", "merge-base", "HEAD", since], {
              cwd: projectRoot,
              stdout: "pipe",
              stderr: "pipe",
            });
            const base = (await new Response(mergeBase.stdout).text()).trim();
            if ((await mergeBase.exited) === 0 && base) diffRange = `${base}...HEAD`;
          }
          const diff = Bun.spawn(["git", "diff", "--name-only", diffRange], {
            cwd: projectRoot,
            stdout: "pipe",
            stderr: "pipe",
          });
          const diffText = await new Response(diff.stdout).text();
          if ((await diff.exited) !== 0) {
            console.error("Could not determine affected packages from git range");
            return 1;
          }
          const changedFiles = diffText.split(/\r?\n/).filter(Boolean);
          const affectedPackages = dag.packages
            .filter((pkg) =>
              changedFiles.some(
                (file) =>
                  file.startsWith(relative(projectRoot, pkg.root).replaceAll("\\", "/") + "/") ||
                  file === `${relative(projectRoot, pkg.root).replaceAll("\\", "/")}/package.json`,
              ),
            )
            .map((pkg) => pkg.name);
          const affectedSet = new Set(affectedPackages);
          const filtered = nodes.filter((node) => affectedSet.has(node.name));
          if (filtered.length === 0) {
            console.log("No affected workspace tasks");
            return 0;
          }
          nodes.splice(0, nodes.length, ...filtered);
        }

        if (dryRun) {
          for (const node of nodes) console.log(`${node.name}:${node.task}`);
          return 0;
        }
        const remote = config.cache?.remote;
        const remoteCache = remote
          ? new HttpRemoteCache(
              remote.url,
              remote.timeoutMs,
              remote.tokenEnv ? process.env[remote.tokenEnv] : undefined,
              2,
            )
          : undefined;
        const runner = new WorkspaceTaskRunner({
          root: projectRoot,
          cache: new ContentCache(
            `${projectRoot}/${config.cache?.dir ?? ".forge/cache"}`,
            remoteCache,
          ),
          parallelism: Number.isFinite(parallelism) && parallelism > 0 ? parallelism : 4,
        });

        const execute = async () => {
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
        };
        await execute();
        if (shouldWatch) {
          let watchTimer: ReturnType<typeof setTimeout> | undefined;
          let running = false;
          await new Promise<void>((resolve) => {
            const watcher = watch(projectRoot, { recursive: true }, (_event, filename) => {
              if (!filename) return;
              if (watchTimer) clearTimeout(watchTimer);
              watchTimer = setTimeout(async () => {
                if (running) return;
                running = true;
                try {
                  await execute();
                } catch (error) {
                  console.error(error instanceof Error ? error.message : String(error));
                } finally {
                  running = false;
                }
              }, 100);
            });
            process.once("SIGINT", () => {
              if (watchTimer) clearTimeout(watchTimer);
              watcher.close();
              resolve();
            });
          });
        }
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
  if (Bun.argv[2] === "--forge-middleware-resolution-worker") {
    await runMiddlewareResolutionWorker();
  } else {
    const exitCode = await mainAsync();
    if (exitCode !== 0) process.exit(exitCode);
  }
}
