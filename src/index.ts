export const FORGE_VERSION = "0.7.0";

export { createForgeContext } from "./core/context.ts";
export type { ForgeContext, ForgeContextOptions } from "./core/context.ts";
export { createTypeScriptBridge } from "./core/ts-bridge.ts";
export type { TypeScriptBridge } from "./core/ts-bridge.ts";

export { loadForgeConfig } from "./config/loader.ts";
export { parseConfigFile } from "./config/parsers.ts";
export { mergeForgeConfigs } from "./config/merger.ts";
export { validateForgeConfig, ConfigValidationError } from "./config/schema.ts";
export { ForgePluginHost } from "./core/plugin-host.ts";
export { adaptVitePlugin } from "./core/vite-adapter.ts";
export { BoundaryGuard, BoundaryViolationError } from "./core/boundary-guard.ts";
export { ModuleGraph } from "./graph/module-graph.ts";
export { SingletonAnalyzer } from "./graph/singleton-analyzer.ts";
export type { UpdateAction } from "./graph/singleton-analyzer.ts";
export { HotSwapRegistry } from "./dev/hot-swap.ts";
export { HmrHub } from "./dev/hmr-hub.ts";
export type { HmrPayload } from "./dev/hmr-hub.ts";
export { Restarter } from "./dev/restarter.ts";
export { ForgeDevServer } from "./dev/server.ts";
export { WorkspaceDag } from "./graph/workspace-dag.ts";
export { WorkspaceTaskRunner } from "./graph/task-runner.ts";
export type { TaskExecutor, TaskNode, WorkspaceTaskRunnerOptions } from "./graph/task-runner.ts";
export type { WorkspacePackage } from "./graph/workspace-dag.ts";
export { ContentCache } from "./build/cache.ts";
export { HttpRemoteCache } from "./build/cache.ts";
export type { CacheKeyInput, RemoteCacheConfig, RemoteCacheDriver } from "./build/cache.ts";
export { buildProject } from "./build/bundler.ts";
export { emitBundle, emitAot } from "./build/artifacts.ts";
export type { ArtifactResult } from "./build/artifacts.ts";
export type { ForgeBuildOptions } from "./build/bundler.ts";
export { TopologyCompiler } from "./build/topology-compiler.ts";
export { DockerDeployAdapter } from "./adapters/deploy/docker.ts";
export { StandaloneDeployAdapter } from "./adapters/deploy/standalone.ts";
export { TransportAdapters } from "./adapters/transport.ts";
export type { ForgeTransport } from "./adapters/transport.ts";
export { RscPrimitive } from "./plugins/rsc.ts";
export { FrameworkRegistry } from "./frameworks/registry.ts";
export type { FrameworkDescriptor } from "./frameworks/registry.ts";
export { detectFrameworks } from "./frameworks/detection.ts";
export { createFrameworkPlugin, createFrameworkPlugins } from "./frameworks/plugins.ts";
export { ResourceBudget } from "./performance/resource-budget.ts";
export type { ResourceSnapshot } from "./performance/resource-budget.ts";
export { FrameworkRouteManifest } from "./plugins/route-manifest.ts";
export { convertViteConfig } from "./migration/vite.ts";
export type { ViteMigrationInput } from "./migration/vite.ts";
export { convertTurboJson } from "./migration/turborepo.ts";
export { BenchmarkRecorder } from "./benchmarks/recorder.ts";
export { createUpstreamOrderedRenderer } from "./renderer/upstream-ordered.ts";
export type {
  OrderedHtmlSegment,
  OrderedRendererCapabilities,
  UpstreamOrderedRenderer,
  UpstreamOrderedRendererOptions,
  UpstreamReadableStream,
} from "./renderer/upstream-ordered.ts";
export { createUpstreamOrderedRenderer } from "./renderer/upstream-ordered.ts";
export type {
  OrderedHtmlSegment,
  OrderedRendererCapabilities,
  UpstreamOrderedRenderer,
  UpstreamOrderedRendererOptions,
  UpstreamReadableStream,
} from "./renderer/upstream-ordered.ts";
export { createUpstreamOrderedRenderer } from "./renderer/upstream-ordered.ts";
export type {
  OrderedHtmlSegment,
  OrderedRendererCapabilities,
  UpstreamOrderedRenderer,
  UpstreamOrderedRendererOptions,
  UpstreamReadableStream,
} from "./renderer/upstream-ordered.ts";
export type { TurboMigrationInput } from "./migration/turborepo.ts";
export { tanstackRouterPlugin } from "./plugins/tanstack-router.ts";
export { tanstackStartPlugin } from "./plugins/tanstack-start.ts";
export { reactRouterPlugin } from "./plugins/react-router.ts";
export { wakuPlugin } from "./plugins/waku.ts";
export { nextjsPlugin } from "./plugins/nextjs.ts";
export type {
  BoundaryDeclaration,
  ConfigEnv,
  ForgePlugin,
  ModuleBoundary,
  PluginPhase,
  ResolveArgs,
  ResolveResult,
  VitePluginLike,
} from "./core/plugin-types.ts";
export type {
  ArtifactTarget,
  ConfigFormat,
  ForgeConfig,
  HotSwapPolicy,
  TopologyConfig,
  TopologyMode,
  WorkspaceTaskConfig,
} from "./config/types.ts";
