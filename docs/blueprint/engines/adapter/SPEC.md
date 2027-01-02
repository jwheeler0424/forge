# Adapter Engine Specification, Draft V1

## Objective and boundary

Select versioned implementations of capabilities and obtain declarative plans. An adapter may contribute Forge-native plugins; it does not own Forge's dev server or scheduler.

## Interface

```ts
import type {
  CapabilityOffer, CapabilityRequirement, EnvironmentId, EnvironmentSpec,
  Generation, ModuleKey, OperationContext, Outcome,
} from "@forge/contracts";
import type { RouteSourceSpec } from "@forge/router";
import type { BoundaryPolicy } from "@forge/graph";
import type { PluginDescriptor } from "@forge/plugin";
import type { RenderAdapter } from "@forge/render";

interface AdapterDescriptor {
  id: string;
  kind: "ui" | "router" | "framework" | "css" | "preprocessor" | "deploy" | "cache";
  contractMajor: number;
  capabilities: readonly CapabilityOffer[];
  requires: readonly CapabilityRequirement[];
  peers: Readonly<Record<string, string>>;
}
interface ApplicationPlan {
  owner: string;
  environments: readonly EnvironmentSpec[];
  entries: readonly { module: ModuleKey }[];
  routeSources: readonly { router: string; environment: EnvironmentId; source: RouteSourceSpec }[];
  boundaries: readonly BoundaryPolicy[];
  runtimeEntries: readonly { role: string; module: ModuleKey }[];
  plugins: readonly PluginDescriptor[];
  renderer?: { owner: string; implementation: RenderAdapter };
  rendering?:
    | { kind: "delegate"; frameworkOwner: string; rendererOwner: string; protocolOwner: string; protocolMajor: number }
    | { kind: "framework"; frameworkOwner: string };
  deployProviders: readonly DeployProvider[];
  cacheProviders: readonly CacheProvider[];
}
interface AdapterProject {
  workspaceRoot: string;
  packageRoot: string;
  packageName: string;
  declaredDependencies: Readonly<Record<string, string>>;
}
interface Adapter {
  descriptor: AdapterDescriptor;
  plan(project: AdapterProject, context: OperationContext): Promise<Outcome<ApplicationPlan>>;
}
interface DeployProvider {
  id: string;
  deploy(request: DeployRequest, context: OperationContext): Promise<Outcome<DeployResult>>;
}
interface DeployRequest {
  generation: Generation;
  manifest: Uint8Array;
  artifacts: readonly { path: string; bytes: Uint8Array }[];
}
interface DeployResult { deploymentId: string; endpoint?: string }
interface CacheProvider {
  id: string;
  get(key: string, context: OperationContext): Promise<Outcome<Uint8Array | null>>;
  put(key: string, bytes: Uint8Array, context: OperationContext): Promise<Outcome<void>>;
}
```

Imports illustrate ownership, not implemented package names. System owns the shared contracts; the router and graph providers own `RouteSourceSpec` and `BoundaryPolicy` respectively. Adapter owns the contribution and provider interfaces shown here; build and tasks own the deployment and cache operations that consume them. Project roots are validated against the workspace policy before use; peer resolution is relative to the consuming package. Each plan is owned by its adapter and identifies the selected router and environment of each route source; all declared environments are required for publication unless a future version explicitly defines optionality. Renderer, plugin and provider contributions are validated against negotiated capabilities. These are draft public boundaries, not claims that packages or providers already exist.

## Merge and ownership

Plans merge in selected adapter order, preserving contribution order; adapter IDs and plan owners must be unique and agree. Environment IDs are application-wide: a single adapter declares each ID, and other contributions may reference it but cannot redeclare it, even with identical fields. Every entry, route source, runtime entry and boundary must reference declared environments where applicable; unknown or conflicting identities fail before execution. Entries are distinct by complete `ModuleKey`; duplicate entries are errors. Runtime entry roles have one owner per environment, and conflicting claims fail. Graph owns boundary validation; ambiguous or conflicting boundary policies fail rather than silently overriding one another.

Multiple routers coexist as distinct selected adapter IDs. Each route source names its router and environment, and is delivered only to that router; an unknown router, duplicate source claim, or overlapping dispatch ownership without an explicit framework integration is an error. The framework integration must specify dispatch precedence and composition for overlapping routers; discovery order never decides runtime routing. An application that renders declares exactly one `rendering` path. A `delegate` names the selected framework and renderer owners and the negotiated framework-owned handoff protocol and major; its `rendererOwner` must match the single selected `renderer`. The framework passes its actual dispatch result and request/middleware contexts to that renderer as the versioned opaque input specified by [render](../render/SPEC.md), without serializing arbitrary functions. A `framework` path instead renders directly through the named selected framework, without an externally selected renderer. Non-rendering plans may omit both fields. Competing paths or renderers, missing ownership, protocol mismatch or incompatible capabilities fail; there is no last-wins merge. Plugins concatenate in selected adapter and declaration order before user contributions, subject to plugin hook order; duplicate plugin names fail.

Each application plan governs one build; its generation and snapshots must agree within that build. A [topology revision](../topology/SPEC.md) can select independently qualified unit releases from different generations. Composition-aware dispatch and rendering hold leases for the revision and each selected release; standalone applications retain their generation lease without requiring composition. Qualify session-local identities by owner and release when crossing their issuing scope, and reject stale or mismatched release artifacts rather than comparing independent generations as though they were global.

Deploy and cache providers are selected by unique provider ID; duplicate IDs and ambiguous configured selections fail. `DeployProvider` accepts one validated, published generation's manifest and artifact bytes and returns a provider-specific deployment identity and optional endpoint; the provider documents its target, authentication, retention, routing, retries and failure semantics. Deployment is an external side effect, not the build publication transaction, and cancellation cannot promise rollback. `CacheProvider` is an opaque byte store: `null` is a miss, while errors and cancellation remain distinct. Tasks owns action keys, authentication and validation of untrusted data, archive safety and restoration; a provider does not get to bypass those checks. Cache keys and deploy manifest formats, size limits and provider-specific options require separately versioned provider contracts before stability; these generic interfaces do not imply any particular service's protocol or compatibility.

## Selection

Explicit configuration wins. Detection inspects admitted files and manifests only, recommends a candidate, and cannot execute application code. Multiple competing owners or unsupported peer versions produce diagnostics. Negotiate each capability by name and offered major against the requirement's accepted majors before dependent work; `contractMajor` separately versions the adapter interface. Missing or incompatible required capabilities fail, while explicitly optional requirements may be omitted. Conflicting offers or ambiguous providers fail unless the relevant provider contract explicitly permits multiple named instances and configuration selects them. No minor-version or best-major selection is assumed without a versioned rule.

## Acceptance

Test missing/incompatible peers, isolated and hoisted installs, ambiguous detection, duplicate owners and environment IDs, invalid cross-environment references, conflicting boundaries and runtime roles, incompatible adapter and capability majors, required versus optional capabilities, multiple routers with explicit dispatch, renderer delegation and collisions, plugin ordering, provider selection, deploy failure and cache miss/error/cancellation. Exercise delegated and direct-framework rendering, rejecting absent, competing or incompatible delegation protocols; verify real dispatch and middleware context reaches the renderer. Exercise the exported types from at least two independent consumers and contract-test the build and task provider boundaries before marking them stable. Test the routing contract with both TanStack and React Router before stability; qualify each adapter and capability separately against pinned upstream versions and exercised environments. An untested peer or integration is unsupported, not implicitly supported by detection or by another capability. Vite compatibility is explicitly deferred beyond the initial framework milestone.