import type { ForgeConfig } from "./types.ts";

export class ConfigValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigValidationError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(file: string | undefined, key: string, message: string): never {
  const source = file ? `${file}: ` : "";
  throw new ConfigValidationError(`${source}${key}: ${message}`);
}

export function validateForgeConfig(input: unknown, file?: string): ForgeConfig {
  if (!isRecord(input)) {
    fail(file, "config", "expected an object");
  }

  if (input.mode !== undefined && input.mode !== "development" && input.mode !== "production") {
    fail(file, "mode", 'expected "development" or "production"');
  }

  if (
    input.envPrefix !== undefined &&
    (!Array.isArray(input.envPrefix) || input.envPrefix.some((value) => typeof value !== "string"))
  ) {
    fail(file, "envPrefix", "expected an array of strings");
  }

  if (input.plugins !== undefined && !Array.isArray(input.plugins)) {
    fail(file, "plugins", "expected an array");
  }

  if (input.hotSwap !== undefined) {
    if (!isRecord(input.hotSwap)) {
      fail(file, "hotSwap", "expected an object");
    }
    if (
      input.hotSwap.inferFromGraph !== undefined &&
      typeof input.hotSwap.inferFromGraph !== "boolean"
    ) {
      fail(file, "hotSwap.inferFromGraph", "expected a boolean");
    }
    for (const key of ["forceRestart", "forceHotSwap", "singletonPatterns"] as const) {
      const value = input.hotSwap[key];
      if (
        value !== undefined &&
        (!Array.isArray(value) || value.some((item) => typeof item !== "string"))
      ) {
        fail(file, `hotSwap.${key}`, "expected an array of strings");
      }
    }
  }

  if (input.frameworkScripts !== undefined) {
    if (!isRecord(input.frameworkScripts)) {
      fail(file, "frameworkScripts", "expected an object");
    }
    for (const [command, script] of Object.entries(input.frameworkScripts)) {
      if (!["dev", "build", "start"].includes(command)) {
        fail(file, `frameworkScripts.${command}`, "unknown lifecycle command");
      }
      if (typeof script !== "string" || !script.trim() || script.startsWith("-")) {
        fail(file, `frameworkScripts.${command}`, "expected a package script name");
      }
    }
  }

  if (input.reactCompiler !== undefined && typeof input.reactCompiler !== "boolean") {
    fail(file, "reactCompiler", "expected a boolean");
  }

  if (input.tanstackStart !== undefined) {
    if (!isRecord(input.tanstackStart)) {
      fail(file, "tanstackStart", "expected an object");
    }
    const {
      base,
      router,
      flight,
      lazyRouteCss,
      autoSplitRouteComponents,
      prerenderPaths,
      prerenderCrawlLinks,
      prerenderMaxPages,
      prerenderMaxRedirects,
      routeStylesheets,
      rustCompiler,
      serverFunctionDirectory,
      serverFunctionModules,
    } = input.tanstackStart;
    if (base !== undefined && typeof base !== "string") {
      fail(file, "tanstackStart.base", "expected a URL path");
    }
    if (
      router !== undefined &&
      (!isRecord(router) ||
        Object.keys(router).some((key) => key !== "basepath") ||
        (router.basepath !== undefined && typeof router.basepath !== "string"))
    ) {
      fail(file, "tanstackStart.router", "expected an object with a basepath string");
    }
    if (lazyRouteCss !== undefined && typeof lazyRouteCss !== "boolean") {
      fail(file, "tanstackStart.lazyRouteCss", "expected a boolean");
    }
    if (autoSplitRouteComponents !== undefined && typeof autoSplitRouteComponents !== "boolean") {
      fail(file, "tanstackStart.autoSplitRouteComponents", "expected a boolean");
    }
    if (prerenderCrawlLinks !== undefined && typeof prerenderCrawlLinks !== "boolean") {
      fail(file, "tanstackStart.prerenderCrawlLinks", "expected a boolean");
    }
    if (
      prerenderMaxPages !== undefined &&
      (typeof prerenderMaxPages !== "number" ||
        !Number.isSafeInteger(prerenderMaxPages) ||
        prerenderMaxPages < 1)
    ) {
      fail(file, "tanstackStart.prerenderMaxPages", "expected a positive safe integer");
    }
    if (
      prerenderMaxRedirects !== undefined &&
      (typeof prerenderMaxRedirects !== "number" ||
        !Number.isSafeInteger(prerenderMaxRedirects) ||
        prerenderMaxRedirects < 0)
    ) {
      fail(file, "tanstackStart.prerenderMaxRedirects", "expected a non-negative safe integer");
    }
    if (prerenderPaths !== undefined) {
      if (!Array.isArray(prerenderPaths)) {
        fail(file, "tanstackStart.prerenderPaths", "expected an array of document paths");
      }
      for (const [index, path] of prerenderPaths.entries()) {
        if (typeof path !== "string" || !path.startsWith("/")) {
          fail(
            file,
            `tanstackStart.prerenderPaths.${index}`,
            "expected a root-relative document path",
          );
        }
      }
    }
    if (flight !== undefined) {
      if (!isRecord(flight)) fail(file, "tanstackStart.flight", "expected an object");
      for (const key of ["entry", "clientBoundary"] as const) {
        const path = flight[key];
        if (key === "clientBoundary" && path === undefined) continue;
        if (typeof path !== "string" || !path.trim()) {
          fail(file, `tanstackStart.flight.${key}`, "expected a non-empty app-relative path");
        }
      }
      if (flight.nativeForms !== undefined) {
        if (!isRecord(flight.nativeForms)) {
          fail(
            file,
            "tanstackStart.flight.nativeForms",
            "expected a map of exact paths to module#export targets",
          );
        }
        for (const [path, target] of Object.entries(flight.nativeForms)) {
          if (
            !/^\/(?:[\w-]+(?:\/[\w-]+)*)?$/.test(path) ||
            path.startsWith("/_") ||
            typeof target !== "string" ||
            !/^(?:(?!\.)[\w.$-]+\/)*(?!\.)[\w.$-]+\.[jt]sx?#[A-Za-z_$][\w$]*$/.test(target)
          ) {
            fail(
              file,
              "tanstackStart.flight.nativeForms",
              "expected exact document paths and app-relative module#export targets",
            );
          }
        }
      }
      if (flight.resources !== undefined) {
        if (!isRecord(flight.resources)) {
          fail(file, "tanstackStart.flight.resources", "expected an object");
        }
        if (
          flight.resources.timeoutMs !== undefined &&
          (typeof flight.resources.timeoutMs !== "number" || flight.resources.timeoutMs < 1)
        ) {
          fail(file, "tanstackStart.flight.resources.timeoutMs", "expected a positive number");
        }
        if (
          flight.resources.maxResponseBytes !== undefined &&
          (typeof flight.resources.maxResponseBytes !== "number" ||
            flight.resources.maxResponseBytes < 1)
        ) {
          fail(
            file,
            "tanstackStart.flight.resources.maxResponseBytes",
            "expected a positive number",
          );
        }
        for (const key of Object.keys(flight.resources)) {
          if (key !== "timeoutMs" && key !== "maxResponseBytes") {
            fail(
              file,
              `tanstackStart.flight.resources.${key}`,
              "unsupported resource budget option",
            );
          }
        }
      }
      if (
        flight.streaming !== undefined &&
        flight.streaming !== "upstream" &&
        flight.streaming !== "buffered" &&
        flight.streaming !== "ordered"
      ) {
        fail(
          file,
          "tanstackStart.flight.streaming",
          'expected "upstream", "buffered", or "ordered"',
        );
      }
      for (const key of Object.keys(flight)) {
        if (
          key !== "entry" &&
          key !== "clientBoundary" &&
          key !== "nativeForms" &&
          key !== "streaming" &&
          key !== "resources"
        ) {
          fail(file, `tanstackStart.flight.${key}`, "unsupported Flight option");
        }
      }
    }
    if (routeStylesheets !== undefined) {
      if (!isRecord(routeStylesheets)) {
        fail(
          file,
          "tanstackStart.routeStylesheets",
          "expected an object mapping lazy route IDs to CSS paths",
        );
      }
      for (const [id, path] of Object.entries(routeStylesheets)) {
        if (!id.startsWith("/") || typeof path !== "string" || !path.trim()) {
          fail(
            file,
            "tanstackStart.routeStylesheets",
            "expected lazy route IDs and non-empty app-relative CSS paths",
          );
        }
      }
    }
    if (rustCompiler !== undefined && (typeof rustCompiler !== "string" || !rustCompiler.trim())) {
      fail(file, "tanstackStart.rustCompiler", "expected a non-empty path");
    }
    if (serverFunctionDirectory !== undefined) {
      if (typeof serverFunctionDirectory !== "string" || !serverFunctionDirectory.trim()) {
        fail(file, "tanstackStart.serverFunctionDirectory", "expected a non-empty path");
      }
      if (rustCompiler === undefined) {
        fail(file, "tanstackStart.rustCompiler", "required when serverFunctionDirectory is set");
      }
    }
    if (serverFunctionModules !== undefined) {
      if (!Array.isArray(serverFunctionModules)) {
        fail(file, "tanstackStart.serverFunctionModules", "expected an array of non-empty paths");
      }
      for (const [index, path] of serverFunctionModules.entries()) {
        if (typeof path !== "string" || !path.trim()) {
          fail(file, `tanstackStart.serverFunctionModules.${index}`, "expected a non-empty path");
        }
      }
      if (serverFunctionModules.length && rustCompiler === undefined) {
        fail(
          file,
          "tanstackStart.rustCompiler",
          "required when serverFunctionModules is non-empty",
        );
      }
    }
  }

  if (input.tasks !== undefined) {
    if (!isRecord(input.tasks)) {
      fail(file, "tasks", "expected an object");
    }

    for (const [name, task] of Object.entries(input.tasks)) {
      if (!isRecord(task)) {
        fail(file, `tasks.${name}`, "expected an object");
      }
      for (const key of ["dependsOn", "inputs", "outputs"] as const) {
        const value = task[key];
        if (
          value !== undefined &&
          (!Array.isArray(value) || value.some((item) => typeof item !== "string"))
        ) {
          fail(file, `tasks.${name}.${key}`, "expected an array of strings");
        }
      }
    }
  }

  if (input.server !== undefined) {
    if (!isRecord(input.server)) {
      fail(file, "server", "expected an object");
    }
    if (
      input.server.html !== undefined &&
      (typeof input.server.html !== "string" || !input.server.html.trim())
    ) {
      fail(file, "server.html", "expected a non-empty path");
    }
    if (
      input.server.entry !== undefined &&
      (typeof input.server.entry !== "string" || !input.server.entry.trim())
    ) {
      fail(file, "server.entry", "expected a non-empty path");
    }
    if (input.server.host !== undefined && typeof input.server.host !== "string") {
      fail(file, "server.host", "expected a string");
    }
    if (
      input.server.port !== undefined &&
      (!Number.isInteger(input.server.port) || (input.server.port as number) < 0)
    ) {
      fail(file, "server.port", "expected a non-negative integer");
    }
    if (input.server.http2 !== undefined && typeof input.server.http2 !== "boolean") {
      fail(file, "server.http2", "expected a boolean");
    }
    if (input.server.tls !== undefined) {
      if (!isRecord(input.server.tls)) {
        fail(file, "server.tls", "expected an object");
      }
      if (typeof input.server.tls.cert !== "string" || typeof input.server.tls.key !== "string") {
        fail(file, "server.tls", 'expected string fields "cert" and "key"');
      }
    }
  }

  if (input.topology !== undefined) {
    if (!isRecord(input.topology)) {
      fail(file, "topology", "expected an object");
    }
    if (
      input.topology.mode !== undefined &&
      input.topology.mode !== "monolith" &&
      input.topology.mode !== "microservices"
    ) {
      fail(file, "topology.mode", 'expected "monolith" or "microservices"');
    }
    if (
      input.topology.artifact !== undefined &&
      !["bundle", "aot", "docker", "both"].includes(input.topology.artifact as string)
    ) {
      fail(file, "topology.artifact", 'expected "bundle", "aot", "docker", or "both"');
    }
    if (input.topology.services !== undefined) {
      if (!isRecord(input.topology.services)) {
        fail(file, "topology.services", "expected an object");
      }
      for (const [name, service] of Object.entries(input.topology.services)) {
        if (!isRecord(service)) {
          fail(file, `topology.services.${name}`, "expected an object");
        }
        if (typeof service.workspace !== "string" || typeof service.entry !== "string") {
          fail(file, `topology.services.${name}`, 'expected string fields "workspace" and "entry"');
        }
      }
    }
  }

  if (input.cache !== undefined) {
    if (!isRecord(input.cache)) {
      fail(file, "cache", "expected an object");
    }
    if (input.cache.enabled !== undefined && typeof input.cache.enabled !== "boolean") {
      fail(file, "cache.enabled", "expected a boolean");
    }
    if (input.cache.dir !== undefined && typeof input.cache.dir !== "string") {
      fail(file, "cache.dir", "expected a string");
    }
    if (input.cache.remote !== undefined) {
      if (!isRecord(input.cache.remote)) {
        fail(file, "cache.remote", "expected an object");
      }
      if (input.cache.remote.type !== "http") {
        fail(file, "cache.remote.type", 'expected "http"');
      }
      if (typeof input.cache.remote.url !== "string" || !input.cache.remote.url.trim()) {
        fail(file, "cache.remote.url", "expected a non-empty string");
      }
      if (
        input.cache.remote.tokenEnv !== undefined &&
        typeof input.cache.remote.tokenEnv !== "string"
      ) {
        fail(file, "cache.remote.tokenEnv", "expected a string");
      }
      if (
        input.cache.remote.timeoutMs !== undefined &&
        (typeof input.cache.remote.timeoutMs !== "number" || input.cache.remote.timeoutMs < 1)
      ) {
        fail(file, "cache.remote.timeoutMs", "expected a positive number");
      }
    }
  }

  return input as unknown as ForgeConfig;
}
