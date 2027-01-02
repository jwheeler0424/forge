import type { ForgePlugin, VitePluginLike } from "./plugin-types.ts";

export function adaptVitePlugin(plugin: VitePluginLike): ForgePlugin {
  const adapted: ForgePlugin = {
    name: plugin.name,
    enforce: plugin.enforce ?? "normal",
  };

  if (typeof plugin.config === "function") {
    adapted.onConfig = async (config, env) => {
      const result = await plugin.config?.(config, env);
      if (result) return result;
    };
  }

  if (typeof plugin.configResolved === "function") {
    adapted.onConfigResolved = plugin.configResolved;
  }

  if (typeof plugin.buildStart === "function") {
    adapted.onBuildStart = plugin.buildStart;
  }

  if (typeof plugin.generateBundle === "function") {
    adapted.onGenerateBundle = plugin.generateBundle;
  }

  if (typeof plugin.buildEnd === "function") {
    adapted.onBuildEnd = plugin.buildEnd;
  }

  if (typeof plugin.closeBundle === "function") {
    adapted.onCloseBundle = plugin.closeBundle;
  }

  if (typeof plugin.writeBundle === "function") {
    adapted.onWriteBundle = plugin.writeBundle;
  }

  if (typeof plugin.transformIndexHtml === "function") {
    adapted.onTransformIndexHtml = plugin.transformIndexHtml;
  }

  if (typeof plugin.resolveId === "function") {
    adapted.onResolve = async (args) => {
      const result = await plugin.resolveId?.(args.id, args.importer);
      if (!result) return null;
      return typeof result === "string" ? { id: result } : result;
    };
  }

  if (typeof plugin.load === "function") {
    adapted.onLoad = async (args) => {
      const result = await plugin.load?.(args.id);
      return result ? { code: result } : null;
    };
  }

  if (typeof plugin.transform === "function") {
    adapted.onTransform = async (args) => {
      const result = await plugin.transform?.(args.code, args.id);
      return result ? (typeof result === "string" ? { code: result } : result) : null;
    };
  }

  if (typeof plugin.configureServer === "function") {
    adapted.onDevServer = plugin.configureServer;
  }

  if (typeof plugin.handleHotUpdate === "function") {
    adapted.onHotUpdate = async (ctx) => {
      await plugin.handleHotUpdate!(ctx as never);
      return undefined;
    };
  }

  return adapted;
}
