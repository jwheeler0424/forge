import type { ForgeConfig } from "../config/types.ts";
import { mergeForgeConfigs } from "../config/merger.ts";
import type {
  ConfigEnv,
  ForgePlugin,
  PluginPhase,
  ResolveArgs,
  ResolveResult,
  VitePluginLike,
} from "./plugin-types.ts";
import { adaptVitePlugin } from "./vite-adapter.ts";

const nativeHookNames = [
  "onConfig",
  "onResolve",
  "onLoad",
  "onTransform",
  "onDevServer",
  "onRequest",
  "onHotUpdate",
  "detect",
  "boundaries",
];

const viteHookNames = [
  "config",
  "configResolved",
  "resolveId",
  "load",
  "transform",
  "configureServer",
  "handleHotUpdate",
  "buildStart",
  "buildEnd",
  "closeBundle",
  "generateBundle",
  "writeBundle",
  "transformIndexHtml",
];

export class ForgePluginHost {
  private readonly plugins: ForgePlugin[] = [];

  register(input: ForgePlugin | VitePluginLike): ForgePlugin {
    const record = input as unknown as Record<string, unknown>;
    const hasNative = nativeHookNames.some((name) =>
      Object.prototype.hasOwnProperty.call(record, name),
    );
    const hasVite = viteHookNames.some((name) =>
      Object.prototype.hasOwnProperty.call(record, name),
    );

    let normalized: ForgePlugin;

    if (hasNative && hasVite) {
      const native = input as ForgePlugin;
      const vite = adaptVitePlugin(input as VitePluginLike);
      normalized = {
        ...native,
        onConfigResolved: vite.onConfigResolved,
        onBuildStart: vite.onBuildStart,
        onGenerateBundle: vite.onGenerateBundle,
        onWriteBundle: vite.onWriteBundle,
        onBuildEnd: async (error) => {
          await native.onBuildEnd?.(error);
          await vite.onBuildEnd?.(error);
        },
        onCloseBundle: async () => {
          await native.onCloseBundle?.();
          await vite.onCloseBundle?.();
        },
        onTransformIndexHtml: vite.onTransformIndexHtml,
        onDevServer: async (server) => {
          await native.onDevServer?.(server);
          await vite.onDevServer?.(server);
        },
        onHotUpdate: async (ctx) => {
          const nativeResult = await native.onHotUpdate?.(ctx);
          if (nativeResult === "restart") return "restart";
          const viteResult = await vite.onHotUpdate?.(ctx);
          if (viteResult === "restart") return "restart";
          return nativeResult ?? viteResult;
        },
        onConfig: async (config, env) => {
          let result = await native.onConfig?.(config, env);
          result = result ?? config;
          return vite.onConfig?.(result, env);
        },
        onResolve: async (args) => {
          const nativeResult = await native.onResolve?.(args);
          return nativeResult ?? vite.onResolve?.(args) ?? null;
        },
        onLoad: async (args) => {
          const nativeResult = await native.onLoad?.(args);
          if (nativeResult) return nativeResult;
          return vite.onLoad?.(args) ?? null;
        },
        onTransform: async (args) => {
          const nativeResult = await native.onTransform?.(args);
          const nativeCode =
            nativeResult && typeof nativeResult === "object" && "code" in nativeResult
              ? String(nativeResult.code)
              : typeof nativeResult === "string"
                ? nativeResult
                : args.code;
          const viteResult = await vite.onTransform?.({ id: args.id, code: nativeCode });
          if (viteResult && typeof viteResult === "object" && "code" in viteResult)
            return viteResult;
          if (typeof viteResult === "string") return viteResult;
          return nativeResult ?? null;
        },
      };
    } else if (hasNative) {
      normalized = input as ForgePlugin;
    } else if (hasVite) {
      normalized = adaptVitePlugin(input as VitePluginLike);
    } else {
      normalized = input as ForgePlugin;
    }

    normalized.enforce ??= "normal";
    this.plugins.push(normalized);
    return normalized;
  }

  registered(): readonly ForgePlugin[] {
    return [...this.plugins];
  }

  private ordered(): ForgePlugin[] {
    const rank: Record<PluginPhase, number> = { pre: 0, normal: 1, post: 2 };
    return [...this.plugins].sort(
      (left, right) => rank[left.enforce ?? "normal"] - rank[right.enforce ?? "normal"],
    );
  }

  async runDetect(root: string): Promise<boolean> {
    for (const plugin of this.ordered()) {
      if (!plugin.detect) continue;
      if (await plugin.detect({ root })) return true;
    }
    return false;
  }

  async runConfigResolved(config: ForgeConfig): Promise<void> {
    for (const plugin of this.ordered()) {
      await plugin.onConfigResolved?.(config);
    }
  }

  async runBuildStart(options?: unknown): Promise<void> {
    for (const plugin of this.ordered()) {
      await plugin.onBuildStart?.(options);
    }
  }

  async runGenerateBundle(options: unknown, bundle: unknown): Promise<void> {
    for (const plugin of this.ordered()) {
      await plugin.onGenerateBundle?.(options, bundle);
    }
  }

  async runWriteBundle(options: unknown, bundle: unknown): Promise<void> {
    for (const plugin of this.ordered()) {
      await plugin.onWriteBundle?.(options, bundle);
    }
  }

  async runBuildEnd(error?: unknown): Promise<void> {
    for (const plugin of this.ordered()) {
      await plugin.onBuildEnd?.(error);
    }
  }

  async runCloseBundle(): Promise<void> {
    for (const plugin of this.ordered()) {
      await plugin.onCloseBundle?.();
    }
  }

  async runDevServer(server: unknown): Promise<void> {
    for (const plugin of this.ordered()) {
      await plugin.onDevServer?.(server);
    }
  }

  async runHotUpdate(ctx: unknown): Promise<"restart" | "hot-swap" | void> {
    let result: "restart" | "hot-swap" | void = undefined;
    for (const plugin of this.ordered()) {
      const next = await plugin.onHotUpdate?.(ctx);
      if (next === "restart") return "restart";
      if (next === "hot-swap") result = "hot-swap";
    }
    return result;
  }

  async runTransformIndexHtml(html: string): Promise<string> {
    let result = html;
    for (const plugin of this.ordered()) {
      const next = await plugin.onTransformIndexHtml?.(result);
      if (typeof next === "string") result = next;
    }
    return result;
  }

  async runConfigHooks(config: ForgeConfig, env: ConfigEnv): Promise<ForgeConfig> {
    let result = config;
    for (const plugin of this.ordered()) {
      const next = await plugin.onConfig?.(result, env);
      if (next) result = mergeForgeConfigs(result, next);
    }
    return result;
  }

  async runResolve(args: ResolveArgs): Promise<ResolveResult | null> {
    for (const plugin of this.ordered()) {
      const result = await plugin.onResolve?.(args);
      if (result) return result;
    }
    return null;
  }

  async runLoad(id: string): Promise<string | null> {
    for (const plugin of this.ordered()) {
      const loaded = await plugin.onLoad?.({ id });
      if (typeof loaded === "string") return loaded;
      if (
        loaded &&
        typeof loaded === "object" &&
        "code" in loaded &&
        typeof loaded.code === "string"
      ) {
        return loaded.code;
      }
    }
    return null;
  }

  async runTransform(id: string, code: string): Promise<string> {
    let result = code;
    for (const plugin of this.ordered()) {
      const transformed = await plugin.onTransform?.({ id, code: result });
      if (transformed && typeof transformed === "object" && "code" in transformed) {
        result = String((transformed as { code: unknown }).code);
      } else if (typeof transformed === "string") {
        result = transformed;
      }
    }
    return result;
  }
}
