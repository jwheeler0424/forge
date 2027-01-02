# API Reference

## Public Exports

Every heading below names a public export from `@designersimage/forge`.

## `FORGE_VERSION`

The package version string.

## Configuration

- `loadForgeConfig`
- `parseConfigFile`
- `mergeForgeConfigs`
- `validateForgeConfig`
- `ConfigValidationError`
- `ForgeConfig`
- `TopologyConfig`
- `WorkspaceTaskConfig`
- `HotSwapPolicy`

## Plugin System

- `ForgePluginHost`
- `adaptVitePlugin`
- `BoundaryGuard`
- `BoundaryViolationError`
- `ForgePlugin`
- `VitePluginLike`
- `BoundaryDeclaration`
- `ResolveArgs`
- `ResolveResult`

## Graph

- `ModuleGraph`
- `SingletonAnalyzer`
- `WorkspaceDag`
- `WorkspaceTaskRunner`
- `TaskNode`
- `TaskExecutor`

## HMR and Server

- `ForgeDevServer`
- `HmrHub`
- `HotSwapRegistry`
- `Restarter`

## Build

- `buildProject`
- `TopologyCompiler`
- `emitBundle`
- `emitAot`
- `ArtifactResult`
- `ContentCache`
- `RemoteCacheConfig`
- `RemoteCacheDriver`

## Deployment

- `DockerDeployAdapter`
- `StandaloneDeployAdapter`
- `TransportAdapters`

## Frameworks

- `FrameworkRegistry`
- `FrameworkDescriptor`
- `detectFrameworks`
- `createFrameworkPlugin`
- `createFrameworkPlugins`
- `FrameworkRouteManifest`
- `RscPrimitive`
- `tanstackRouterPlugin`
- `tanstackStartPlugin`
- `reactRouterPlugin`
- `wakuPlugin`
- `nextjsPlugin`

## Migration

- `convertViteConfig`
- `convertTurboJson`
- `ViteMigrationInput`
- `TurboMigrationInput`

## Observability and Performance

- `BenchmarkRecorder`
- `ResourceBudget`
- `ResourceSnapshot`

## Context and TypeScript

- `createForgeContext`
- `createTypeScriptBridge`
