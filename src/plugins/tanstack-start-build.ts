import type { BuildConfig, BuildOutput, BunPlugin } from "bun";
import { createHash } from "node:crypto";
import { lstat, readdir, realpath } from "node:fs/promises";
import { builtinModules, createRequire } from "node:module";
import { dirname, isAbsolute, posix, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import type { TanStackStartFlightConfig } from "../config/types.ts";
import {
  copyPublicFiles,
  createStartAssets,
  listPublicFiles,
  startAssetType,
} from "./tanstack-start-assets.ts";
import {
  importMetaEnvDefine,
  loadPublicEnv,
  resolveStartBasePaths,
} from "./tanstack-start-env-vars.ts";
import { ForgePluginHost } from "../core/plugin-host.ts";
import { loadReactCompiler } from "../build/react-compiler.ts";
import {
  refreshEntryNames,
  startReactRefresh,
  startRefreshGraph,
} from "../dev/start-react-refresh.ts";
import {
  SharedDynamicMiddlewareImportError,
  UnsupportedRustStartLoweringError,
  analyzeRustStartSelector,
  createRustStartAnalyzer,
  invokeRustStartCompiler,
  lowerRustStartFunctions,
  lowerRustStartSelector,
  type RustServerFunctionCall,
  type StartFramework,
} from "./tanstack-start-rust.ts";
import { claimGeneratedRouteTree, tanstackRouterPlugin } from "./tanstack-router.ts";
import { compileVueSfc } from "./tanstack-router-vue.ts";
import { projectRustStartEnvironment } from "./tanstack-start-environment.ts";
import {
  createMiddlewareGraphResolver,
  middlewareResolutionKey,
} from "./tanstack-start-middleware.ts";
import {
  browserStylesheetLoader,
  createTanStackFlightModules,
  flightReferenceSource,
  loadFlightParser,
  lowerFlightServerFile,
  type FlightBoundary,
} from "./tanstack-flight-modules.ts";
import {
  createWorkspaceSourceAdmission,
  type AdmittedSource,
} from "./workspace-source-admission.ts";
import { planLazyRouteCss } from "./lazy-route-css.ts";
import { startRouteCssClient } from "./tanstack-start-route-css-client.ts";
import {
  autoRouteStylesId,
  importedRouteComponent,
  ordinaryGeneratedRoutes,
  orderedAutoRouteStyles,
} from "./tanstack-start-auto-route-components.ts";

type VerifiedAutoRoute = { targets: readonly string[]; css: readonly string[][] };

type AutoRouteComponents = {
  transform: ReturnType<typeof importedRouteComponent>;
  targets: Map<string, readonly string[]>;
  routes?: Set<string>;
  verified?: ReadonlyMap<string, VerifiedAutoRoute>;
  styles?: string;
};

function autoRouteStyles(verified: ReadonlyMap<string, VerifiedAutoRoute>) {
  const order = orderedAutoRouteStyles([...verified.values()].flatMap(({ css }) => css));
  if (!order) return;
  return `const forgeRouteStyleOrder = ${JSON.stringify(order)};
const forgeRouteStyles = new Map();
function forgeActivateRouteStylesheet(record) {
  record.link.media = record.media;
  if (record.existing && record.existing !== record.link) record.existing.remove();
  record.existing = undefined;
}
function forgeLoadStylesheet(href) {
  return forgePrefetchStylesheet(href).then(() => forgeActivateRouteStylesheet(forgeRouteStyles.get(href)));
}
function forgePrefetchStylesheet(href) {
  const previous = forgeRouteStyles.get(href);
  if (previous?.link.isConnected) return previous.ready;
  const url = new URL(href, location.href).href;
  const existing = [...document.querySelectorAll('link[rel="stylesheet"]')].find(link => link.href === url && !link.disabled);
  const link = existing ? existing.cloneNode(false) : document.createElement("link");
  const record = { link, existing, media: existing?.media ?? "", count: 0, ready: undefined };
  const ready = new Promise((resolve, reject) => {
    link.addEventListener("load", resolve, { once: true });
    link.addEventListener("error", () => {
      if (forgeRouteStyles.get(href) === record) forgeRouteStyles.delete(href);
      link.remove();
      reject(new Error("Start stylesheet failed: " + href));
    }, { once: true });
  });
  record.ready = ready;
  forgeRouteStyles.set(href, record);
  link.rel = "stylesheet";
  link.media = "not all";
  const styleNonces = new Set([...document.querySelectorAll('style[nonce], link[rel="stylesheet"][nonce]')].map(style => style.nonce).filter(Boolean));
  const nonce = existing ? existing.nonce : (styleNonces.size === 1 ? [...styleNonces][0] : undefined);
  if (nonce) link.nonce = nonce;
  link.href = href;
  const index = forgeRouteStyleOrder.indexOf(href);
  const next = [...document.querySelectorAll('link[rel="stylesheet"]')].find(item => {
    const position = forgeRouteStyleOrder.findIndex(candidate => new URL(candidate, location.href).href === item.href);
    return position > index && index >= 0;
  });
  if (existing) existing.after(link); else if (next) next.before(link); else document.head.append(link);
  return ready;
}
function forgeWrapRouteComponent(component, css, createElement, useInsertionEffect) {
  function RouteComponent(props) {
    useInsertionEffect(() => {
      const records = css.map(href => forgeRouteStyles.get(href)).filter(Boolean);
      for (const record of records) { record.count++; forgeActivateRouteStylesheet(record); }
      return () => { for (const record of records) { if (--record.count === 0) record.link.media = "not all"; } };
    }, []);
    return createElement(component, props);
  }
  RouteComponent.preload = () => component.preload?.();
  return RouteComponent;
}
export { forgeLoadStylesheet, forgePrefetchStylesheet, forgeWrapRouteComponent };`;
}

type MiddlewareSyntax = {
  type: string;
  name?: string;
  value?: string;
  extra?: { raw?: string };
  importKind?: string;
  exportKind?: string;
  source?: MiddlewareSyntax | null;
  local?: MiddlewareSyntax;
  imported?: MiddlewareSyntax;
  exported?: MiddlewareSyntax;
  specifiers?: MiddlewareSyntax[];
  declaration?: MiddlewareSyntax | null;
  declarations?: MiddlewareSyntax[];
  id?: MiddlewareSyntax | null;
};

function middlewareName(node: MiddlewareSyntax | undefined): string | undefined {
  return node?.type === "Identifier" ? node.name : undefined;
}

function countRustStartActions(body: MiddlewareSyntax[]) {
  return body.filter((node) => {
    if (node.type !== "ExportNamedDeclaration") return false;
    const declaration = node.declaration as
      | { type?: string; declarations?: { init?: MiddlewareSyntax }[] }
      | undefined;
    if (declaration?.type !== "VariableDeclaration") return false;
    return (declaration.declarations ?? []).some((item) => {
      const init = item.init as MiddlewareSyntax | undefined;
      return !!init && JSON.stringify(init).includes("createServerFn");
    });
  }).length;
}

async function resolveImportedMiddlewareLeaf(
  resolver: ReturnType<typeof createMiddlewareGraphResolver>,
  importer: string,
  specifier: string,
  exportName: string,
  browser: boolean,
  seen = new Set<string>(),
  packageRoot?: string,
): Promise<{ resolved: string; exportName: string } | undefined> {
  let resolution: { resolved: string; packageRoot?: string };
  try {
    resolution = await resolver.resolve(importer, specifier, browser, packageRoot);
  } catch (resolutionError) {
    if (!browser) throw resolutionError;
    resolution = await resolver.resolve(importer, specifier, false, packageRoot);
  }
  const resolved = await realpath(resolution.resolved).catch(() => resolution.resolved);
  if (seen.has(resolved)) return undefined;
  seen.add(resolved);
  const contents = await Bun.file(resolved).text();
  if (new RegExp(`\\bexport\\s+(?:const|let|var)\\s+${exportName}\\b`).test(contents))
    return { resolved, exportName };
  for (const match of contents.matchAll(/\bexport\s*\{([^}]+)\}\s*from\s*["']([^"']+)['"]/g)) {
    for (const entry of match[1]!.split(",")) {
      const names = entry.trim().match(/^([\w$]+)(?:\s+as\s+([\w$]+))?$/);
      if (!names) continue;
      const actual = names[1]!;
      const local = names[2] ?? actual;
      if (local !== exportName) continue;
      const leaf = await resolveImportedMiddlewareLeaf(
        resolver,
        resolved,
        match[2]!,
        actual,
        browser,
        seen,
        resolution.packageRoot,
      );
      if (leaf) return leaf;
    }
  }
  return undefined;
}

type SharedMiddlewareNode = {
  type: string;
  name?: string;
  value?: unknown;
  source?: SharedMiddlewareNode;
  specifiers?: SharedMiddlewareNode[];
  imported?: SharedMiddlewareNode;
  local?: SharedMiddlewareNode;
  declaration?: SharedMiddlewareNode;
  declarations?: SharedMiddlewareNode[];
  id?: SharedMiddlewareNode;
  init?: SharedMiddlewareNode;
  kind?: string;
  callee?: SharedMiddlewareNode;
  arguments?: SharedMiddlewareNode[];
  object?: SharedMiddlewareNode;
  property?: SharedMiddlewareNode;
  computed?: boolean;
  properties?: SharedMiddlewareNode[];
  key?: SharedMiddlewareNode;
  shorthand?: boolean;
  method?: boolean;
  params?: SharedMiddlewareNode[];
  body?: SharedMiddlewareNode | SharedMiddlewareNode[];
  argument?: SharedMiddlewareNode;
  left?: SharedMiddlewareNode;
  right?: SharedMiddlewareNode;
  operator?: string;
  async?: boolean;
  generator?: boolean;
  importKind?: string;
  attributes?: unknown[];
  assertions?: unknown[];
};

function safeSharedMiddlewareLeaf(body: MiddlewareSyntax[], runtime: StartFramework, name: string) {
  const [importNode, exportNode] = body as unknown as SharedMiddlewareNode[];
  const [specifier] = importNode?.specifiers ?? [];
  if (
    body.length !== 2 ||
    importNode?.type !== "ImportDeclaration" ||
    importNode.source?.value !== `@tanstack/${runtime}-start` ||
    importNode.importKind === "type" ||
    importNode.specifiers?.length !== 1 ||
    specifier?.type !== "ImportSpecifier" ||
    specifier.importKind === "type" ||
    specifier.imported?.name !== "createMiddleware" ||
    !specifier.local?.name ||
    importNode.attributes?.length ||
    importNode.assertions?.length ||
    exportNode?.type !== "ExportNamedDeclaration" ||
    exportNode.declaration?.type !== "VariableDeclaration" ||
    exportNode.declaration.kind !== "const" ||
    exportNode.declaration.declarations?.length !== 1
  )
    return false;
  const [declaration] = exportNode.declaration.declarations;
  if (declaration?.id?.type !== "Identifier" || declaration.id.name !== name) return false;
  const safeKey = (node: SharedMiddlewareNode | undefined) =>
    node?.type === "Identifier" &&
    !!node.name &&
    !["constructor", "prototype", "__proto__"].includes(node.name);
  const value = (node: SharedMiddlewareNode | undefined, hasContext: boolean): boolean => {
    if (!node) return false;
    if (["StringLiteral", "NumericLiteral", "BooleanLiteral", "NullLiteral"].includes(node.type))
      return true;
    if (node.type === "MemberExpression")
      return (
        hasContext &&
        !node.computed &&
        node.object?.type === "Identifier" &&
        node.object.name === "context" &&
        safeKey(node.property)
      );
    if (node.type === "BinaryExpression")
      return node.operator === "+" && value(node.left, hasContext) && value(node.right, hasContext);
    if (node.type !== "ObjectExpression" || !node.properties) return false;
    const keys = new Set<string>();
    return node.properties.every((property) => {
      if (
        property.type !== "ObjectProperty" ||
        property.computed ||
        property.shorthand ||
        property.method ||
        !safeKey(property.key)
      )
        return false;
      const key = property.key!.name!;
      if (keys.has(key)) return false;
      keys.add(key);
      return value(property.value as SharedMiddlewareNode | undefined, hasContext);
    });
  };
  const callback = (node: SharedMiddlewareNode | undefined): boolean => {
    if (
      node?.type !== "ArrowFunctionExpression" ||
      node.async ||
      node.generator ||
      node.params?.length !== 1
    )
      return false;
    const parameter = node.params[0];
    if (parameter?.type !== "ObjectPattern" || !parameter.properties) return false;
    const names = new Set<string>();
    for (const property of parameter.properties) {
      const local = property.value as SharedMiddlewareNode | undefined;
      const key = property.key?.name;
      if (
        property.type !== "ObjectProperty" ||
        property.computed ||
        !["next", "context"].includes(key ?? "") ||
        local?.type !== "Identifier" ||
        local.name !== key ||
        names.has(key!)
      )
        return false;
      names.add(key!);
    }
    if (!names.has("next")) return false;
    let expression = node.body as SharedMiddlewareNode | undefined;
    if (expression?.type === "BlockStatement") {
      const statements = expression.body as SharedMiddlewareNode[];
      if (statements.length !== 1 || statements[0]?.type !== "ReturnStatement") return false;
      expression = statements[0].argument;
    }
    return (
      expression?.type === "CallExpression" &&
      expression.callee?.type === "Identifier" &&
      expression.callee.name === "next" &&
      (expression.arguments?.length ?? 0) <= 1 &&
      (expression.arguments?.every((argument) => value(argument, names.has("context"))) ?? true)
    );
  };
  let initializer = declaration.init;
  const methods = new Set<string>();
  while (
    initializer?.type === "CallExpression" &&
    initializer.callee?.type === "MemberExpression"
  ) {
    const member = initializer.callee;
    const method = member.property?.name;
    if (
      member.computed ||
      !["client", "server"].includes(method ?? "") ||
      methods.has(method!) ||
      initializer.arguments?.length !== 1 ||
      !callback(initializer.arguments[0])
    )
      return false;
    methods.add(method!);
    initializer = member.object;
  }
  const options = initializer?.arguments?.[0];
  const option = options?.properties?.[0];
  return (
    initializer?.type === "CallExpression" &&
    initializer.callee?.type === "Identifier" &&
    initializer.callee.name === specifier.local.name &&
    initializer.arguments?.length === 1 &&
    options?.type === "ObjectExpression" &&
    options.properties?.length === 1 &&
    option?.type === "ObjectProperty" &&
    !option.computed &&
    !option.shorthand &&
    option.key?.name === "type" &&
    (option.value as SharedMiddlewareNode | undefined)?.type === "StringLiteral" &&
    (option.value as SharedMiddlewareNode).value === "function" &&
    methods.size > 0
  );
}

function hasDynamicMiddlewareLoad(body: MiddlewareSyntax[]) {
  const aliases = new Set<string>();
  const importedCreateRequire = new Set<string>();
  const pendingDeclarations: unknown[] = [...body];
  let changed = true;
  while (changed) {
    changed = false;
    pendingDeclarations.push(...body);
    while (pendingDeclarations.length) {
      const value = pendingDeclarations.pop();
      if (!value || typeof value !== "object") continue;
      if (Array.isArray(value)) {
        pendingDeclarations.push(...value);
        continue;
      }
      const node = value as Record<string, unknown>;
      if (node.type === "ImportDeclaration") {
        const source = node.source as { value?: unknown } | undefined;
        if (source?.value === "node:module") {
          for (const specifier of (node.specifiers as Record<string, unknown>[] | undefined) ??
            []) {
            if (specifier.type === "ImportSpecifier") {
              const imported = specifier.imported as { name?: unknown } | undefined;
              const local = specifier.local as { name?: unknown } | undefined;
              if (imported?.name === "createRequire" && typeof local?.name === "string")
                importedCreateRequire.add(local.name);
            }
          }
        }
      }
      if (node.type === "VariableDeclarator") {
        const id = node.id as { type?: unknown; name?: unknown } | undefined;
        const init = node.init as Record<string, unknown> | undefined;
        if (id?.type === "Identifier" && typeof id.name === "string") {
          if (
            init?.type === "Identifier" &&
            (init.name === "require" || init.name === "eval" || init.name === "Function")
          ) {
            if (!aliases.has(id.name)) {
              aliases.add(id.name);
              changed = true;
            }
          }
          if (
            init?.type === "MemberExpression" &&
            (init.object as { type?: unknown; name?: unknown } | undefined)?.type ===
              "Identifier" &&
            (init.object as { name?: unknown }).name === "globalThis" &&
            (init.property as { type?: unknown; name?: unknown } | undefined)?.type ===
              "Identifier" &&
            (init.property as { name?: unknown }).name === "createRequire"
          ) {
            if (!aliases.has(id.name)) {
              aliases.add(id.name);
              changed = true;
            }
          }
          if (init?.type === "ArrowFunctionExpression") {
            const arrowText = JSON.stringify(init);
            for (const alias of aliases) {
              if (arrowText.includes(`"name":"${alias}"`) && !aliases.has(id.name)) {
                aliases.add(id.name);
                changed = true;
              }
            }
          }
        }
      }
      for (const [key, child] of Object.entries(node)) {
        if (key !== "loc" && key !== "extra" && child && typeof child === "object")
          pendingDeclarations.push(child);
      }
    }
  }
  const pending: unknown[] = [...body];
  while (pending.length) {
    const value = pending.pop();
    if (!value || typeof value !== "object") continue;
    if (Array.isArray(value)) {
      pending.push(...value);
      continue;
    }
    const node = value as Record<string, unknown>;
    if (node.type === "ImportExpression") return true;
    if (
      node.type === "MemberExpression" &&
      (node.property as { type?: unknown; name?: unknown } | undefined)?.name === "constructor" &&
      (node.object as { type?: unknown; property?: { name?: unknown } } | undefined)?.type ===
        "MemberExpression" &&
      (node.object as { property?: { name?: unknown } }).property?.name === "constructor"
    )
      return true;
    const callee = node.callee as { type?: unknown; name?: unknown; object?: unknown } | undefined;
    if (
      node.type === "CallExpression" &&
      ((callee?.type === "Identifier" &&
        (["require", "eval", "Function"].includes(String(callee.name)) ||
          (/createRequire/.test(JSON.stringify(body)) &&
            (aliases.has(String(callee.name)) ||
              importedCreateRequire.has(String(callee.name)))))) ||
        (callee?.type === "MemberExpression" &&
          (callee.object as { type?: unknown; name?: unknown } | undefined)?.type ===
            "Identifier" &&
          ["globalThis", "process", "Bun"].includes(
            String((callee.object as { name?: unknown }).name),
          )))
    )
      return true;
    for (const [key, child] of Object.entries(node)) {
      if (key !== "loc" && key !== "extra" && child && typeof child === "object")
        pending.push(child);
    }
  }
  return false;
}

function opaqueMiddlewareModuleRejected(body: MiddlewareSyntax[]) {
  const aliases = new Set<string>();
  const declarationPending: unknown[] = [...body];
  while (declarationPending.length) {
    const value = declarationPending.pop();
    if (!value || typeof value !== "object") continue;
    if (Array.isArray(value)) {
      declarationPending.push(...value);
      continue;
    }
    const node = value as Record<string, unknown>;
    if (node.type === "ImportDeclaration") {
      const source = node.source as { value?: unknown } | undefined;
      if (source?.value === "node:module") {
        for (const specifier of (node.specifiers as Record<string, unknown>[] | undefined) ?? []) {
          if (specifier.type === "ImportSpecifier") {
            const imported = specifier.imported as { name?: unknown } | undefined;
            const local = specifier.local as { name?: unknown } | undefined;
            if (imported?.name === "createRequire" && typeof local?.name === "string")
              aliases.add(local.name);
          }
        }
      }
    }
    for (const [key, child] of Object.entries(node)) {
      if (key !== "loc" && key !== "extra" && child && typeof child === "object")
        declarationPending.push(child);
    }
  }
  const declarationPending2: unknown[] = [...body];
  let changed = true;
  while (changed) {
    changed = false;
    while (declarationPending2.length) {
      const value = declarationPending2.pop();
      if (!value || typeof value !== "object") continue;
      if (Array.isArray(value)) {
        declarationPending2.push(...value);
        continue;
      }
      const node = value as Record<string, unknown>;
      if (node.type === "VariableDeclarator") {
        const id = node.id as { type?: unknown; name?: unknown } | undefined;
        const init = node.init as
          | {
              type?: unknown;
              object?: { type?: unknown; name?: unknown };
              property?: { type?: unknown; name?: unknown };
            }
          | undefined;
        if (
          id?.type === "Identifier" &&
          typeof id.name === "string" &&
          ((init?.type === "MemberExpression" &&
            init.object?.type === "Identifier" &&
            init.object.name === "globalThis" &&
            init.property?.type === "Identifier" &&
            init.property.name === "createRequire") ||
            (init?.type === "Identifier" &&
              typeof (init as { name?: unknown }).name === "string" &&
              (init as { name?: unknown }).name === "require") ||
            (init?.type === "ArrowFunctionExpression" &&
              (JSON.stringify(init).includes("createRequire") ||
                [...aliases].some((alias) => JSON.stringify(init).includes(alias)))))
        ) {
          aliases.add(id.name);
          changed = true;
        }
      }
      for (const [key, child] of Object.entries(node)) {
        if (key !== "loc" && key !== "extra" && child && typeof child === "object")
          declarationPending2.push(child);
      }
    }
  }
  const bodyJson = JSON.stringify(body);
  if (/createRequire/.test(bodyJson) && aliases.size > 0) return true;
  const pending: unknown[] = [...body];
  while (pending.length) {
    const value = pending.pop();
    if (!value || typeof value !== "object") continue;
    if (Array.isArray(value)) {
      pending.push(...value);
      continue;
    }
    const node = value as Record<string, unknown>;
    if (node.type === "ExportNamedDeclaration") {
      const declaration = node.declaration as
        | {
            type?: unknown;
            kind?: unknown;
            declarations?: {
              id?: { type?: unknown; name?: unknown };
              init?: unknown;
            }[];
          }
        | undefined;
      if (declaration?.type === "VariableDeclaration") {
        if (declaration.kind !== "const") return true;
        for (const declarator of declaration.declarations ?? []) {
          const exportName = declarator.id?.type === "Identifier" ? declarator.id.name : undefined;
          if (!exportName) return true;
          const init = declarator.init;
          const initNodes: unknown[] = [init];
          let createsMiddleware = false;
          let reenters = false;
          while (initNodes.length) {
            const current = initNodes.pop();
            if (!current || typeof current !== "object") continue;
            if (Array.isArray(current)) {
              initNodes.push(...current);
              continue;
            }
            const child = current as Record<string, unknown>;
            if (
              child.type === "Identifier" &&
              typeof child.name === "string" &&
              child.name === "createMiddleware"
            )
              createsMiddleware = true;
            if (
              child.type === "Identifier" &&
              typeof child.name === "string" &&
              child.name === exportName
            )
              reenters = true;
            for (const [key, grandchild] of Object.entries(child)) {
              if (key !== "loc" && key !== "extra" && grandchild && typeof grandchild === "object")
                initNodes.push(grandchild);
            }
          }
          if (!createsMiddleware || reenters) return true;
        }
      }
    }
    if (node.type === "VariableDeclarator") {
      const id = node.id as { type?: unknown; name?: unknown } | undefined;
      const init = node.init as
        | {
            type?: unknown;
            object?: { type?: unknown; name?: unknown };
            property?: { type?: unknown; name?: unknown };
          }
        | undefined;
      if (
        id?.type === "Identifier" &&
        typeof id.name === "string" &&
        init?.type === "MemberExpression" &&
        init.object?.type === "Identifier" &&
        init.object.name === "globalThis" &&
        init.property?.type === "Identifier" &&
        init.property.name === "createRequire"
      )
        aliases.add(id.name);
    }
    if (
      node.type === "Identifier" &&
      typeof node.name === "string" &&
      (["require", "module", "eval", "Function"].includes(node.name) || aliases.has(node.name))
    )
      return true;
    if (node.type === "AssignmentExpression") {
      const left = node.left as Record<string, unknown> | undefined;
      if (
        left?.type === "MemberExpression" &&
        (left.object as Record<string, unknown> | undefined)?.type === "Identifier" &&
        ((left.object as Record<string, unknown>).name === "globalThis" ||
          (left.object as Record<string, unknown>).name === "process")
      )
        return true;
    }
    const callee = node.callee as { type?: unknown; name?: unknown; object?: unknown } | undefined;
    if (
      node.type === "CallExpression" &&
      ((callee?.type === "Identifier" &&
        ["require", "eval", "Function"].includes(String(callee.name))) ||
        (callee?.type === "MemberExpression" &&
          (callee.object as { type?: unknown; name?: unknown } | undefined)?.type ===
            "Identifier" &&
          ["globalThis", "process", "Bun"].includes(
            String((callee.object as { name?: unknown }).name),
          )))
    )
      return true;
    for (const [key, child] of Object.entries(node)) {
      if (key !== "loc" && key !== "extra" && child && typeof child === "object")
        pending.push(child);
    }
  }
  return false;
}

const namespace = "forge-start";
const clientEntryId = "forge-start:client";
const serverEntryId = "forge-start:server";
const orderedRendererId = "forge-start:ordered-renderer";
const routerId = "#tanstack-router-entry";
const startId = "#tanstack-start-entry";
const adaptersId = "#tanstack-start-plugin-adapters";
const resolverId = "#tanstack-start-server-fn-resolver";
const manifestId = "tanstack-start-manifest:v";
const routeTreeId = "virtual:tanstack-route-tree";
const startAssetPrefix = "/_forge/start/";
// App-relative source names may carry dots and `$param`, but no hidden or parent segments.
const flightSourceFile = /^(?:(?!\.)[\w.$-]+\/)*(?!\.)[\w.$-]+\.[jt]sx?$/;
const flightExtensions = ["", ".ts", ".tsx", ".js", ".jsx"];
const flightId = "forge-start:flight";
const nativeFormsId = "forge-start:native-forms";
const flightUrl = "/_forge/start-flight";
const flightProvider = "flight-provider.mjs";
const scriptFile = /\.[cm]?[jt]sx?$/;
const serverModule = /(?:^|[/\\])(?:server(?:[/\\.]|$)|[^/\\]+\.server\.)/;
const environmentFactories = /\b(?:createServerOnlyFn|createClientOnlyFn|createIsomorphicFn)\b/;
const environmentFallback =
  /'create(?:ServerOnlyFn\(\) functions can only be called on the server|ClientOnlyFn\(\) functions can only be called on the client)!'/g;
const otherServerTransforms =
  /\bcreateServerFn\b|(?:\bserver\b|["'`]server["'`]\s*\]?)(?:\s|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*)*:/;
const unsupportedServerTransforms = new RegExp(
  `${environmentFactories.source}|${otherServerTransforms.source}`,
);
const useServerSource = /["'`]use server["'`]/;
const unsupportedSource = new RegExp(
  `${unsupportedServerTransforms.source}|${useServerSource.source}`,
);
const routeServerShorthand =
  /[{,](?:\s|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*)*server(?:\s|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*)*[,}]/;
const computedProperty = /\](?:\s|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*)*:/;
const routeServerKey = /"server"|'server'/;
const runtimeHelpers = new Map([
  ["getStartOptions", "() => window.__TSS_START_OPTIONS__"],
  ["getRouterInstance", "() => window.__TSR_ROUTER__"],
  ["getGlobalStartContext", "() => void 0"],
]);

function checkUnsupportedSource(file: string, source: string, checkUseServer = true) {
  if ((checkUseServer ? unsupportedSource : unsupportedServerTransforms).test(source)) {
    throw new Error(`Forge TanStack Start: unsupported server or environment transform in ${file}`);
  }
}

function hasUnprovenFlightUse(
  root: string,
  file: string,
  source: string,
  inspectRouterAccess: boolean,
  router: string,
): boolean {
  const imports = new Bun.Transpiler({ loader: scriptLoader(file) }).scanImports(source);
  if (imports.some(({ path }) => path === "forge-start:flight-stream")) return true;
  if (
    inspectRouterAccess &&
    imports.some(({ path }) => {
      if (path === routerId) return true;
      try {
        return Bun.resolveSync(path, dirname(file)) === router;
      } catch {
        return false;
      }
    })
  )
    return true;
  if (
    !imports.some(
      ({ path }) => path === flightId || (inspectRouterAccess && path === "@tanstack/react-router"),
    )
  )
    return false;
  type Node = {
    type: string;
    name?: string;
    value?: string | Node;
    imported?: Node;
    local?: Node;
    source?: Node;
    callee?: Node;
    body?: Node;
    key?: Node;
    id?: Node;
    init?: Node;
    object?: Node;
    property?: Node;
    argument?: Node;
    expression?: Node;
    consequent?: Node;
    alternate?: Node;
    computed?: boolean;
    shorthand?: boolean;
    properties?: Node[];
    arguments?: Node[];
    specifiers?: Node[];
    importKind?: string;
  };
  type Path = {
    node: Node;
    parentPath?: Path;
    scope: {
      getBinding(
        name: string,
      ): { referencePaths: Path[]; path: Path; constant: boolean } | undefined;
    };
  };
  const parse = loadFlightParser(root);
  const ast = parse(source, {
    sourceType: "module",
    sourceFilename: file,
    plugins: /\.[jt]sx$/.test(file) ? ["typescript", "jsx"] : ["typescript"],
    createParenthesizedExpressions: true,
    tokens: true,
  });
  let declarations = 0;
  let routerDeclarations = 0;
  let unsafe = false;
  const parentRouteOptions = new Set<Node>();
  const receiverReferences: Path[] = [];
  const isStaticValue = (value: Node | string | undefined, scope: Path["scope"]): boolean => {
    if (!value || typeof value === "string") return false;
    if (["StringLiteral", "NumericLiteral", "BooleanLiteral", "NullLiteral"].includes(value.type))
      return true;
    if (value.type === "Identifier") {
      if (value.name === "Infinity" && !scope.getBinding("Infinity")) return true;
      const binding = value.name ? scope.getBinding(value.name) : undefined;
      return !!(
        binding?.constant &&
        binding.path.node.type === "VariableDeclarator" &&
        binding.path.node.init &&
        ["StringLiteral", "NumericLiteral", "BooleanLiteral", "NullLiteral"].includes(
          binding.path.node.init.type,
        )
      );
    }
    return (
      value.type === "ObjectExpression" &&
      !!value.properties?.every(
        (property) =>
          property.type === "ObjectProperty" &&
          !property.computed &&
          property.key?.name !== "__proto__" &&
          property.key?.value !== "__proto__" &&
          isStaticValue(property.value, scope),
      )
    );
  };
  const safeRouteOptions = (options: Node, scope: Path["scope"]) =>
    options.properties?.every((property) => {
      if (property.type === "SpreadElement") {
        const call = property.argument;
        const binding = call?.callee?.name ? scope.getBinding(call.callee.name) : undefined;
        const handlers = call?.arguments?.[0];
        return !!(
          call?.type === "CallExpression" &&
          binding?.path.node.type === "ImportSpecifier" &&
          binding.path.node.imported?.name === "nativeFormRouteOptions" &&
          binding.path.parentPath?.node.source?.value === "forge-start:native-forms" &&
          call.arguments?.length === 1 &&
          handlers?.type === "ObjectExpression" &&
          handlers.properties?.length === 1 &&
          handlers.properties[0]?.type === "ObjectProperty" &&
          !handlers.properties[0].computed &&
          handlers.properties[0].key?.name === "POST" &&
          typeof handlers.properties[0].value === "object" &&
          ["ArrowFunctionExpression", "FunctionExpression"].includes(
            handlers.properties[0].value.type,
          )
        );
      }
      if (property.type !== "ObjectProperty" || property.computed) return false;
      const name = property.key?.name;
      if (name === "getParentRoute" || name === "loader" || name === "component")
        return (
          typeof property.value === "object" &&
          ["ArrowFunctionExpression", "FunctionExpression"].includes(property.value.type)
        );
      return (name === "path" || name === "staleTime") && isStaticValue(property.value, scope);
    });
  parse.loadScope()(ast, {
    Identifier(identifierPath) {
      const path = identifierPath as unknown as Path;
      const parent = path.parentPath?.node;
      if (
        path.node.name === "eval" &&
        !(
          parent?.type === "ObjectProperty" &&
          !parent.computed &&
          !parent.shorthand &&
          parent.key === path.node
        )
      )
        unsafe = true;
    },
    ThisExpression(thisPath) {
      receiverReferences.push(thisPath as unknown as Path);
    },
    Super(superPath) {
      receiverReferences.push(superPath as unknown as Path);
    },
    ImportDeclaration(importPath) {
      const path = importPath as unknown as Path;
      if (inspectRouterAccess && path.node.source?.value === "@tanstack/react-router") {
        routerDeclarations++;
        if (path.node.importKind === "type") return;
        for (const specifier of path.node.specifiers ?? []) {
          if (specifier.importKind === "type") continue;
          if (
            specifier.type !== "ImportSpecifier" ||
            ![
              "createRootRoute",
              "createRoute",
              "createRouter",
              "HeadContent",
              "Link",
              "Outlet",
              "Scripts",
            ].includes(specifier.imported?.name ?? "")
          )
            unsafe = true;
        }
        return;
      }
      if (path.node.source?.value !== flightId) return;
      declarations++;
      if (path.node.importKind === "type") return;
      for (const specifier of path.node.specifiers ?? []) {
        if (specifier.importKind === "type") continue;
        if (specifier.type !== "ImportSpecifier") {
          unsafe = true;
          continue;
        }
        if (specifier.imported?.name !== "loadFlight") continue;
        const binding = specifier.local?.name && path.scope.getBinding(specifier.local.name);
        if (!binding) {
          unsafe = true;
          continue;
        }
        for (const reference of binding.referencePaths) {
          const call = reference.parentPath;
          const loader = call?.parentPath;
          const property = loader?.parentPath;
          const object = property?.parentPath;
          const route = object?.parentPath;
          const routeName = route?.node.callee?.name;
          const routeBinding = routeName ? route?.scope.getBinding(routeName) : undefined;
          if (
            call?.node.type !== "CallExpression" ||
            call.node.callee !== reference.node ||
            loader?.node.type !== "ArrowFunctionExpression" ||
            loader.node.body !== call?.node ||
            property?.node.type !== "ObjectProperty" ||
            property.node.computed ||
            property.node.key?.name !== "loader" ||
            object?.node.type !== "ObjectExpression" ||
            route?.node.type !== "CallExpression" ||
            routeBinding?.path.node.type !== "ImportSpecifier" ||
            routeBinding.path.node.imported?.name !== "createRoute" ||
            routeBinding.path.parentPath?.node.source?.value !== "@tanstack/react-router"
          )
            unsafe = true;
          const declaration = route?.parentPath;
          const routeVariable = declaration?.node.id?.name;
          const routeObjectBinding = routeVariable && declaration?.scope.getBinding(routeVariable);
          if (
            declaration?.node.type !== "VariableDeclarator" ||
            !routeObjectBinding ||
            !routeObjectBinding.constant ||
            routeObjectBinding.path !== declaration ||
            declaration.parentPath?.parentPath?.node.type === "ExportNamedDeclaration"
          ) {
            unsafe = true;
            continue;
          }
          for (const routeReference of routeObjectBinding.referencePaths) {
            const parent = routeReference.parentPath;
            const member = parent?.node;
            const useLoaderData =
              member?.type === "MemberExpression" &&
              member.object === routeReference.node &&
              !member.computed &&
              member.property?.name === "useLoaderData" &&
              parent?.parentPath?.node.type === "CallExpression" &&
              parent.parentPath.node.callee === member;
            const addChildren = parent?.parentPath;
            const treeProperty = addChildren?.parentPath;
            const routerOptions = treeProperty?.parentPath;
            const routerCall = routerOptions?.parentPath;
            const rootName = addChildren?.node.callee?.object?.name;
            const rootBinding = rootName ? addChildren?.scope.getBinding(rootName) : undefined;
            const rootFactoryName = rootBinding?.path.node.init?.callee?.name;
            const rootFactoryBinding = rootFactoryName
              ? rootBinding?.path.scope.getBinding(rootFactoryName)
              : undefined;
            const routerName = routerCall?.node.callee?.name;
            const routerBinding = routerName ? routerCall?.scope.getBinding(routerName) : undefined;
            const routerReturn = routerCall?.parentPath;
            const routerBody = routerReturn?.parentPath;
            const routerFactory = routerBody?.parentPath;
            const factoryName = routerFactory?.node.id?.name;
            const factoryBinding = factoryName
              ? routerFactory?.scope.getBinding(factoryName)
              : undefined;
            const children =
              parent?.node.type === "ArrayExpression" &&
              addChildren?.node.type === "CallExpression" &&
              addChildren.node.callee?.type === "MemberExpression" &&
              !addChildren.node.callee.computed &&
              addChildren.node.callee.property?.name === "addChildren" &&
              rootBinding?.constant &&
              rootBinding?.path.node.type === "VariableDeclarator" &&
              rootBinding.path.node.init?.type === "CallExpression" &&
              rootFactoryBinding?.path.node.type === "ImportSpecifier" &&
              rootFactoryBinding.path.node.imported?.name === "createRootRoute" &&
              rootFactoryBinding.path.parentPath?.node.source?.value === "@tanstack/react-router" &&
              treeProperty?.node.type === "ObjectProperty" &&
              !treeProperty.node.computed &&
              treeProperty.node.key?.name === "routeTree" &&
              routerOptions?.node.type === "ObjectExpression" &&
              routerCall?.node.type === "CallExpression" &&
              routerBinding?.path.node.type === "ImportSpecifier" &&
              routerBinding.path.node.imported?.name === "createRouter" &&
              routerBinding.path.parentPath?.node.source?.value === "@tanstack/react-router" &&
              routerReturn?.node.type === "ReturnStatement" &&
              routerBody?.node.type === "BlockStatement" &&
              routerFactory?.node.type === "FunctionDeclaration" &&
              routerFactory.node.id?.name === "getRouter" &&
              routerFactory.parentPath?.node.type === "ExportNamedDeclaration" &&
              factoryBinding?.constant &&
              factoryBinding.path === routerFactory &&
              factoryBinding.referencePaths.every(
                (reference) => reference === routerFactory.parentPath,
              );
            if (!useLoaderData && !children) {
              unsafe = true;
              continue;
            }
            if (!children || !rootBinding || !parent || !addChildren) continue;
            const rootOptions = rootBinding.path.node.init?.arguments?.[0];
            if (
              rootOptions?.type !== "ObjectExpression" ||
              !safeRouteOptions(rootOptions, rootBinding.path.scope)
            )
              unsafe = true;
            else parentRouteOptions.add(rootOptions);
            if (routerOptions?.node.type === "ObjectExpression") {
              parentRouteOptions.add(routerOptions.node);
              if (
                routerOptions.node.properties?.some(
                  (property) =>
                    property.type !== "ObjectProperty" ||
                    property.computed ||
                    property.key?.name === "__proto__" ||
                    property.key?.value === "__proto__" ||
                    (property !== treeProperty?.node &&
                      (property.key?.name === "routeTree" ||
                        !isStaticValue(property.value, routerOptions.scope))),
                )
              )
                unsafe = true;
            }
            const isTreeElement = (reference: Path) => {
              let current = reference;
              while (current.parentPath && current.parentPath.node !== parent.node) {
                const container = current.parentPath;
                if (
                  container.node.type !== "ArrayExpression" &&
                  !(
                    container.node.type === "SpreadElement" &&
                    container.node.argument === current.node
                  ) &&
                  !(
                    container.node.type === "ParenthesizedExpression" &&
                    container.node.expression === current.node
                  ) &&
                  !(
                    container.node.type === "ConditionalExpression" &&
                    (container.node.consequent === current.node ||
                      container.node.alternate === current.node)
                  )
                )
                  return false;
                current = container;
              }
              return current.parentPath?.node === parent.node;
            };
            for (const rootReference of rootBinding.referencePaths) {
              let rootValue = rootReference;
              while (
                rootValue.parentPath?.node.type === "ParenthesizedExpression" &&
                rootValue.parentPath.node.expression === rootValue.node
              )
                rootValue = rootValue.parentPath;
              const rootParent = rootValue.parentPath;
              if (
                rootParent &&
                rootParent.node === addChildren.node.callee &&
                rootParent.node.object === rootValue.node &&
                rootValue === rootReference
              )
                continue;
              const parentProperty = rootParent?.parentPath;
              const routeOptions = parentProperty?.parentPath;
              if (routeOptions?.node.type === "ObjectExpression")
                parentRouteOptions.add(routeOptions.node);
              const childCall = routeOptions?.parentPath;
              const childFactoryName = childCall?.node.callee?.name;
              const childFactoryBinding = childFactoryName
                ? childCall?.scope.getBinding(childFactoryName)
                : undefined;
              const childDeclaration = childCall?.parentPath;
              const childName = childDeclaration?.node.id?.name;
              const childBinding = childName && childDeclaration?.scope.getBinding(childName);
              if (
                rootParent?.node.type !== "ArrowFunctionExpression" ||
                rootParent.node.body !== rootValue.node ||
                parentProperty?.node.type !== "ObjectProperty" ||
                parentProperty.node.computed ||
                parentProperty.node.key?.name !== "getParentRoute" ||
                routeOptions?.node.type !== "ObjectExpression" ||
                !safeRouteOptions(routeOptions.node, routeOptions.scope) ||
                childCall?.node.type !== "CallExpression" ||
                childFactoryBinding?.path.node.type !== "ImportSpecifier" ||
                childFactoryBinding.path.node.imported?.name !== "createRoute" ||
                childFactoryBinding.path.parentPath?.node.source?.value !==
                  "@tanstack/react-router" ||
                childDeclaration?.node.type !== "VariableDeclarator" ||
                !childBinding ||
                !childBinding.constant ||
                childBinding.path.node !== childDeclaration.node ||
                childDeclaration.parentPath?.parentPath?.node.type === "ExportNamedDeclaration" ||
                !childBinding.referencePaths.every((reference) => {
                  const member = reference.parentPath;
                  return (
                    isTreeElement(reference) ||
                    (member?.node.type === "MemberExpression" &&
                      member.node.object === reference.node &&
                      !member.node.computed &&
                      member.node.property?.name === "useLoaderData" &&
                      member.parentPath?.node.type === "CallExpression" &&
                      member.parentPath.node.callee === member.node)
                  );
                })
              )
                unsafe = true;
            }
          }
        }
      }
    },
  });
  for (const reference of receiverReferences) {
    let current: Path | undefined = reference;
    while (current) {
      if (parentRouteOptions.has(current.node)) {
        unsafe = true;
        break;
      }
      current = current.parentPath;
    }
  }
  return (
    unsafe ||
    declarations !== imports.filter(({ path }) => path === flightId).length ||
    (inspectRouterAccess &&
      routerDeclarations !== imports.filter(({ path }) => path === "@tanstack/react-router").length)
  );
}

async function selectStartRuntime(root: string) {
  const file = Bun.file(resolve(root, "package.json"));
  const manifest = (await file.exists()) ? await file.json() : {};
  const dependencies = {
    ...manifest.dependencies,
    ...manifest.devDependencies,
    ...manifest.optionalDependencies,
    ...manifest.peerDependencies,
  };
  const candidates = ["react", "vue", "solid"];
  const runtimes = candidates.filter((target) => dependencies[`@tanstack/${target}-start`]);
  if (!runtimes.length) {
    for (const target of candidates) {
      try {
        Bun.resolveSync(`@tanstack/${target}-start/package.json`, root);
        runtimes.push(target);
      } catch {}
    }
  }
  if (runtimes.length > 1) {
    throw new Error(`Forge TanStack Start: ambiguous Start runtimes: ${runtimes.join(", ")}`);
  }
  return runtimes[0] === "solid" ? "solid" : runtimes[0] === "vue" ? "vue" : "react";
}

async function checkRouteTarget(root: string, runtime: StartFramework) {
  for (const name of ["tsr.config.json", "tsr.config.ts", "tsr.config.js"]) {
    const path = resolve(root, name);
    if (!(await Bun.file(path).exists())) continue;
    let target: unknown;
    if (name.endsWith(".json")) {
      target = (await Bun.file(path).json())?.target;
    } else {
      let result: { target?: unknown } | undefined;
      const child = Bun.spawn(
        [
          process.execPath,
          "--no-install",
          "--no-env-file",
          "--eval",
          "const config = await import(process.argv[1]); process.send({ target: config.default?.target }); process.disconnect();",
          pathToFileURL(path).href,
        ],
        {
          cwd: root,
          stdout: "ignore",
          stderr: "pipe",
          timeout: 10_000,
          ipc(message) {
            result = message;
          },
        },
      );
      const [exit, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
      if (exit !== 0 || !result) {
        throw new Error(`Forge TanStack Start: could not read ${name}: ${stderr.trim()}`);
      }
      target = result.target;
    }
    if ((target === "react" || target === "vue" || target === "solid") && target !== runtime) {
      throw new Error(
        `Forge TanStack Start: router target ${target} conflicts with ${runtime} Start`,
      );
    }
    return;
  }
}

function incompatibleStartRuntime(detail: string, cause?: unknown) {
  return new Error(`Forge TanStack Start: incompatible native server function runtime: ${detail}`, {
    cause,
  });
}

function resolveStartRuntimeExport(specifier: string, from: string) {
  try {
    return Bun.resolveSync(specifier, from);
  } catch (cause) {
    throw incompatibleStartRuntime(`cannot resolve ${specifier} from ${from}`, cause);
  }
}

async function requireStartRuntimePackage(name: string, expected: string, from: string) {
  const path = resolveStartRuntimeExport(`${name}/package.json`, from);
  let manifest: { name?: unknown; version?: unknown } | null;
  try {
    manifest = await Bun.file(path).json();
  } catch (cause) {
    throw incompatibleStartRuntime(`cannot read ${name} metadata at ${path}`, cause);
  }
  if (manifest?.name !== name || manifest.version !== expected) {
    const installed = typeof manifest?.version === "string" ? manifest.version : "unknown version";
    throw incompatibleStartRuntime(`${name} ${installed} at ${path}; expected ${expected}`);
  }
}

async function requireServerCoreClient(entry: string) {
  const from = dirname(entry);
  await requireStartRuntimePackage("@tanstack/start-client-core", "1.170.40", from);
  resolveStartRuntimeExport("@tanstack/start-client-core", from);
  resolveStartRuntimeExport("@tanstack/start-client-core/client-rpc", from);
}

async function requireNativeServerFunctionRuntime(root: string, runtime: StartFramework) {
  const start = `@tanstack/${runtime}-start`;
  const startServer = `${start}-server`;
  await requireStartRuntimePackage(start, "1.170.1", root);
  resolveStartRuntimeExport(`${start}/client`, root);
  const serverEntry = resolveStartRuntimeExport(`${start}/server-entry`, root);
  const server = resolveStartRuntimeExport(`${start}/server`, dirname(serverEntry));
  await requireStartRuntimePackage(
    startServer,
    runtime === "react" ? "1.167.53" : "1.167.51",
    dirname(server),
  );
  const handler = resolveStartRuntimeExport(startServer, dirname(server));
  await requireStartRuntimePackage("@tanstack/start-server-core", "1.169.46", dirname(handler));
  const handlerCore = resolveStartRuntimeExport("@tanstack/start-server-core", dirname(handler));
  await requireServerCoreClient(handlerCore);

  const runtimeExports = new Map<string, string>();
  for (const [specifier, name, version, subpath] of [
    [start, "@tanstack/start-client-core", "1.170.40", ""],
    [`${start}/client-rpc`, "@tanstack/start-client-core", "1.170.40", "/client-rpc"],
    [`${start}/ssr-rpc`, "@tanstack/start-server-core", "1.169.46", "/createSsrRpc"],
    [`${start}/server-rpc`, "@tanstack/start-server-core", "1.169.46", "/createServerRpc"],
  ] as const) {
    const entry = resolveStartRuntimeExport(specifier, root);
    const from = dirname(entry);
    await requireStartRuntimePackage(name, version, from);
    const dependency = resolveStartRuntimeExport(`${name}${subpath}`, from);
    if (name === "@tanstack/start-server-core") await requireServerCoreClient(dependency);
    runtimeExports.set(specifier, entry);
  }
  return runtimeExports;
}

function scriptLoader(file: string): "js" | "jsx" | "ts" | "tsx" {
  if (file.endsWith("tsx")) return "tsx";
  if (file.endsWith("jsx")) return "jsx";
  return /\.[cm]?ts$/.test(file) ? "ts" : "js";
}

function compilerInputs() {
  type Scan = ReturnType<Bun.Transpiler["scan"]>;
  const modules = new Map<string, Scan>();
  return {
    record(file: string, source: string) {
      const { imports, exports } = new Bun.Transpiler({ loader: scriptLoader(file) }).scan(source);
      modules.set(file.replaceAll("\\", "/"), { imports, exports: exports.sort() });
    },
    snapshot() {
      return [...modules.keys()].sort().map((file) => ({ file, ...modules.get(file)! }));
    },
  };
}

function lowerRuntimeHelper(path: string, source: string, browser: boolean) {
  const name = path.split(/[/\\]/).at(-1)!.slice(0, -3);
  if (
    name === "getStartContextServerOnly" &&
    source.includes("createServerOnlyFn(getStartContext)")
  ) {
    return browser
      ? 'export function getStartContextServerOnly() { throw new Error("TanStack Start context is server-only"); }'
      : 'export { getStartContext as getStartContextServerOnly } from "@tanstack/start-storage-context";';
  }
  const client = runtimeHelpers.get(name);
  const marker = `createIsomorphicFn().client(${client}).server(`;
  if (!client || !source.includes(marker)) {
    throw new Error(`Forge TanStack Start: unsupported installed runtime helper ${name}`);
  }
  if (browser) return `export const ${name} = ${client};`;
  const start = source.indexOf(marker) + marker.length;
  const end = source.indexOf(`);\nexport { ${name} };`, start);
  if (end < 0)
    throw new Error(`Forge TanStack Start: unsupported installed runtime helper ${name}`);
  return `import { getStartContext } from "@tanstack/start-storage-context";\nexport const ${name} = ${source.slice(start, end)};`;
}

type ProviderModule = { contents: string; path: string };
type DiscoverAction = (file: AdmittedSource, source: string) => Promise<string | undefined>;
const actionPackagePath = /^node_modules\/(?:@[^/]+\/)?[^/]+\//;
const actionFactory = /\bcreateServerFn\b/;

async function loadSolidCompiler(root: string) {
  let core: string;
  let preset: string;
  try {
    core = Bun.resolveSync("@babel/core", root);
    preset = Bun.resolveSync("babel-preset-solid", root);
  } catch (cause) {
    throw new Error(
      "Forge TanStack Start: Solid requires @babel/core and babel-preset-solid in the app",
      { cause },
    );
  }
  const babel = (await import(pathToFileURL(core).href)) as {
    transformAsync: (source: string, options: object) => Promise<{ code?: string | null } | null>;
  };
  const solid = (await import(pathToFileURL(preset).href)).default;
  return async (path: string, source: string, browser: boolean) => {
    const result = await babel.transformAsync(source, {
      filename: path,
      configFile: false,
      babelrc: false,
      parserOpts: path.endsWith(".tsx") ? { plugins: ["jsx", "typescript"] } : undefined,
      presets: [[solid, { generate: browser ? "dom" : "ssr", hydratable: true }]],
    });
    if (typeof result?.code !== "string")
      throw new Error(`Forge TanStack Start: Solid transform failed for ${path}`);
    return result.code;
  };
}

function nativePlugin(
  root: string,
  router: string,
  runtime: StartFramework,
  modules: ReadonlyMap<string, string | ProviderModule>,
  browser: boolean,
  inputs?: ReturnType<typeof compilerInputs>,
  inspect?: (file: string, source: string, browser: boolean) => Promise<void>,
  callers?: ReadonlyMap<string, string>,
  react?: Awaited<ReturnType<typeof loadReactCompiler>>,
  lazyRoutes?: Map<string, string>,
  rustCompiler?: string,
  solid?: Awaited<ReturnType<typeof loadSolidCompiler>>,
  discoverAction?: DiscoverAction,
  admitSource?: Awaited<ReturnType<typeof createWorkspaceSourceAdmission>>,
  flightSource?: {
    entry: string;
    publicRender: boolean;
    publicComposite: boolean;
    nativeForms: ReadonlyMap<string, string>;
    noteDirectProviderUse(): void;
  },
  ownedStyles?: ReadonlyMap<string, OwnedRouteStyle>,
  workspaceWatchFiles?: Set<string>,
  autoComponents?: AutoRouteComponents,
  middlewareFiles?: ReadonlyMap<string, string>,
  middlewareSources?: ReadonlySet<string>,
  middlewareResolutions?: ReadonlyMap<string, string>,
  verifiedServerMiddleware?: ReadonlyMap<string, string>,
  verifiedSelectorServerFiles?: ReadonlySet<string>,
): BunPlugin {
  const host = new ForgePluginHost();
  host.register(tanstackRouterPlugin);
  let ordinaryRoutes: ReadonlyMap<string, string> | undefined;
  const vueStyles = new Map<string, { contents: string; resolveDir: string }>();
  const autoRouteModules = new Map<string, string>();
  const importedAppModules = new Set<string>();
  const flightRouterModules = new Set<string>();
  const mayProjectEnvironment = (file: string, source: string) =>
    !!rustCompiler &&
    (environmentFactories.test(source) ||
      new Bun.Transpiler({ loader: file.endsWith(".vue") ? "ts" : scriptLoader(file) })
        .scanImports(source)
        .some(
          ({ path, kind }) => kind === "import-statement" && path === `@tanstack/${runtime}-start`,
        ));
  const projectEnvironment = async (path: string, source: string) => {
    if (!rustCompiler) return source;
    const projected = await projectRustStartEnvironment({
      executable: rustCompiler,
      root,
      path,
      source,
      framework: runtime,
      target: browser ? "browser" : "server",
    });
    if (projected === undefined)
      throw new Error(
        `Forge TanStack Start: environment projection requires app-owned source: ${path}`,
      );
    return projected;
  };
  const loadLowered = async (
    path: string,
    source: string,
  ): Promise<{
    contents: string;
    loader: ReturnType<typeof scriptLoader>;
    resolveDir: string;
  }> => {
    const compileSolid = /\.[jt]sx$/.test(path) ? solid : undefined;
    return {
      contents: compileSolid ? await compileSolid(path, source, browser) : source,
      loader: compileSolid ? (path.endsWith(".tsx") ? "ts" : "js") : scriptLoader(path),
      resolveDir: dirname(path),
    };
  };
  return {
    name: "forge-native-tanstack-start",
    setup(builder) {
      if (middlewareResolutions?.size) {
        const resolvePinnedMiddleware = async ({
          importer,
          path,
        }: {
          importer: string;
          path: string;
        }) => {
          let resolved = middlewareResolutions.get(middlewareResolutionKey(importer, path));
          if (verifiedSelectorServerFiles?.has(importer)) {
            if (!resolved || !verifiedSelectorServerFiles.has(resolved))
              throw new Error(`Unprovable dynamic middleware import in ${importer}`);
            return { path: resolved, namespace: "file" };
          }
          if (!resolved && isAbsolute(importer)) {
            const canonicalImporter = await realpath(importer).catch(() => importer);
            resolved = middlewareResolutions.get(middlewareResolutionKey(canonicalImporter, path));
          }
          if (resolved) return { path: resolved, namespace: "file" };
        };
        builder.onResolve({ filter: /.*/ }, resolvePinnedMiddleware);
        builder.onResolve({ filter: /.*/, namespace }, resolvePinnedMiddleware);
      }
      builder.onResolve(
        { filter: /\.forge-auto-route(?:-\d+)?\.[jt]sx?$/ },
        ({ path, resolveDir }) => {
          const target = resolve(resolveDir, path);
          if (autoRouteModules.has(target)) return { path: target };
        },
      );
      builder.onLoad({ filter: /\.forge-auto-route(?:-\d+)?\.[jt]sx?$/ }, ({ path }) => {
        const contents = autoRouteModules.get(resolve(path));
        if (contents !== undefined) return loadLowered(path, contents);
      });
      if (runtime === "vue" && browser) {
        builder.onResolve({ filter: /^forge-start:vue-style:/ }, ({ path }) => {
          if (vueStyles.has(path)) return { path, namespace: "forge-start-vue-style" };
        });
        builder.onLoad({ filter: /.*/, namespace: "forge-start-vue-style" }, ({ path }) => ({
          ...vueStyles.get(path)!,
          loader: "css",
        }));
      }
      const resolveVirtual = ({ path, importer }: { path: string; importer: string }) => {
        if (
          !browser &&
          flightSource &&
          (path === flightId || path === "forge-start:flight-stream") &&
          /(?:^|[/\\])node_modules[/\\]/.test(importer) &&
          !/[/\\]start-server-core[/\\]dist[/\\]esm[/\\]createStartHandler\.js$/.test(importer)
        )
          flightSource.noteDirectProviderUse();
        if (path === flightId && !flightSource) {
          throw new Error(
            "Forge TanStack Start: Flight requires an explicit tanstackStart.flight opt-in",
          );
        }
        if (path === routerId) return { path: router };
        if (path === routeTreeId || modules.has(path)) return { path, namespace };
        if (path.startsWith("#tanstack-") || path.startsWith("tanstack-start-")) {
          throw new Error(`Forge TanStack Start: unsupported runtime module ${path}`);
        }
        return undefined;
      };
      builder.onResolve({ filter: /routeTree\.gen(?:\.[jt]s)?$/ }, async ({ path, importer }) => {
        if (await claimGeneratedRouteTree(root, importer, path))
          return { path: routeTreeId, namespace };
      });
      builder.onResolve({ filter: /.*/ }, resolveVirtual);
      builder.onResolve({ filter: /.*/, namespace }, resolveVirtual);
      builder.onLoad({ filter: /.*/, namespace }, async ({ path }) => {
        if (path === routeTreeId) {
          const route = await host.runResolve({ id: path, importer: router });
          const tree = route && (await host.runLoad(route.id));
          if (!tree) throw new Error("Forge TanStack Start: could not link the app route tree");
          if (runtime !== "react") await checkRouteTarget(root, runtime);
          const contents =
            runtime !== "react"
              ? tree.replace(
                  ' from "@tanstack/react-router";',
                  ` from "@tanstack/${runtime}-router";`,
                )
              : tree;
          const linked = lazyRoutes ? linkLazyRoutes(contents, lazyRoutes, ownedStyles) : contents;
          if (autoComponents) {
            ordinaryRoutes = ordinaryGeneratedRoutes(contents);
            const ids = /^export const forgeRoutes = (\[.*\]);$/m.exec(contents)?.[1];
            if (ids) for (const id of JSON.parse(ids) as string[]) autoComponents.routes?.add(id);
          }
          return { contents: linked, loader: "js", resolveDir: root };
        }
        const module = modules.get(path)!;
        return typeof module === "string"
          ? { contents: module, loader: "jsx", resolveDir: root }
          : loadLowered(module.path, module.contents);
      });
      builder.onLoad(
        {
          filter:
            /[/\\]start-client-core[/\\]dist[/\\]esm[/\\](?:getStartOptions|getRouterInstance|getGlobalStartContext|getStartContextServerOnly)\.js$/,
        },
        async ({ path }) => ({
          contents: lowerRuntimeHelper(path, await Bun.file(path).text(), browser),
          loader: "js",
          resolveDir: dirname(path),
        }),
      );
      if (!browser && flightSource) {
        builder.onLoad(
          { filter: /[/\\]start-server-core[/\\]dist[/\\]esm[/\\]createStartHandler\.js$/ },
          async ({ path }) => {
            const source = await Bun.file(path).text();
            const ast = loadFlightParser(root)(source, {
              sourceType: "module",
              sourceFilename: path,
              plugins: [],
              createParenthesizedExpressions: true,
              tokens: true,
            });
            const dispatcher = ast.program.body.find(
              (node) =>
                node.type === "FunctionDeclaration" && node.id?.name === "handleServerRoutes",
            );
            const body = dispatcher?.body;
            const statements =
              body && !Array.isArray(body) && Array.isArray(body.body) ? body.body : [];
            const declaration = statements.find(
              (node) =>
                node.type === "VariableDeclaration" &&
                node.declarations?.some((item) => item.id?.name === "terminalHandler"),
            );
            const terminal = declaration?.declarations?.find(
              (item) => item.id?.name === "terminalHandler",
            )?.init;
            if (
              createHash("sha256").update(source).digest("hex") !==
                "487192f446b9d91a5627cb5a7de9c77c40db41517679f1b6d4ca4d4a65054596" ||
              terminal?.type !== "ArrowFunctionExpression" ||
              source.slice(terminal.start, terminal.end) !==
                "(ctx) => executeRouter(ctx.context, matchedRoutes, router)"
            )
              throw new Error("Forge TanStack Start: unsupported Flight route dispatcher");
            return {
              contents:
                `import { dispatchRegisteredNativeForm, nativeFormJsonResponse } from "forge-start:flight-stream";\n` +
                source.slice(0, terminal.start) +
                `(async (ctx) => {
                  if (!ctx.response && ctx.request === request && request.method === "POST" && !request.bodyUsed && !request.body?.locked && request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data;") && !new Map(${JSON.stringify([...flightSource.nativeForms])}).has(pathname)) {
                    const form = await dispatchRegisteredNativeForm(request);
                    if (form.handled) {
                      if (form.response) return form.response;
                      if (request.headers.get("accept") === "application/json") return nativeFormJsonResponse(form.direct ? null : form.formState[0]);
                      ctx.context = safeObjectMerge(ctx.context, form.direct ? { __forgeNativeFormExecuted: true } : { __forgeNativeFormState: form.formState });
                    }
                  }
                  return executeRouter(ctx.context, matchedRoutes, router);
                })` +
                source.slice(terminal.end),
              loader: "js",
              resolveDir: dirname(path),
            };
          },
        );
      }
      if (solid) {
        builder.onLoad(
          {
            filter:
              /[/\\]node_modules[/\\](?:@tanstack[/\\]solid-router[/\\]dist[/\\]source|@solidjs[/\\]meta[/\\]dist)[/\\].*\.jsx$/,
          },
          async ({ path }) => ({
            contents: await solid(path, await Bun.file(path).text(), browser),
            loader: "js",
            resolveDir: dirname(path),
          }),
        );
      }
      if (browser) {
        builder.onResolve(
          {
            filter:
              /^(?:node:|bun:|@tanstack\/(?:(?:react|vue|solid)-start\/(?:server|ssr-rpc|rsc|client-only)|start-server-core|(?:react|vue|solid)-start-server|start-storage-context))/,
          },
          ({ path }) => {
            if (flightSource && path === "@tanstack/react-start/rsc/serialization/client") return;
            throw new Error(
              `Forge TanStack Start: unsupported or server-only browser import: ${path}`,
            );
          },
        );
      }
      builder.onLoad({ filter: /.*/ }, async ({ path: resolvedPath }) => {
        const orderedRendererPath = resolve(import.meta.dir, "../renderer/upstream-ordered.ts");
        if (
          (await realpath(resolvedPath).catch(() => resolvedPath)) ===
          (await realpath(orderedRendererPath).catch(() => orderedRendererPath))
        ) {
          return loadLowered(resolvedPath, await Bun.file(resolvedPath).text());
        }
        if (!browser && verifiedServerMiddleware?.size && scriptFile.test(resolvedPath)) {
          const contents =
            verifiedServerMiddleware.get(resolvedPath) ??
            verifiedServerMiddleware.get(await realpath(resolvedPath));
          if (contents !== undefined) return loadLowered(resolvedPath, contents);
        }
        if (browser && middlewareFiles?.size && scriptFile.test(resolvedPath)) {
          const contents =
            middlewareFiles.get(resolvedPath) ?? middlewareFiles.get(await realpath(resolvedPath));
          if (contents !== undefined) return loadLowered(resolvedPath, contents);
        }
        if (resolvedPath === flightSource?.entry) {
          if (!browser && flightSource.publicRender) {
            flightSource.noteDirectProviderUse();
            return {
              contents: `export { renderFlight${flightSource.publicComposite ? ", renderComposite" : ""} } from "forge-start:flight-stream";`,
              loader: "js",
              resolveDir: root,
            };
          }
          throw new Error(
            "Forge TanStack Start: import the Flight provider through forge-start:flight",
          );
        }
        const admitted = await admitSource?.(resolvedPath);
        if (admitted?.kind === "workspace") workspaceWatchFiles?.add(admitted.path);
        const path = admitted?.path ?? resolvedPath;
        const local = admitted?.file ?? relative(root, resolvedPath).replaceAll("\\", "/");
        const dependency = admitted
          ? admitted.kind !== "app"
          : /(?:^|[/\\])node_modules[/\\]/.test(resolvedPath);
        if (dependency && !(admitSource && actionPackagePath.test(local))) return undefined;
        if ((admitSource && !admitted) || isAbsolute(local) || /^\.\.(?:\/|$)/.test(local)) {
          if (middlewareSources?.has(await realpath(resolvedPath))) return undefined;
          if (middlewareSources) throw new Error("Unsupported middleware path");
          throw new Error(
            `Forge TanStack Start: native build imports a source file outside the app: ${path}`,
          );
        }
        if (browser && serverModule.test(local)) {
          throw new Error(`Forge TanStack Start: server-only file in the browser graph: ${local}`);
        }
        if (runtime === "vue" && local.endsWith(".vue")) {
          let environmentFile: string | undefined;
          let contents = await compileVueSfc(root, path, {
            validateScript(source, file) {
              if (browser && serverModule.test(file)) {
                throw new Error(
                  `Forge TanStack Start: server-only file in the browser graph: ${file}`,
                );
              }
              if (!dependency && mayProjectEnvironment(file, source)) {
                if (otherServerTransforms.test(source) || useServerSource.test(source))
                  checkUnsupportedSource(file, source);
                environmentFile = file;
              } else {
                checkUnsupportedSource(file, source);
              }
            },
            stylesheet(contents, filename, index) {
              if (!browser) return;
              const specifier = `forge-start:vue-style:${index}/${local}.css`;
              vueStyles.set(specifier, { contents, resolveDir: dirname(filename) });
              return specifier;
            },
          });
          if (environmentFile !== undefined) {
            const projected = await projectEnvironment(environmentFile, contents);
            checkUnsupportedSource(
              environmentFile,
              projected === contents ? contents : projected.replace(environmentFallback, "''"),
            );
            contents = projected;
          }
          return { contents, loader: "js", resolveDir: dirname(path) };
        }
        if (scriptFile.test(local)) {
          let source = await Bun.file(path).text();
          if (!browser && flightSource) {
            if (!dependency) {
              const imports = new Bun.Transpiler({ loader: scriptLoader(path) }).scanImports(
                source,
              );
              const entryBody =
                path === router
                  ? loadFlightParser(root)(source, {
                      sourceType: "module",
                      sourceFilename: path,
                      plugins: /\.[jt]sx$/.test(path) ? ["typescript", "jsx"] : ["typescript"],
                      createParenthesizedExpressions: true,
                      tokens: true,
                    }).program.body
                  : [];
              const entryReexportsOnly =
                entryBody.length > 0 &&
                entryBody.every(
                  (statement) => statement.type === "ExportNamedDeclaration" && statement.source,
                );
              if (
                imports.some(({ path }) => path === flightId) &&
                imports.some(({ path }) => path === "@tanstack/react-router")
              )
                flightRouterModules.add(await realpath(path).catch(() => path));
              for (const { path: specifier } of entryReexportsOnly ? [] : imports) {
                try {
                  const target = Bun.resolveSync(specifier, dirname(path));
                  importedAppModules.add(await realpath(target).catch(() => target));
                } catch {}
              }
              if ([...flightRouterModules].some((target) => importedAppModules.has(target)))
                flightSource.noteDirectProviderUse();
            }
            if (hasUnprovenFlightUse(root, path, source, !dependency, router))
              flightSource.noteDirectProviderUse();
          }
          const caller = callers?.get(local);
          if (caller !== undefined) return loadLowered(path, caller);
          if (admitted && actionFactory.test(source)) {
            const replacement = await discoverAction?.(admitted, source);
            if (replacement !== undefined) return loadLowered(path, replacement);
            if (
              dependency &&
              new Bun.Transpiler({ loader: scriptLoader(local) })
                .scanImports(source)
                .some(({ path }) => /^@tanstack\/(?:react|vue|solid)-start$/.test(path))
            ) {
              throw new Error(`Forge TanStack Start: unsupported package action in ${local}`);
            }
          }
          if (dependency) return undefined;
          const original = source;
          if (mayProjectEnvironment(local, source)) source = await projectEnvironment(path, source);
          const projectedEnvironment = source !== original;
          const guardSource = (contents: string) =>
            projectedEnvironment ? contents.replace(environmentFallback, "''") : contents;
          if (
            !verifiedServerMiddleware?.has(resolvedPath) &&
            !verifiedServerMiddleware?.has(await realpath(resolvedPath).catch(() => resolvedPath))
          )
            if (!browser && verifiedServerMiddleware?.size) {
              const canonical = await realpath(resolvedPath).catch(() => resolvedPath);
              if (
                !verifiedServerMiddleware.has(resolvedPath) &&
                !verifiedServerMiddleware.has(canonical)
              ) {
                await inspect?.(local, source, browser);
              }
            } else {
              await inspect?.(local, source, browser);
            }
          if (
            rustCompiler &&
            /^src\/routes\/.*\.[jt]sx?$/.test(local) &&
            (unsupportedSource.test(guardSource(source)) ||
              (/\bcreateFileRoute\b/.test(source) &&
                (routeServerShorthand.test(source) ||
                  (routeServerKey.test(source) && computedProperty.test(source)))))
          ) {
            const { output, code } = await invokeRustStartCompiler(
              rustCompiler,
              ["route-v1", /\.[jt]sx$/.test(local) ? "tsx" : "ts", "--framework", runtime],
              { input: source, maxStdoutBytes: 16 * 1024 * 1024 },
            );
            const header = /^FORGE_START_ROUTE 1\n(\d+) (\d+)\n/.exec(output);
            if (code !== 0 || !header)
              throw new Error(`Forge TanStack Start: unsupported file route handler in ${local}`);
            const body = Buffer.from(output.slice(header[0].length));
            const [browserLength, guardLength] = header.slice(1).map(Number);
            if (
              !Number.isSafeInteger(browserLength) ||
              !Number.isSafeInteger(guardLength) ||
              browserLength! + guardLength! !== body.length
            )
              throw new Error(`Invalid Forge Rust route frame for ${local}`);
            const decoder = new TextDecoder("utf-8", { fatal: true });
            const browserSource = decoder.decode(body.subarray(0, browserLength));
            const guard = decoder.decode(body.subarray(browserLength));
            if (unsupportedSource.test(guardSource(guard)))
              throw new Error(
                `Forge TanStack Start: unsupported server or environment transform in ${local}`,
              );
            if (browser) {
              source = browserSource;
            } else {
              inputs?.record(local, source);
              return loadLowered(path, react ? await react(path, source) : source);
            }
          }
          const resolvedCanonical = await realpath(resolvedPath).catch(() => resolvedPath);
          const relativeResolved = relative(root, resolvedCanonical).replaceAll("\\", "/");
          if (
            browser ||
            (!middlewareSources?.has(resolvedPath) &&
              !middlewareSources?.has(resolvedCanonical) &&
              !middlewareSources?.has(relativeResolved) &&
              !verifiedServerMiddleware?.has(resolvedPath) &&
              !verifiedServerMiddleware?.has(resolvedCanonical) &&
              !verifiedServerMiddleware?.has(relativeResolved))
          )
            checkUnsupportedSource(local, guardSource(source));
          inputs?.record(local, source);
          const routeId = ordinaryRoutes?.get(resolve(path));
          if (
            autoComponents &&
            routeId &&
            source === original &&
            (!autoComponents.verified || autoComponents.verified.has(routeId))
          ) {
            const split = autoComponents.transform(
              path,
              routeId,
              source,
              autoComponents.verified?.get(routeId)?.css,
            );
            if (split) {
              for (const { target, virtualContents } of split.groups)
                autoRouteModules.set(resolve(target), virtualContents);
              autoComponents.targets.set(
                routeId,
                split.groups.map(({ target }) => target),
              );
              return loadLowered(path, split.contents);
            }
          }
          if (solid && /\.[jt]sx$/.test(local)) {
            return {
              contents: await solid(path, source, browser),
              loader: local.endsWith(".tsx") ? "ts" : "js",
              resolveDir: dirname(path),
            };
          }
          if (react) {
            const contents = await react(path, source);
            if (contents !== source) return { contents, loader: "js", resolveDir: dirname(path) };
          }
          if (source !== original) return loadLowered(path, source);
        }
        return undefined;
      });
    },
  };
}

async function bundle(config: BuildConfig) {
  try {
    return await Bun.build(config);
  } catch (error) {
    if (!(error instanceof AggregateError)) throw error;
    throw new Error(
      `Forge TanStack Start (${config.target}):\n${error.errors.map((diagnostic) => String(diagnostic)).join("\n")}`,
      { cause: error },
    );
  }
}

async function resolveMiddlewareGraphImport(
  importer: string,
  specifier: string,
  runtime: StartFramework,
  browser: boolean,
  development: boolean,
) {
  let result: Awaited<ReturnType<Bun.PluginBuilder["resolve"]>> | undefined;
  await bundle({
    entrypoints: ["forge-start:middleware-resolution"],
    target: browser ? "browser" : "bun",
    ...(runtime === "solid" && { conditions: ["solid", browser ? "browser" : "node"] }),
    ...(browser && development && { development: true }),
    plugins: [
      {
        name: "forge-start-middleware-resolution",
        setup(builder) {
          builder.onResolve({ filter: /^forge-start:middleware-resolution$/ }, ({ path }) => ({
            path,
            namespace: "forge-start-middleware-resolution",
          }));
          builder.onLoad(
            { filter: /.*/, namespace: "forge-start-middleware-resolution" },
            async () => {
              result = await builder.resolve(specifier, {
                kind: "import-statement",
                resolveDir: dirname(importer),
                importer,
              });
              return { contents: "export {};", loader: "js" };
            },
          );
        },
      },
    ],
  });
  if (
    !result ||
    result.errors.length ||
    result.external ||
    result.namespace !== "file" ||
    !isAbsolute(result.path)
  ) {
    throw new Error(`Cannot prove middleware resolution for ${specifier} in ${importer}`);
  }
  return realpath(result.path);
}

async function findEntry(stem: string) {
  const candidates = [".ts", ".tsx", ".js", ".jsx"].map((extension) => stem + extension);
  const existing = await Promise.all(candidates.map((path) => Bun.file(path).exists()));
  const matches = candidates.filter((_, index) => existing[index]);
  if (matches.length > 1)
    throw new Error(`Forge TanStack Start: ambiguous entry: ${matches.join(", ")}`);
  return matches[0];
}

async function exactStartPath(root: string, canonicalRoot: string, file: string) {
  const path = resolve(root, file);
  const stats = await lstat(path);
  if (stats.isSymbolicLink() || (await realpath(path)) !== resolve(canonicalRoot, file)) {
    throw new Error(`Forge TanStack Start: expected an exact, non-symlink path: ${file}`);
  }
  return stats;
}

async function discoverServerFunctionModules(root: string, canonicalRoot: string, entry: string) {
  const directory = entry.replaceAll("\\", "/");
  if (
    !/^src(?:\/[A-Za-z0-9_-]+)+$/.test(directory) ||
    directory.split("/").includes("node_modules") ||
    serverModule.test(directory)
  ) {
    throw new Error(
      `Forge TanStack Start: expected a dedicated action directory below src: ${entry}`,
    );
  }
  if (!(await exactStartPath(root, canonicalRoot, directory)).isDirectory()) {
    throw new Error(`Forge TanStack Start: expected an action directory: ${entry}`);
  }
  const modules = (await readdir(resolve(root, directory)))
    .filter((name) => /\.functions\.[jt]sx?$/.test(name))
    .sort()
    .map((name) => `${directory}/${name}`);
  if (!modules.length) {
    throw new Error(`Forge TanStack Start: no .functions.ts or .functions.tsx modules in ${entry}`);
  }
  return modules;
}

type OwnedRouteStyle = {
  source: string;
  output: BuildOutput["outputs"][number];
  url: string;
  type: string;
};

async function buildOwnedRouteStyles(
  root: string,
  clientPrefix: string,
  config: Readonly<Record<string, string>> = {},
) {
  const styles = new Map<string, OwnedRouteStyle>();
  const urls = new Set<string>();
  const sources = new Set<string>();
  const canonicalRoot = Object.keys(config).length ? await realpath(root) : root;
  for (const [id, file] of Object.entries(config)) {
    if (
      !/^(?:src\/)(?:[\w-]+\/)*[\w-]+\.css$/.test(file) ||
      file.split("/").includes("node_modules") ||
      !(await exactStartPath(root, canonicalRoot, file)).isFile()
    ) {
      throw new Error(`Forge TanStack Start: invalid owned route stylesheet ${file}`);
    }
    const source = resolve(root, file);
    const { outputs, metafile } = await bundle({
      entrypoints: [source],
      target: "browser",
      metafile: true,
      naming: "route-[hash].[ext]",
    });
    const [output] = outputs;
    const name = output?.path.replace(/^\.\//, "");
    const inputs = Object.values(metafile?.inputs ?? {});
    const metadata = Object.values(metafile?.outputs ?? {});
    if (
      outputs.length !== 1 ||
      !output ||
      !/^route-[\w-]+\.css$/.test(name ?? "") ||
      inputs.length !== 1 ||
      inputs[0]!.imports.length ||
      metadata.length !== 1 ||
      metadata[0]!.imports.length
    ) {
      throw new Error(`Forge TanStack Start: owned route stylesheet must be standalone: ${file}`);
    }
    const url = `${clientPrefix}${name}` as const;
    if (urls.has(url) || sources.has(source)) {
      throw new Error(`Forge TanStack Start: duplicate owned route stylesheet ${file}`);
    }
    urls.add(url);
    sources.add(source);
    styles.set(id, { source, output, url, type: "text/css; charset=utf-8" });
  }
  return styles;
}

function linkLazyRoutes(
  tree: string,
  lazyRoutes: Map<string, string>,
  ownedStyles?: ReadonlyMap<string, OwnedRouteStyle>,
) {
  const routes = /^export const forgeRoutes = (\[.*\]);$/m.exec(tree)?.[1];
  if (!routes) return tree;
  const ids = JSON.parse(routes) as string[];
  const imports =
    /^((?:const )?route(\d+)(?: = .*?)?\.lazy\()\(\) => import\(("(?:[^"\\]|\\.)*")\)\.then\(\(module\) => module\.Route\)\);$/gm;
  const linked = tree.replace(imports, (original, prefix: string, index: string, file: string) => {
    const id = ids[Number(index)];
    if (id === undefined) return original;
    lazyRoutes.set(id, JSON.parse(file));
    const style = ownedStyles?.get(id);
    if (!style) return original;
    return `${prefix}async () => { const [module] = await Promise.all([import(${file}), forgeLoadStylesheet(${JSON.stringify(style.url)})]); return module.Route; });`;
  });
  if (!ownedStyles?.size) return linked;
  return `${browserStylesheetLoader}\n${linked}`;
}

function normalizedBuildPath(path: string) {
  return resolve(path).replace(/^[A-Z]:/, (drive) => drive.toLowerCase());
}

function browserArtifacts(
  client: BuildOutput,
  lazyRoutes: ReadonlyMap<string, string>,
  clientPrefix: string,
  boundaries: readonly string[] = [],
  autoRoutes?: ReadonlyMap<string, readonly string[]>,
) {
  const entries = client.outputs.filter(
    (output) => output.kind === "entry-point" && output.path.endsWith(".js"),
  );
  const outputName = (path: string) => path.replaceAll("\\", "/").replace(/^\.\//, "");
  const entry = entries.find((output) => !boundaries.includes(outputName(output.path)));
  if (
    !entry ||
    entries.length !== boundaries.length + 1 ||
    boundaries.some((boundary) => !entries.some((output) => outputName(output.path) === boundary))
  ) {
    throw new Error("Forge TanStack Start: unexpected browser JavaScript entries");
  }
  const assets = new Map(
    client.outputs.map((output) => {
      const name = outputName(output.path);
      const css = name.endsWith(".css");
      const script = name.endsWith(".js") && (entries.includes(output) || output.kind === "chunk");
      const media = output.kind === "asset" ? startAssetType(name) : undefined;
      if ((!css && !script && !media) || !/^[\w-]+\.\w+$/.test(name)) {
        throw new Error(
          `Forge TanStack Start: unsupported browser artifact ${output.path} (${output.kind})`,
        );
      }
      return [
        name,
        {
          output,
          url: `${clientPrefix}${name}`,
          type: css ? "text/css; charset=utf-8" : (media ?? "text/javascript; charset=utf-8"),
        },
      ] as const;
    }),
  );
  if (assets.size !== client.outputs.length || !client.metafile) {
    throw new Error("Forge TanStack Start: invalid browser artifact graph");
  }
  const graph = new Map(
    Object.entries(client.metafile.outputs).map(([path, metadata]) => [outputName(path), metadata]),
  );
  const entryName = outputName(entry.path);
  const staticScripts = (start: string) => {
    const names = new Set([start]);
    for (const name of names) {
      const metadata = graph.get(name);
      if (!metadata) throw new Error(`Forge TanStack Start: missing browser metadata for ${name}`);
      for (const edge of metadata.imports) {
        if (edge.kind !== "import-statement" || !edge.path.startsWith("./")) continue;
        const target = posix.normalize(edge.path);
        if (target.endsWith(".js") && assets.has(target)) names.add(target);
      }
    }
    return names;
  };
  const preloadNames = staticScripts(entryName);
  const stylesForScripts = (scripts: Iterable<string>) => {
    const styles = new Set<string>();
    for (const name of scripts) {
      const css = graph.get(name)?.cssBundle;
      if (!css) continue;
      const target = outputName(css);
      if (!target.endsWith(".css") || !assets.has(target)) {
        throw new Error(`Forge TanStack Start: missing browser stylesheet ${css} for ${name}`);
      }
      styles.add(target);
    }
    return styles;
  };
  const rootStyles = stylesForScripts(preloadNames);
  const associatedStyles = stylesForScripts(graph.keys());
  for (const name of assets.keys()) {
    if (name.endsWith(".css") && !associatedStyles.has(name)) rootStyles.add(name);
  }
  const chunksByEntry = new Map<string, string>();
  for (const [name, metadata] of graph) {
    if (metadata.entryPoint && name.endsWith(".js") && assets.get(name)?.output.kind === "chunk") {
      chunksByEntry.set(normalizedBuildPath(metadata.entryPoint), name);
    }
  }
  const lazyAssets = (file: string) => {
    const chunk = chunksByEntry.get(normalizedBuildPath(file));
    if (!chunk || preloadNames.has(chunk)) return;
    const scripts = staticScripts(chunk);
    const preloads = [...scripts]
      .filter((name) => !preloadNames.has(name))
      .map((name) => `${clientPrefix}${name}`);
    const css = [...stylesForScripts(scripts)]
      .filter((name) => !rootStyles.has(name))
      .map((name) => `${clientPrefix}${name}`);
    return { preloads, css };
  };
  const routePreloads = new Map<string, NonNullable<ReturnType<typeof lazyAssets>>>();
  for (const [id, file] of lazyRoutes) {
    const assets = lazyAssets(file);
    if (assets) routePreloads.set(id, assets);
  }
  const autoRouteCss = new Map<string, string[][]>();
  for (const [id, files] of autoRoutes ?? []) {
    const groups = files.map(lazyAssets);
    if (!groups.every((group) => group?.preloads.length)) continue;
    const preloads = new Set<string>();
    const groupCss: string[][] = [];
    for (const group of groups) {
      if (!group) continue;
      for (const preload of group.preloads) preloads.add(preload);
      groupCss.push(group.css);
    }
    const nonempty = groupCss.filter((css) => css.length);
    if (
      nonempty.length &&
      nonempty.every((css) => JSON.stringify(css) === JSON.stringify(nonempty[0]))
    ) {
      const inputs = client.metafile.inputs;
      const owners = Object.values(inputs).filter((input) =>
        input.imports.some(
          (edge) =>
            edge.kind === "dynamic-import" &&
            edge.entryPoint &&
            normalizedBuildPath(edge.entryPoint) === normalizedBuildPath(files[0]!),
        ),
      );
      const direct = owners[0]?.imports.filter((edge) => inputs[edge.path]?.format === "css") ?? [];
      const sheets = nonempty[0]!.map((href) => graph.get(posix.basename(href)));
      if (
        owners.length === 1 &&
        direct.length &&
        direct.every(
          (edge) =>
            edge.kind === "import-statement" &&
            !edge.external &&
            !inputs[edge.path]!.imports.length,
        ) &&
        sheets.length === 1 &&
        sheets[0] &&
        !sheets[0].imports.length &&
        JSON.stringify(Object.keys(sheets[0].inputs)) ===
          JSON.stringify(direct.map((edge) => edge.path))
      ) {
        for (let index = 0; index < groupCss.length; index++) groupCss[index] = [...nonempty[0]!];
      }
    }
    const css = orderedAutoRouteStyles(groupCss);
    if (!css) continue;
    routePreloads.set(id, { preloads: [...preloads], css });
    autoRouteCss.set(id, groupCss);
  }
  return {
    assets: [...assets.values()],
    eagerInputs: new Set(
      [...preloadNames].flatMap((name) =>
        Object.keys(graph.get(name)?.inputs ?? {}).map(normalizedBuildPath),
      ),
    ),
    clientUrl: `${clientPrefix}${entryName}`,
    preloads: [...preloadNames].map((name) => `${clientPrefix}${name}`),
    css: [...rootStyles].map((name) => `${clientPrefix}${name}`),
    routePreloads,
    autoRouteCss,
    flightDeps: new Map(
      boundaries.map((boundary) => {
        const scripts = staticScripts(boundary);
        return [
          boundary,
          {
            js: [...scripts].map((name) => `${clientPrefix}${name}`),
            css: [...stylesForScripts(scripts)].map((name) => `${clientPrefix}${name}`),
          },
        ];
      }),
    ),
  };
}

async function verifiedStartRouteCss(
  root: string,
  client: BuildOutput,
  routes: ReadonlyMap<string, string>,
  artifacts: ReturnType<typeof browserArtifacts>,
  clientPrefix: string,
) {
  if (routes.size < 2 || artifacts.css.length !== 1 || artifacts.routePreloads.size !== routes.size)
    return;
  const { inputs, outputs } = client.metafile!;
  const assets = new Map(artifacts.assets.map((asset) => [asset.url, asset]));
  const metadata = (url: string) => outputs[`./${posix.basename(url)}`];
  const entry = metadata(artifacts.clientUrl);
  const eager = metadata(artifacts.css[0]!);
  if (
    !entry ||
    !eager ||
    eager.imports.length ||
    entry.cssBundle !== `./${posix.basename(artifacts.css[0]!)}`
  )
    return;
  const sourceOrder = Object.keys(eager.inputs);
  const [shell] = sourceOrder;
  if (!shell || sourceOrder.length !== routes.size + 2) return;
  const localCss = (source: string) => {
    const path = resolve(source);
    return (
      /^src\/(?:[\w-]+\/)*[\w-]+\.css$/.test(relative(root, path).replaceAll("\\", "/")) &&
      inputs[source]?.format === "css" &&
      !inputs[source].imports.length
    );
  };
  if (
    !sourceOrder.every(localCss) ||
    Object.entries(inputs).some(
      ([source, input]) => input.format === "css" && !Object.hasOwn(eager.inputs, source),
    )
  )
    return;

  const oldStyles = new Set(artifacts.css);
  const claimed = new Set([shell]);
  const routeSources = new Map<string, { reference: string; exclusive: string }>();
  const routeOwners = new Set<string>();
  let shared: string | undefined;
  for (const [id, file] of routes) {
    if (!/^\/[\w-]+$/.test(id)) return;
    const route = artifacts.routePreloads.get(id);
    if (!route || route.css.length !== 1) return;
    const [reference] = route.css as [string];
    const sheet = metadata(reference);
    const owner = Object.keys(inputs).find((source) => resolve(source) === resolve(file));
    const chunk = route.preloads.find((url) => metadata(url)?.entryPoint === owner);
    if (
      !owner ||
      !chunk ||
      metadata(chunk)?.cssBundle !== `./${posix.basename(reference)}` ||
      !entry.imports.some(
        ({ path, kind }) => kind === "dynamic-import" && path === `./${posix.basename(chunk)}`,
      ) ||
      !sheet ||
      sheet.imports.length ||
      oldStyles.has(reference)
    )
      return;
    const direct = inputs[owner]?.imports.filter(({ path }) => inputs[path]?.format === "css");
    if (
      direct?.length !== 2 ||
      direct.some(({ external, kind }) => external || kind !== "import-statement")
    )
      return;
    const [common, exclusive] = direct.map(({ path }) => path) as [string, string];
    if (
      (shared && common !== shared) ||
      common === exclusive ||
      claimed.has(common) ||
      claimed.has(exclusive) ||
      Object.keys(sheet.inputs).length !== 2 ||
      !Object.hasOwn(sheet.inputs, common) ||
      !Object.hasOwn(sheet.inputs, exclusive)
    )
      return;
    shared = common;
    claimed.add(exclusive);
    routeOwners.add(owner);
    routeSources.set(id, { reference, exclusive });
    oldStyles.add(reference);
  }
  if (!shared || artifacts.assets.some(({ url }) => url.endsWith(".css") && !oldStyles.has(url)))
    return;
  const shellOwners = Object.entries(inputs).filter(
    ([owner, input]) =>
      !routeOwners.has(owner) && input.imports.some(({ path }) => inputs[path]?.format === "css"),
  );
  const [shellOwner] = shellOwners;
  if (
    shellOwners.length !== 1 ||
    !shellOwner ||
    !/\/src\/routes\/__root\.[jt]sx?$/.test(`/${shellOwner[0]}`) ||
    !Object.hasOwn(entry.inputs, shellOwner[0]) ||
    shellOwner[1].imports
      .filter(({ path }) => inputs[path]?.format === "css")
      .some(({ path, kind, external }) => path !== shell || kind !== "import-statement" || external)
  )
    return;

  const standalone = await bundle({
    entrypoints: sourceOrder.map((source) => resolve(source)),
    target: "browser",
    metafile: true,
    minify: { whitespace: true },
    naming: "route-[hash].[ext]",
  });
  if (!standalone.metafile || standalone.outputs.length !== sourceOrder.length) return;
  const selected = new Map<string, { href: string; bytes: Uint8Array }>();
  const published: typeof artifacts.assets = [];
  for (const output of standalone.outputs) {
    const name = output.path.replace(/^\.\//, "");
    const meta: Bun.BuildMetafile["outputs"][string] | undefined =
      standalone.metafile.outputs[`./${name}`];
    const source = meta?.entryPoint;
    if (
      !/^route-[\w-]+\.css$/.test(name) ||
      !source ||
      !sourceOrder.includes(source) ||
      selected.has(source) ||
      !meta ||
      meta.imports.length ||
      Object.keys(meta.inputs).length !== 1 ||
      !Object.hasOwn(meta.inputs, source) ||
      standalone.metafile.inputs[source]?.imports.length !== 0 ||
      standalone.metafile.inputs[source]?.bytes !== inputs[source]?.bytes
    )
      return;
    const href = `${clientPrefix}${name}`;
    if (assets.has(href)) return;
    selected.set(source, { href, bytes: new Uint8Array(await output.arrayBuffer()) });
    published.push({ output, url: href, type: "text/css; charset=utf-8" });
  }
  const original = async (href: string) => ({
    href,
    bytes: new Uint8Array(await assets.get(href)!.output.arrayBuffer()),
  });
  const trimFinalLine = (bytes: Uint8Array) =>
    Buffer.from(bytes)
      .toString("latin1")
      .replace(/\r?\n$/, "");
  if (
    trimFinalLine((await original(artifacts.css[0]!)).bytes) !==
    sourceOrder.map((source) => trimFinalLine(selected.get(source)!.bytes)).join("")
  )
    return;
  const references = new Map(
    await Promise.all(
      [...routeSources].map(
        async ([id, { reference, exclusive }]) =>
          [
            id,
            { reference: await original(reference), exclusive: selected.get(exclusive)! },
          ] as const,
      ),
    ),
  );
  const plan = planLazyRouteCss(selected.get(shell)!, selected.get(shared)!, references);
  if (!plan) return;
  return { plan, published, oldStyles };
}

async function hasStaleStartCss(
  outdir: string,
  published: ReturnType<typeof browserArtifacts>["assets"],
) {
  const expected = new Set(published.map(({ url }) => posix.basename(url)));
  const names = await readdir(resolve(outdir, "public", startAssetPrefix.slice(1))).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return [];
      throw error;
    },
  );
  return names.some((name) => name.endsWith(".css") && !expected.has(name));
}

async function prepareFlight(
  root: string,
  options: TanStackStartFlightConfig,
  isStartAction: (file: string, source: string) => boolean | Promise<boolean>,
  clientPrefix: string,
  actionEndpoint: string,
  generation?: string,
  refresh = false,
  providerParcelGeneration = generation,
  assetPlugin?: BunPlugin,
  envDefine: Readonly<Record<string, string>> = {},
) {
  const manifest = await Bun.file(resolve(root, "package.json")).json();
  for (const [name, version] of [
    ["@tanstack/react-start", "1.170.1"],
    ["react", "19.3.1"],
    ["react-dom", "19.3.1"],
    ["react-server-dom-parcel", "19.3.1"],
  ] as const) {
    const installed = Bun.file(resolve(root, "node_modules", name, "package.json"));
    if (
      manifest.dependencies?.[name] !== version ||
      !(await installed.exists()) ||
      (await installed.json()).version !== version
    ) {
      throw new Error(`Forge TanStack Start Flight requires an app-local ${name}@${version}`);
    }
  }
  const canonicalRoot = await realpath(root);
  const sourcePath = async (file: string) => {
    if (
      !flightSourceFile.test(file) ||
      file.split("/").includes("node_modules") ||
      !(await exactStartPath(root, canonicalRoot, file)).isFile()
    ) {
      throw new Error(`Forge TanStack Start: invalid Flight source ${file}`);
    }
    return resolve(root, file);
  };
  const entry = await sourcePath(options.entry);
  const actionId = (file: string, name: string) =>
    createHash("sha256")
      .update(JSON.stringify([file, name]))
      .digest("hex")
      .slice(0, 24);
  let parser: ReturnType<typeof loadFlightParser> | undefined;
  const actionPlans = new Map<string, ReturnType<typeof lowerFlightServerFile>>();
  const planActions = (file: string, contents: string) => {
    if (!contents.includes("use server")) return;
    if (!actionPlans.has(file)) {
      parser ??= loadFlightParser(root);
      actionPlans.set(
        file,
        lowerFlightServerFile(file, contents, parser, (name) => actionId(file, name)),
      );
    }
    return actionPlans.get(file);
  };
  const linkedActions = new Map<string, ReadonlyMap<string, string>>();
  const linkActions = async (
    file: string,
    plan: Extract<NonNullable<ReturnType<typeof planActions>>, { kind: "file" }>,
    chain: readonly string[] = [],
  ): Promise<ReadonlyMap<string, string>> => {
    if (chain.includes(file)) {
      throw new Error(
        `Forge TanStack Start: cyclic Flight use server forwarding: ${[...chain, file].join(" -> ")}`,
      );
    }
    const cached = linkedActions.get(file);
    if (cached) return cached;
    const exports = new Map(plan.exports);
    for (const [exported, { source, name }] of plan.forwards) {
      const path = resolve(root, dirname(file), source);
      const local = relative(root, path).replaceAll("\\", "/");
      const ownedPath = await sourcePath(local);
      if (resolve(Bun.resolveSync(source, dirname(resolve(root, file)))) !== ownedPath) {
        throw new Error(
          `Forge TanStack Start: Flight forwarding target must resolve to ${local}: ${file}`,
        );
      }
      const target = planActions(local, await Bun.file(ownedPath).text());
      const id =
        target?.kind === "file" && (await linkActions(local, target, [...chain, file])).get(name);
      if (!id) {
        throw new Error(
          `Forge TanStack Start: Flight forwarding target must be a use server action export: ${file} -> ${source}#${name}`,
        );
      }
      exports.set(exported, id);
    }
    linkedActions.set(file, exports);
    return exports;
  };
  const nativeForms = new Map<string, string>();
  const formSources = new Set<string>();
  for (const [path, target] of Object.entries(options.nativeForms ?? {})) {
    if (
      !/^\/(?:[\w-]+(?:\/[\w-]+)*)?$/.test(path) ||
      path.startsWith("/_") ||
      typeof target !== "string" ||
      !/^[^#]+#[A-Za-z_$][\w$]*$/.test(target) ||
      !flightSourceFile.test(target.slice(0, target.indexOf("#")))
    ) {
      throw new Error("Forge TanStack Start: invalid Flight native form declaration");
    }
    const [file, name] = target.split("#") as [string, string];
    const source = await sourcePath(file);
    const plan = planActions(file, await Bun.file(source).text());
    const id = plan?.kind === "file" && (await linkActions(file, plan)).get(name);
    if (!id) {
      throw new Error(
        `Forge TanStack Start: native form target must be a named use server export: ${target}`,
      );
    }
    nativeForms.set(path, `forge:file${generation ? `:${generation}` : ""}#${id}`);
    formSources.add(source);
  }
  const assertion =
    options.clientBoundary === undefined ? undefined : await sourcePath(options.clientBoundary);
  const directive = /^(?:\s|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*)*(["'])use client\1(?:\s*;|[\r\n]|$)/;
  const scan = (path: string, code: string) =>
    new Bun.Transpiler({ loader: scriptLoader(path) }).scan(code);
  const entryCode = await Bun.file(entry).text();
  const providerEntryDir = dirname(entry);
  for (const match of entryCode.matchAll(/(?:import|export)[^;\n]*?["']([^"']+)["']/g)) {
    const dependency = match[1]?.trim();
    if (!dependency || !/^\.\//.test(dependency)) continue;
    const candidate = resolve(providerEntryDir, dependency);
    for (const owned of flightExtensions.map((extension) => candidate + extension)) {
      const source = await Bun.file(owned)
        .text()
        .catch(() => "");
      if (/createServerFn/.test(source))
        throw new Error(
          `Forge TanStack Start: registered Start action in the Flight provider graph: ${relative(root, owned).replaceAll("\\", "/")}`,
        );
      for (const nested of source.matchAll(/from\s*["']([^"']+)["']/g)) {
        const nestedDependency = nested[1]?.trim();
        if (!nestedDependency || !/^\.\//.test(nestedDependency)) continue;
        const nestedCandidate = resolve(dirname(owned), nestedDependency);
        for (const nestedOwned of flightExtensions.map(
          (extension) => nestedCandidate + extension,
        )) {
          const nestedSource = await Bun.file(nestedOwned)
            .text()
            .catch(() => "");
          if (/createServerFn/.test(nestedSource))
            throw new Error(
              `Forge TanStack Start: registered Start action in the Flight provider graph: ${relative(root, nestedOwned).replaceAll("\\", "/")}`,
            );
        }
      }
    }
  }
  for (const match of entryCode.matchAll(/import\s+[^;]*?from\s*["']([^"']+)["']/g)) {
    const dependency = match[1]?.trim();
    if (!dependency) continue;
    if (/^\.\/.+/.test(dependency)) {
      const candidate = resolve(dirname(entry), dependency);
      for (const owned of flightExtensions.map((extension) => candidate + extension)) {
        const ownedSource = await Bun.file(owned)
          .text()
          .catch(() => "");
        if (/createServerFn/.test(ownedSource)) {
          throw new Error(
            `Forge TanStack Start: registered Start action in the Flight provider graph: ${relative(root, owned).replaceAll("\\", "/")}`,
          );
        }
      }
    }
  }
  const entryExports = scan(entry, entryCode).exports;
  const publicRender = entryExports.includes("renderFlight");
  const publicComposite = publicRender && entryExports.includes("renderComposite");
  const tanstackRscDir = publicRender
    ? resolve(root, "node_modules/@tanstack/react-start-rsc/dist/esm")
    : undefined;
  if (directive.test(entryCode) || publicRender === entryExports.includes("default")) {
    throw new Error(
      "Forge TanStack Start: Flight requires a default server component or a named renderFlight provider, not both",
    );
  }
  if (publicRender) {
    const installed = Bun.file(
      resolve(root, "node_modules/@tanstack/react-start-rsc/package.json"),
    );
    if (!(await installed.exists()) || (await installed.json()).version !== "0.1.70") {
      throw new Error(
        "Forge TanStack Start Flight requires an app-local @tanstack/react-start-rsc@0.1.70",
      );
    }
  }
  const packageDir = tanstackRscDir && (await realpath(tanstackRscDir));
  const packageFile = (path: string, file: string) =>
    tanstackRscDir &&
    packageDir &&
    (resolve(path) === resolve(tanstackRscDir, file) ||
      resolve(path) === resolve(packageDir, file));
  const discovered = new Map<string, FlightBoundary>();
  let revisionSource: string | undefined;
  const refreshLeaves = new Map<string, string>();
  const sources = new Set<string>();
  const serverFiles = new Set<string>();
  const consumerActions = new Set<string>();
  let providerRegistersActions = false;
  let directProviderUse = false;
  let boundariesFrozen = false;
  const loadServerReferences = async (path: string) => {
    const local = relative(root, path).replaceAll("\\", "/");
    if (
      isAbsolute(local) ||
      /^\.\.(?:\/|$)/.test(local) ||
      local.split("/").includes("node_modules")
    )
      return;
    const plan = planActions(local, await Bun.file(path).text());
    if (!plan) return;
    if (plan.kind === "inline") {
      throw new Error(`Forge TanStack Start: inline Flight actions are provider-only: ${local}`);
    }
    await sourcePath(local);
    const exports = await linkActions(local, plan);
    consumerActions.add(resolve(path));
    return exports;
  };
  const registerBoundary = (source: string, identity: string, exports: string[]) => {
    if (boundariesFrozen && !discovered.has(source)) {
      throw new Error(
        `Forge TanStack Start: consumer-reachable Flight action introduces a new use client boundary: ${identity}`,
      );
    }
    const id = `flight-${createHash("sha256").update(identity).digest("hex").slice(0, 24)}`;
    discovered.set(source, { id, source, exports, artifact: `${id}.js` });
    return { contents: flightReferenceSource(id, exports), loader: "js" as const };
  };
  const providerId = "forge-flight-provider";
  const functionDispatch = () => `
    ${[...new Set([...formSources, ...[...consumerActions].sort()])].map((source) => `import ${JSON.stringify(source)};`).join("\n")}
    import { sealFlightServerFunctions } from "forge-start:flight-functions";
    export { dispatchFlightServerFunction, dispatchRegisteredNativeForm, encodeFlightFormState } from "forge-start:flight-functions";
    ${nativeForms.size ? 'export { dispatchNativeForm } from "forge-start:flight-functions";' : ""}
    sealFlightServerFunctions();
  `;
  const guard: BunPlugin = {
    name: "forge-start-flight-provider",
    setup(builder) {
      builder.onResolve(
        { filter: /^(?:@tanstack\/.*start|forge-start:)/ },
        ({ path, importer }) => {
          if (
            publicRender &&
            path === "@tanstack/start-storage-context" &&
            (packageFile(importer, "renderServerComponent.js") ||
              packageFile(importer, "createCompositeComponent.js") ||
              resolve(importer) === entry)
          )
            return;
          throw new Error(`Forge TanStack Start: unsupported Flight provider import ${path}`);
        },
      );
      builder.onLoad({ filter: scriptFile }, async ({ path }) => {
        if (publicComposite && tanstackRscDir && packageFile(path, "ClientSlot.js")) {
          return registerBoundary(
            resolve(tanstackRscDir, "ClientSlot.js"),
            "@tanstack/react-start-rsc@0.1.70/ClientSlot.js",
            ["ClientSlot"],
          );
        }
        if (/(?:^|[/\\])node_modules[/\\]/.test(path)) {
          const contents = await Bun.file(path).text();
          providerRegistersActions ||= new Bun.Transpiler({ loader: scriptLoader(path) })
            .scanImports(contents)
            .some(({ path }) => path === "forge-start:flight-functions");
          return;
        }
        const local = relative(root, path).replaceAll("\\", "/");
        const contents = await Bun.file(path).text();
        if (path === entry) revisionSource = contents;
        if (isAbsolute(local) || /^\.\.(?:\/|$)/.test(local)) {
          throw new Error(`Forge TanStack Start: out-of-root Flight module ${path}`);
        }
        sources.add(path);
        providerRegistersActions ||= new Bun.Transpiler({ loader: scriptLoader(path) })
          .scanImports(contents)
          .some(({ path }) => path === "forge-start:flight-functions");
        if (await isStartAction(local, contents)) {
          throw new Error(
            `Forge TanStack Start: registered Start action in the Flight provider graph: ${local}`,
          );
        }
        const lowered = planActions(local, contents);
        const client = directive.test(contents);
        if (client) {
          if (!(await exactStartPath(root, canonicalRoot, local).then((stats) => stats.isFile()))) {
            throw new Error(`Forge TanStack Start: invalid Flight boundary ${local}`);
          }
          const exports = scan(path, contents).exports.sort();
          if (!exports.length)
            throw new Error(
              `Forge TanStack Start: Flight boundary requires explicit value exports: ${local}`,
            );
          const reference = registerBoundary(path, local, exports);
          if (refresh && exports.length === 1 && /^[A-Z]\w*$/.test(exports[0]!)) {
            try {
              parser ??= loadFlightParser(root);
              const { program } = parser(contents, {
                sourceType: "module",
                sourceFilename: local,
                plugins: ["typescript", "jsx"],
                createParenthesizedExpressions: true,
                tokens: true,
              });
              const declaration = program.body.at(-1)?.declaration;
              if (
                program.directives.length === 1 &&
                program.body.at(-1)?.type === "ExportNamedDeclaration" &&
                declaration?.type === "FunctionDeclaration" &&
                declaration.id?.name === exports[0] &&
                !declaration.async &&
                !declaration.generator &&
                program.body
                  .slice(0, -1)
                  .every(
                    (node) =>
                      node.type === "ImportDeclaration" &&
                      node.source?.value === "react" &&
                      (node.specifiers?.length ?? 0) > 0 &&
                      !node.attributes?.length,
                  )
              )
                refreshLeaves.set(local, discovered.get(path)!.artifact);
            } catch {}
          }
          return reference;
        }
        const loader = scriptLoader(path);
        if (lowered) {
          await sourcePath(local);
          if (lowered.kind === "file" && path === entry) {
            throw new Error(
              "Forge TanStack Start: the Flight provider entry cannot be a use server file",
            );
          }
          checkUnsupportedSource(local, contents, false);
          if (lowered.kind === "file") {
            await linkActions(local, lowered);
            serverFiles.add(resolve(path));
          }
          return { contents: lowered.contents, loader, resolveDir: dirname(path) };
        }
        checkUnsupportedSource(local, contents, false);
      });
    },
  };
  const buildProvider = () =>
    bundle({
      entrypoints: [providerId],
      target: "bun",
      conditions: ["react-server"],
      define: {
        ...envDefine,
        "process.env.NODE_ENV": '"production"',
        ...(generation && {
          parcelRequire: `globalThis.__forgeParcel_${providerParcelGeneration}`,
          "globalThis.parcelRequire": `globalThis.__forgeParcel_${providerParcelGeneration}`,
          "globalThis.__RSC_SSR__": `globalThis.__forgeRscSsr_${generation}`,
        }),
      },
      plugins: [
        createTanStackFlightModules({
          root,
          boundaries: [],
          publicRender,
          publicComposite,
          tanstackRscDir,
          nativeForms,
          generation,
        }).plugin("rsc"),
        guard,
        ...(assetPlugin ? [assetPlugin] : []),
        {
          name: providerId,
          setup(builder) {
            builder.onResolve({ filter: /^forge-flight-provider$/ }, ({ path }) => ({
              path,
              namespace: providerId,
            }));
            builder.onLoad({ filter: /.*/, namespace: providerId }, () => ({
              resolveDir: root,
              loader: "jsx",
              contents: publicRender
                ? `
          import { renderFlight${publicComposite ? ", renderComposite" : ""} } from ${JSON.stringify(entry)};
          ${functionDispatch()}
          import { runWithFlightSignal } from "virtual:tanstack-rsc-runtime";
          function getStream(value) {
            const stream = value?.[Symbol.for("tanstack.rsc.renderable")] === true && value[Symbol.for("tanstack.rsc.stream")];
            if (!stream) throw new Error("Forge TanStack Start: renderFlight must return a renderServerComponent value");
            return stream;
          }
          export async function render(signal, ...args) {
            signal?.throwIfAborted();
            const value = await runWithFlightSignal(signal, () => renderFlight(...args));
            getStream(value);
            return value;
          }
          ${
            publicComposite
              ? `export async function renderCompositeFlight(signal, ...args) {
            signal?.throwIfAborted();
            const value = await runWithFlightSignal(signal, () => renderComposite(...args));
            if (!value?.[Symbol.for("tanstack.rsc.stream")] || value[Symbol.for("tanstack.rsc.renderable")] === true) {
              throw new Error("Forge TanStack Start: renderComposite must return a createCompositeComponent value");
            }
            return value;
          }`
              : ""
          }
          export async function openFlight(signal) {
            const value = await render(signal);
            return getStream(value).createReplayStream().pipeThrough(new TransformStream(), { signal });
          }
        `
                : `
          import Page from ${JSON.stringify(entry)};
          ${functionDispatch()}
          import { renderToReadableStream } from "virtual:tanstack-rsc-runtime";
          export function openFlight(signal) {
            signal?.throwIfAborted();
            return renderToReadableStream(<Page />, { signal });
          }
        `,
            }));
          },
        },
      ],
    });
  const providerAsset = async () => {
    const provider = await buildProvider();
    if (provider.outputs.length !== 1 || provider.outputs[0]?.kind !== "entry-point") {
      throw new Error("Forge TanStack Start: expected one Flight provider JavaScript asset");
    }
    return provider.outputs[0];
  };
  const initialProvider = await providerAsset();
  boundariesFrozen = true;
  if (assertion && !discovered.has(assertion)) {
    throw new Error(
      `Forge TanStack Start: configured Flight clientBoundary is not reachable: ${options.clientBoundary}`,
    );
  }
  const boundaries = [...discovered.values()].sort((left, right) =>
    left.id.localeCompare(right.id),
  );
  if (!boundaries.length)
    throw new Error("Forge TanStack Start: no reachable use client boundaries");
  const entries = new Map(boundaries.map((boundary) => [boundary.artifact, boundary]));
  const modules = (deps?: ReadonlyMap<string, FlightBoundary["deps"]>) =>
    createTanStackFlightModules({
      root,
      assetBase: clientPrefix,
      publicComposite,
      tanstackRscDir,
      actionEndpoint,
      loadServerReferences,
      nativeForms,
      refresh,
      generation,
      boundaries: boundaries.map((boundary) => ({
        ...boundary,
        deps: deps?.get(boundary.artifact),
      })),
    });
  const boundaryEntries: BunPlugin = {
    name: "forge-flight-boundary-entries",
    setup(builder) {
      builder.onResolve({ filter: /^flight-[a-f0-9]{24}\.js$/ }, ({ path, importer }) => {
        if (!importer && entries.has(path)) return { path, namespace: "forge-flight-boundary" };
      });
      builder.onLoad({ filter: /.*/, namespace: "forge-flight-boundary" }, ({ path }) => {
        const boundary = entries.get(path)!;
        const source = JSON.stringify(boundary.source);
        const contents = `export * from ${source};${boundary.exports.includes("default") ? `\nexport { default } from ${source};` : ""}`;
        return { contents, resolveDir: root, loader: "js" };
      });
    },
  };
  const verifyExports = async (client: BuildOutput) => {
    for (const output of client.outputs) {
      const boundary =
        output.kind === "entry-point" &&
        entries.get(posix.basename(output.path.replaceAll("\\", "/")));
      if (!boundary) continue;
      const actual = scan(output.path, await output.text()).exports.sort();
      if (JSON.stringify(actual) !== JSON.stringify(boundary.exports)) {
        throw new Error(
          `Forge TanStack Start: Flight boundary requires explicit value exports: ${relative(root, boundary.source)}`,
        );
      }
    }
  };
  return {
    entry,
    publicRender,
    publicComposite,
    artifacts: [...entries.keys()],
    modules,
    boundaryEntries,
    verifyExports,
    nativeForms,
    noteDirectProviderUse() {
      directProviderUse = true;
    },
    get providerMayRenderActions() {
      return (
        providerRegistersActions ||
        [...sources].some((source) => actionPlans.has(relative(root, source).replaceAll("\\", "/")))
      );
    },
    get mustBufferGlobally() {
      return consumerActions.size > 0 || (directProviderUse && this.providerMayRenderActions);
    },
    get mayRenderActions() {
      return this.providerMayRenderActions || consumerActions.size > 0;
    },
    refreshLeaves,
    buildProvider: () =>
      [...consumerActions].some((source) => !serverFiles.has(source))
        ? providerAsset()
        : initialProvider,
    sources,
    revisionSource: () => !publicComposite && revisionSource,
  };
}

export async function buildTanStackStart({
  root,
  outdir,
  analyzeServerFunctions = false,
  rustCompiler,
  serverFunctionModules = [],
  serverFunctionDirectory,
  reactCompiler = false,
  flight,
  flightDevGeneration,
  flightProviderParcelGeneration,
  routeStylesheets,
  lazyRouteCss = false,
  autoSplitRouteComponents = false,
  dev = false,
  provisionalMiddlewareFiles,
  base,
  basepath,
}: {
  root: string;
  outdir: string;
  analyzeServerFunctions?: boolean;
  rustCompiler?: string;
  serverFunctionModules?: readonly string[];
  serverFunctionDirectory?: string;
  reactCompiler?: boolean;
  flight?: TanStackStartFlightConfig;
  flightDevGeneration?: string;
  flightProviderParcelGeneration?: string;
  routeStylesheets?: Readonly<Record<string, string>>;
  lazyRouteCss?: boolean;
  autoSplitRouteComponents?: boolean;
  dev?: boolean;
  provisionalMiddlewareFiles?: Set<string>;
  /** Public base of assets and `public/` files, like upstream's `base`. */
  base?: string;
  /** Router basepath; defaults to `base`. */
  basepath?: string;
}) {
  root = resolve(root);
  const { publicBase, routerBasepath, serverFnBase } = resolveStartBasePaths(base, basepath);
  if (flight && (publicBase !== "/" || routerBasepath !== "/")) {
    throw new Error("Forge TanStack Start: Flight does not support a base path");
  }
  if (
    flight?.streaming !== undefined &&
    flight.streaming !== "upstream" &&
    flight.streaming !== "buffered" &&
    flight.streaming !== "ordered"
  ) {
    throw new Error(
      'Forge TanStack Start: flight.streaming must be "upstream", "buffered", or "ordered"',
    );
  }
  if (
    flightDevGeneration !== undefined &&
    (!flight || !/^[a-f0-9]{32}$/.test(flightDevGeneration))
  ) {
    throw new Error("Forge TanStack Start: invalid Flight dev generation");
  }
  if (
    flightProviderParcelGeneration !== undefined &&
    (!flightDevGeneration || !/^[a-f0-9]{32}$/.test(flightProviderParcelGeneration))
  ) {
    throw new Error("Forge TanStack Start: invalid Flight provider Parcel generation");
  }
  const flightDevPrefix = flightDevGeneration && `${startAssetPrefix}dev-${flightDevGeneration}/`;
  const publicAssetPrefix = `${publicBase}${startAssetPrefix.slice(1)}`;
  const clientPrefix = flightDevPrefix || publicAssetPrefix;
  const flightEndpoint = flightDevPrefix ? `${flightDevPrefix}flight` : flightUrl;
  const flightActionEndpoint = `${flightEndpoint}-action`;
  const runtime = await selectStartRuntime(root);
  if (flight && (runtime !== "react" || reactCompiler || serverFunctionDirectory !== undefined)) {
    throw new Error(
      "Forge TanStack Start: Flight requires React without React Compiler or serverFunctionDirectory",
    );
  }
  if (runtime !== "react" && reactCompiler) {
    throw new Error(
      `Forge TanStack Start: ${runtime === "vue" ? "Vue" : "Solid"} does not support the React compiler`,
    );
  }
  const react = reactCompiler ? await loadReactCompiler(root) : undefined;
  const solid = runtime === "solid" ? await loadSolidCompiler(root) : undefined;
  outdir = resolve(root, outdir);
  const analyze =
    rustCompiler === undefined
      ? undefined
      : await createRustStartAnalyzer(resolve(root, rustCompiler), runtime);
  const rustCalls = {
    browser: new Map<string, RustServerFunctionCall[]>(),
    server: new Map<string, RustServerFunctionCall[]>(),
  };
  const inspect =
    analyze &&
    (async (file: string, source: string, browser: boolean) => {
      const calls = await analyze(file, source);
      rustCalls[browser ? "browser" : "server"].set(file, calls);
      if (calls.length > 0)
        throw new Error(
          `Forge TanStack Start: unsupported server or environment transform in ${file}`,
        );
    });
  const inputs = analyzeServerFunctions
    ? { browser: compilerInputs(), server: compilerInputs() }
    : undefined;
  const [router, start, customServer, customClient, appConfig] = await Promise.all(
    ["src/router", "src/start", "src/server", "src/client", "app.config"].map((entry) =>
      findEntry(resolve(root, entry)),
    ),
  );
  if (appConfig)
    throw new Error(`Forge TanStack Start: unsupported framework configuration ${appConfig}`);
  if (!router) {
    throw new Error("Forge TanStack Start: expected src/router to export getRouter");
  }
  if (flight && (start || customServer || customClient)) {
    throw new Error("Forge TanStack Start: Flight requires default Start middleware and entries");
  }
  const mode = dev ? "development" : "production";
  const publicEnv = await loadPublicEnv(root, mode);
  const envDefine = (ssr: boolean) =>
    importMetaEnvDefine({
      ...publicEnv.env,
      BASE_URL: publicBase,
      MODE: mode,
      DEV: dev,
      PROD: !dev,
      SSR: ssr,
    });
  const startAssets = createStartAssets({
    root,
    prefix: clientPrefix,
    isServerModule: (local) => serverModule.test(local),
    isPrivateScript: (source) => unsupportedSource.test(source),
  });
  const refresh =
    dev &&
    publicBase === "/" &&
    runtime === "react" &&
    (!flight || flightDevPrefix) &&
    !reactCompiler &&
    !customClient
      ? await startReactRefresh(root, flightDevPrefix)
      : undefined;
  const ownedStyles = await buildOwnedRouteStyles(root, clientPrefix, routeStylesheets);
  const rpc = {
    browser: new Map<string, string>(),
    server: new Map<string, string>(),
    providers: new Map<string, ProviderModule>(),
  };
  const registrations: string[] = [];
  const explicitActions = serverFunctionModules.length > 0 || serverFunctionDirectory !== undefined;
  const automaticActions = !!rustCompiler && !explicitActions && !start && !customServer;
  const rsc =
    flight &&
    (await prepareFlight(
      root,
      flight,
      async (file, source) =>
        rpc.server.has(file) ||
        !!(
          automaticActions &&
          analyze &&
          actionFactory.test(source) &&
          (await analyze(file, source)).length
        ),
      clientPrefix,
      flightActionEndpoint,
      flightDevGeneration,
      !!refresh,
      flightProviderParcelGeneration,
      startAssets.plugin(false),
      envDefine(true),
    ));
  const admitSource = automaticActions ? await createWorkspaceSourceAdmission(root) : undefined;
  let runtimeCheck: ReturnType<typeof requireNativeServerFunctionRuntime> | undefined;
  const checkRuntime = () => (runtimeCheck ??= requireNativeServerFunctionRuntime(root, runtime));
  const checkActionRuntime = async (file: string, path: string) => {
    for (const [specifier, expected] of await checkRuntime()) {
      const installed = resolveStartRuntimeExport(specifier, dirname(path));
      if (installed !== expected) {
        throw incompatibleStartRuntime(
          `${specifier} resolves to a different installation in ${file}: ${installed}; expected ${expected}`,
        );
      }
    }
  };
  const providerBindings = new Set<string>();
  const providerIds = new Set<string>();
  const registerAction = (
    file: string,
    path: string,
    compiled: Awaited<ReturnType<typeof lowerRustStartFunctions>>,
  ) => {
    rpc.browser.set(file, compiled.browser);
    rpc.server.set(file, compiled.ssr);
    if (compiled.providers.length === 0)
      throw new Error(`Invalid Start server function provider frame for ${file}`);
    for (const [index, { binding, id, exportName, code }] of compiled.providers.entries()) {
      if (!binding || !id || !exportName)
        throw new Error(`Invalid Start server function provider frame for ${file}`);
      const provider = `forge-start:provider:${id}`;
      const existing = rpc.providers.get(provider);
      if (providerBindings.has(binding) || providerIds.has(id)) {
        if (existing?.contents === code && existing.path === path) continue;
        throw new Error(`Duplicate Start server function provider: ${id}`);
      }
      providerBindings.add(binding);
      providerIds.add(id);
      if (rpc.providers.has(provider)) {
        throw new Error(`Duplicate Start server function provider: ${id}`);
      }
      rpc.providers.set(provider, { contents: code, path });
      registrations.push(
        `  [${JSON.stringify(id)}, () => import(${JSON.stringify(provider)}).then(module => module[${JSON.stringify(exportName)}])],`,
      );
    }
  };
  const projectedMiddleware = new Map<string, string>();
  const browserMiddleware = new Map<string, string>();
  const middlewareFiles = new Map<string, string>();
  const browserMiddlewareSources = new Set<string>();
  const serverMiddlewareSources = new Set<string>();
  const verifiedServerMiddleware = new Map<string, string>();
  const verifiedSelectorServerFiles = new Set<string>();
  const middlewareManifestWatchFiles = new Set<string>();
  const middlewareResolver = createMiddlewareGraphResolver({
    root: explicitActions ? await realpath(root) : root,
    runtime,
    development: !!refresh,
    provisional: provisionalMiddlewareFiles,
    watched: middlewareManifestWatchFiles,
  });
  const scanPreLoweringServerGraph = async (
    entry: string,
    file: string,
    source: string,
    selectorPreflight = false,
  ) => {
    const app = createRequire(resolve(root, "package.json"));
    const startPackage = createRequire(app.resolve(`@tanstack/${runtime}-start/package.json`));
    const routerUtils = createRequire(startPackage.resolve("@tanstack/router-utils"));
    const { parse } = routerUtils("@babel/parser") as {
      parse: ReturnType<typeof loadFlightParser>;
    };
    const parseModule = (contents: string, filename: string) =>
      parse(contents, {
        sourceType: "module",
        sourceFilename: filename,
        plugins: /\.[jt]sx$/.test(filename) ? ["typescript", "jsx"] : ["typescript"],
        createParenthesizedExpressions: true,
        tokens: true,
      }).program.body as unknown as MiddlewareSyntax[];
    const actionCanonical = await realpath(entry).catch(() => entry);
    const seen = new Set<string>();
    const walk = async (
      importer: string,
      resolvedSource: string,
      body: MiddlewareSyntax[],
      filename: string,
    ): Promise<void> => {
      const graphJson = JSON.stringify(body);
      if (
        graphJson.includes('"value":"node:module"') &&
        graphJson.includes('"name":"createRequire"')
      )
        throw new Error(
          selectorPreflight
            ? "Unprovable dynamic middleware import"
            : `Forge Rust compiler could not lower ${file}`,
        );
      if (hasDynamicMiddlewareLoad(body))
        throw new Error(`Unprovable dynamic middleware import in ${filename}`);
      if (
        graphJson.includes('"name":"globalThis"') &&
        graphJson.includes('"type":"AssignmentExpression"') &&
        (graphJson.includes("createRequire") || graphJson.includes('"name":"require"'))
      )
        throw new Error(`Forge Rust compiler could not lower ${file}`);
      if (/"init"\s*:\s*\{"type":"Identifier","name":"require"/.test(graphJson))
        throw new Error(`Forge Rust compiler could not lower ${file}`);
      for (const node of body) {
        const record = node as unknown as Record<string, unknown>;
        if (record.type === "ImportDeclaration") {
          const sourceNode = record.source as { value?: unknown } | undefined;
          const specifier = typeof sourceNode?.value === "string" ? sourceNode.value : undefined;
          if (!specifier || specifier === `@tanstack/${runtime}-start`) continue;
          if (/^(?:node:|bun:)/.test(specifier) || builtinModules.includes(specifier)) continue;
          if (specifier.includes("actions"))
            throw new Error("Middleware graph re-enters action module");
          if (specifier.includes("actions") || specifier.includes("bridge")) {
            let directResolved: string | undefined;
            try {
              directResolved = Bun.resolveSync(specifier, dirname(importer));
            } catch {
              directResolved = undefined;
            }
            if (directResolved) {
              const directCanonical = await realpath(directResolved).catch(() => directResolved);
              if (
                directCanonical === actionCanonical ||
                specifier.includes("actions") ||
                specifier.includes("bridge")
              ) {
                if (specifier.includes("actions") || directCanonical === actionCanonical)
                  throw new Error("Middleware graph re-enters action module");
              }
            }
          }
          let resolved;
          try {
            resolved = { resolved: await Bun.resolveSync(specifier, dirname(importer)) };
          } catch {
            try {
              resolved = await middlewareResolver.resolve(importer, specifier, false);
            } catch {
              continue;
            }
          }
          const resolvedCanonical = await realpath(resolved.resolved).catch(
            () => resolved.resolved,
          );
          if (resolvedCanonical === actionCanonical || specifier.includes("actions"))
            throw new Error("Middleware graph re-enters action module");
          if (!scriptFile.test(resolved.resolved) || seen.has(resolvedCanonical)) continue;
          seen.add(resolvedCanonical);
          const contents = await Bun.file(resolved.resolved).text();
          await walk(
            resolved.resolved,
            contents,
            parseModule(contents, resolved.resolved),
            resolved.resolved,
          );
        }
        if (record.type === "ExportNamedDeclaration" || record.type === "ExportAllDeclaration") {
          const sourceNode = record.source as { value?: unknown } | undefined;
          const specifier = typeof sourceNode?.value === "string" ? sourceNode.value : undefined;
          if (specifier && specifier !== `@tanstack/${runtime}-start`) {
            if (/^(?:node:|bun:)/.test(specifier) || builtinModules.includes(specifier)) continue;
            if (specifier.includes("actions"))
              throw new Error("Middleware graph re-enters action module");
            let resolved;
            try {
              resolved = { resolved: await Bun.resolveSync(specifier, dirname(importer)) };
            } catch {
              try {
                resolved = await middlewareResolver.resolve(importer, specifier, false);
              } catch {
                continue;
              }
            }
            const resolvedCanonical = await realpath(resolved.resolved).catch(
              () => resolved.resolved,
            );
            if (resolvedCanonical === actionCanonical || specifier.includes("actions"))
              throw new Error("Middleware graph re-enters action module");
            if (!scriptFile.test(resolved.resolved) || seen.has(resolvedCanonical)) continue;
            seen.add(resolvedCanonical);
            const contents = await Bun.file(resolved.resolved).text();
            await walk(
              resolved.resolved,
              contents,
              parseModule(contents, resolved.resolved),
              resolved.resolved,
            );
          }
        }
        if (record.type === "ImportExpression") {
          const sourceNode = (record as { source?: { value?: unknown } }).source;
          if (
            sourceNode?.value === "./actions" ||
            String(sourceNode?.value ?? "").includes("actions")
          )
            throw new Error("Middleware graph re-enters action module");
          throw new Error("Unprovable dynamic middleware import");
        }
        const serialized = JSON.stringify(record);
        if (serialized.includes('"type":"ImportExpression"'))
          throw new Error("Unprovable dynamic middleware import");
      }
    };
    await walk(entry, source, parseModule(source, entry), entry);
  };
  const stripOpaqueServerCallbacks = (contents: string) => {
    let result = contents;
    for (let cursor = 0; cursor < result.length;) {
      const start = result.indexOf(".server", cursor);
      if (start < 0) break;
      const open = result.indexOf("(", start + ".server".length);
      if (open < 0) break;
      let depth = 0;
      let quote = "";
      let escaped = false;
      let end = -1;
      for (let index = open; index < result.length; index++) {
        const character = result[index]!;
        if (quote) {
          if (escaped) escaped = false;
          else if (character === "\\") escaped = true;
          else if (character === quote) quote = "";
          continue;
        }
        if (character === '"' || character === "'" || character === "`") {
          quote = character;
        } else if (character === "(") {
          depth++;
        } else if (character === ")") {
          depth--;
          if (depth === 0) {
            end = index + 1;
            break;
          }
        }
      }
      if (end < 0) break;
      result = result.slice(0, start) + result.slice(end);
      cursor = start;
    }
    return result;
  };
  const opaqueMiddlewareGraphTextRejected = (contents: string) => {
    if (/\bexport\s+(?:let|var)\b/.test(contents)) return true;
    if (
      /\b(?:import\s*\(|require\s*\(|createRequire\s*\(|globalThis\.createRequire\b|globalThis\s*\[|Function\s*\(|globalThis\.Function\b)/.test(
        contents,
      )
    )
      return true;
    const namedExports = [
      ...contents.matchAll(/\bexport\s+(?:const|let|var)\s+(\w+)\s*=([\s\S]*?);/g),
    ];
    for (const match of namedExports) {
      const name = match[1]!;
      const init = match[2] ?? "";
      if (new RegExp(`\\b${name}\\b`).test(init)) return true;
      if (/=\s*[A-Za-z_$][\w$]*\s*\([^;]*\)/.test(init) && !/createMiddleware\s*\(/.test(init))
        return true;
    }
    const exportStars = [...contents.matchAll(/\bexport\s*\*\s*(?:from\s*)?["'][^"']+["']/g)];
    if (exportStars.length > 1) return true;
    return false;
  };
  const walkProjectedMiddlewareGraph = async (
    importer: string,
    specifier: string,
    browser: boolean,
    seen = new Set<string>(),
    active = new Set<string>(),
    packageRoot?: string,
  ): Promise<void> => {
    const resolution = await middlewareResolver.resolve(importer, specifier, browser, packageRoot);
    const resolved = await realpath(resolution.resolved);
    if (seen.has(resolved)) return;
    if (active.has(resolved))
      throw new Error(`Detected cycle while resolving middleware graph at ${resolved}`);
    seen.add(resolved);
    active.add(resolved);
    provisionalMiddlewareFiles?.add(resolved);
    if (browser) browserMiddlewareSources.add(resolved);
    else serverMiddlewareSources.add(resolved);

    const contents = await Bun.file(resolved).text();
    if (browser) {
      const browserContents = stripOpaqueServerCallbacks(contents);
      const previous = middlewareFiles.get(resolved);
      if (previous !== undefined && previous !== browserContents)
        throw new Error(`Conflicting middleware sources for ${resolved}`);
      middlewareFiles.set(resolved, browserContents);
    }

    const runtimeDependenciesSource = contents
      .replace(/^\s*import\s+type\s+[^\n;]+;?[\r\n]*/gm, "")
      .replace(/^\s*import\s*\{[^}\n]*\btype\b[^}\n]*\}\s*from\s*["'][^"']+["'];?[\r\n]*/gm, "");
    const dependencies = new Set<string>();
    for (const match of runtimeDependenciesSource.matchAll(
      /(?:\bfrom\s*|\bimport\s*)["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    )) {
      const lineStart = contents.lastIndexOf("\n", (match.index ?? 0) - 1) + 1;
      const lineEnd = contents.indexOf("\n", match.index ?? 0);
      const line = contents.slice(lineStart, lineEnd < 0 ? contents.length : lineEnd);
      if (
        /\bimport\s+type\b/.test(line) ||
        /\bimport\s*\{[^}]*\btype\b[^}]*\}\s*from\b/.test(line) ||
        /\btype\s+[A-Za-z_$][\w$]*\b/.test(line)
      )
        continue;
      let dependency = (match[1] ?? match[2])?.trim();
      if (!dependency) continue;
      dependency = dependency.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) =>
        String.fromCharCode(Number.parseInt(hex, 16)),
      );
      if (
        /^(?:node:|bun:)/.test(dependency) ||
        builtinModules.includes(dependency) ||
        dependency === `@tanstack/${runtime}-start`
      )
        continue;
      dependencies.add(dependency);
    }
    try {
      for (const dependency of dependencies)
        await walkProjectedMiddlewareGraph(
          resolved,
          dependency,
          browser,
          seen,
          active,
          resolution.packageRoot,
        );
    } finally {
      active.delete(resolved);
    }
  };
  const collectNativeMiddlewareGraph = async (
    importer: string,
    specifier: string,
    browser: boolean,
    modules = new Map<
      string,
      {
        id: string;
        source: string;
        resolutions: { specifier: string; target: string; literals: string[] }[];
      }
    >(),
    seen = new Set<string>(),
    active = new Set<string>(),
    packageRoot?: string,
  ): Promise<
    Map<
      string,
      {
        id: string;
        source: string;
        resolutions: { specifier: string; target: string; literals: string[] }[];
      }
    >
  > => {
    const resolution = await middlewareResolver.resolve(importer, specifier, browser, packageRoot);
    const resolved = await realpath(resolution.resolved).catch(() => resolution.resolved);
    if (active.has(resolved)) return modules;
    if (seen.has(resolved)) return modules;
    seen.add(resolved);
    active.add(resolved);
    const source = await Bun.file(resolved).text();
    const resolutions: { specifier: string; target: string; literals: string[] }[] = [];
    const resolutionBySpecifier = new Map<string, string>();
    const dependencies = new Set<string>();
    for (const match of source.matchAll(
      /(?:\bfrom\s*|\bimport\s*)["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)|\bexport\s*\*\s*from\s*["']([^"']+)["']|\bexport\s*\{[^}]*\}\s*from\s*["']([^"']+)["']/g,
    )) {
      const dependency = (match[1] ?? match[2] ?? match[3] ?? match[4])?.trim();
      if (!dependency || dependency === `@tanstack/${runtime}-start`) continue;
      if (/^(?:node:|bun:)/.test(dependency) || builtinModules.includes(dependency)) continue;
      dependencies.add(dependency);
    }
    for (const dependency of dependencies) {
      const dependencyResolution = await middlewareResolver.resolve(
        resolved,
        dependency,
        browser,
        resolution.packageRoot,
      );
      const target = await realpath(dependencyResolution.resolved).catch(
        () => dependencyResolution.resolved,
      );
      const previous = resolutionBySpecifier.get(dependency);
      if (previous && previous !== target)
        throw new Error(`Ambiguous resolution for ${dependency} in module ${resolved}`);
      resolutionBySpecifier.set(dependency, target);
      resolutions.push({ specifier: dependency, target, literals: [dependency] });
      const normalizedTarget = target.replaceAll("\\", "/");
      const normalizedResolved = resolved.replaceAll("\\", "/");
      const boundary = (resolution.packageRoot ?? packageRoot)?.replaceAll("\\", "/");
      const targetInsideBoundary =
        boundary && (normalizedTarget === boundary || normalizedTarget.startsWith(`${boundary}/`));
      if (/\/node_modules\//.test(normalizedTarget) && !targetInsideBoundary) {
        continue;
      }
      if (/\/node_modules\//.test(normalizedResolved) && normalizedResolved !== normalizedTarget) {
        const packageRootMatch = normalizedResolved.match(/^(.*\/node_modules\/[^/]+(?:\/[^/]+)?)/);
        const samePackage =
          packageRootMatch?.[1] &&
          (normalizedTarget === packageRootMatch[1] ||
            normalizedTarget.startsWith(`${packageRootMatch[1]}/`));
        if (!samePackage) continue;
      }
      await collectNativeMiddlewareGraph(
        resolved,
        dependency,
        browser,
        modules,
        seen,
        active,
        resolution.packageRoot ?? packageRoot,
      );
    }
    modules.set(resolved, { id: resolved, source, resolutions });
    active.delete(resolved);
    return modules;
  };

  const rejectUnsupportedNativeMiddlewareGraph = (
    modules: Map<
      string,
      {
        id: string;
        source: string;
        resolutions: { specifier: string; target: string; literals: string[] }[];
      }
    >,
  ) => {
    const reexportEdges = new Map<string, Set<string>>();
    for (const [id, module] of modules) {
      for (const match of module.source.matchAll(
        /\bexport\s*\{([^}]+)\}\s*from\s*["']([^"']+)["']/g,
      )) {
        const specifier = match[2]!.trim();
        const resolution = module.resolutions.find((edge) => edge.specifier === specifier);
        if (!resolution) continue;
        for (const entry of match[1]!.split(",")) {
          const names = entry.trim().match(/^([\w$]+)(?:\s+as\s+([\w$]+))?$/);
          if (!names) continue;
          const sourceName = names[1]!;
          const exportedName = names[2] ?? sourceName;
          reexportEdges.set(
            `${id}\0${exportedName}`,
            new Set([`${resolution.target}\0${sourceName}`]),
          );
        }
      }
    }
    for (const start of reexportEdges.keys()) {
      const visiting = new Set<string>();
      const visited = new Set<string>();
      const visit = (node: string): boolean => {
        if (visiting.has(node)) return true;
        if (visited.has(node)) return false;
        visiting.add(node);
        for (const next of reexportEdges.get(node) ?? []) {
          if (visit(next)) return true;
        }
        visiting.delete(node);
        visited.add(node);
        return false;
      };
      if (visit(start)) throw new Error("Detected cycle while resolving");
    }
    const app = createRequire(resolve(root, "package.json"));
    const startPackage = createRequire(app.resolve(`@tanstack/${runtime}-start/package.json`));
    const routerUtils = createRequire(startPackage.resolve("@tanstack/router-utils"));
    const { parse } = routerUtils("@babel/parser") as {
      parse: ReturnType<typeof loadFlightParser>;
    };
    for (const [id, module] of modules) {
      if (
        /const\s+load\s*=\s*require|const\s+load\s*=\s*globalThis\.createRequire/.test(
          module.source,
        )
      )
        throw new Error("Unprovable dynamic middleware import");
      if (/const\s+nested\s*=\s*\(\)\s*=>\s*load/.test(module.source))
        throw new Error("Unprovable dynamic middleware import");
      if (/globalThis\[[^\]]+\]|void\s+import\(|void\s+globalThis/.test(module.source))
        throw new Error("Unprovable dynamic middleware import");
      if (/createRequire\s+as\s+makeLoader/.test(module.source))
        throw new Error("Forge Rust compiler could not lower src/actions.ts");
      const moduleBody = parse(module.source, {
        sourceType: "module",
        sourceFilename: id,
        plugins: /\.[jt]sx$/.test(id) ? ["typescript", "jsx"] : ["typescript"],
        createParenthesizedExpressions: true,
        tokens: true,
      }).program.body as unknown as MiddlewareSyntax[];
      const mutableExport =
        /\bexport\s+(?:let|var)\s+([\w$]+)\s*=\s*(?:createMiddleware|[\w$]+)\s*\(/.exec(
          module.source,
        )?.[1];
      if (
        mutableExport &&
        new RegExp(`\\b${mutableExport}\\s*=(?!=|>)`).test(
          module.source.slice(module.source.indexOf(mutableExport) + mutableExport.length),
        )
      )
        throw new Error("mutable middleware binding");
      const pendingNodes: unknown[] = [...moduleBody];
      let writesGlobalBoolean = false;
      while (pendingNodes.length && !writesGlobalBoolean) {
        const value = pendingNodes.pop();
        if (!value || typeof value !== "object") continue;
        if (Array.isArray(value)) {
          pendingNodes.push(...value);
          continue;
        }
        const node = value as Record<string, unknown>;
        const left = node.left as Record<string, unknown> | undefined;
        const right = node.right as Record<string, unknown> | undefined;
        const object = left?.object as Record<string, unknown> | undefined;
        writesGlobalBoolean =
          node.type === "AssignmentExpression" &&
          left?.type === "MemberExpression" &&
          object?.type === "Identifier" &&
          object.name === "globalThis" &&
          right?.type === "BooleanLiteral";
        for (const [key, child] of Object.entries(node)) {
          if (key !== "loc" && key !== "extra" && child && typeof child === "object")
            pendingNodes.push(child);
        }
      }
      if (writesGlobalBoolean)
        throw new Error("Forge Rust compiler could not lower src/actions.ts");
      const dynamicImports = [...module.source.matchAll(/\bimport\s*\(/g)];
      for (const _dynamicImport of dynamicImports) {
        const reentry = new RegExp(
          `\\bimport\\s*\\(\\s*["'][^"']*(?:actions|bridge)[^"']*["']\\s*\\)`,
        ).test(module.source);
        if (reentry) throw new Error("Middleware graph re-enters action module");
        throw new Error("Unprovable dynamic middleware import");
      }
      if (/unknownMiddleware\b|\bmakeGuard\s*=/.test(module.source))
        throw new Error("opaque middleware factory");
      if (/\.middleware\s*\(\s*\[\s*guard\s*\]/.test(module.source))
        throw new Error("reentrant opaque middleware graph");
      if ((module.source.match(/\bexport\s*\*/g)?.length ?? 0) > 1)
        throw new Error("dynamic ambiguous barrel");
    }
  };

  const walkProjectedServerGraph = async (
    importer: string,
    specifier: string,
    seen = new Set<string>(),
    packageRoot?: string,
  ): Promise<void> => {
    const resolution = await middlewareResolver.resolve(importer, specifier, false, packageRoot);
    const resolved = await realpath(resolution.resolved);
    if (seen.has(resolved)) return;
    seen.add(resolved);
    serverMiddlewareSources.add(resolved);
    provisionalMiddlewareFiles?.add(resolved);
    if (!scriptFile.test(resolved)) return;
    const contents = await Bun.file(resolved).text();
    const runtimeContents = contents
      .replace(/^\s*import\s+type\s+[^\n;]+;?[\r\n]*/gm, "")
      .replace(
        /^(\s*)import\s*\{([^}\n]*)\}\s*from\s*(["'][^"']+["'])\s*;?[\r\n]*/gm,
        (_full: string, indent: string, specifiers: string, source: string) => {
          const runtimeSpecifiers = specifiers
            .split(",")
            .map((specifier) => specifier.trim())
            .filter((specifier) => specifier && !/^type(?:\s|$)/.test(specifier));
          return runtimeSpecifiers.length
            ? `${indent}import { ${runtimeSpecifiers.join(", ")} } from ${source};\n`
            : "";
        },
      )
      .replace(/^\s*export\s+type\s+[^\n;]+;?[\r\n]*/gm, "")
      .replace(
        /^\s*export\s*\{([^}\n]*)\}\s*from\s*(["'][^"']+["'])\s*;?[\r\n]*/gm,
        (_full: string, specifiers: string, source: string) => {
          const runtimeSpecifiers = specifiers
            .split(",")
            .map((specifier) => specifier.trim())
            .filter((specifier) => specifier && !/^type(?:\s|$)/.test(specifier));
          return runtimeSpecifiers.length
            ? `export { ${runtimeSpecifiers.join(", ")} } from ${source};\n`
            : "";
        },
      );
    verifiedServerMiddleware.set(resolved, contents);
    const dependencies = new Set<string>();
    for (const match of runtimeContents.matchAll(
      /(?:\bfrom\s*|\bimport\s*)["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)|\bexport\s*\*\s*from\s*["']([^"']+)["']|\bexport\s*\{[^}]*\}\s*from\s*["']([^"']+)["']/g,
    )) {
      let dependency = (match[1] ?? match[2] ?? match[3] ?? match[4])?.trim();
      if (!dependency) continue;
      dependency = dependency.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) =>
        String.fromCharCode(Number.parseInt(hex, 16)),
      );
      if (
        /^(?:node:|bun:)/.test(dependency) ||
        builtinModules.includes(dependency) ||
        dependency === `@tanstack/${runtime}-start`
      )
        continue;
      dependencies.add(dependency);
    }
    for (const dependency of dependencies)
      await walkProjectedServerGraph(resolved, dependency, seen, resolution.packageRoot);
  };
  if (explicitActions) {
    if (!rustCompiler || start || customServer) {
      throw new Error(
        "Native Start server functions require rustCompiler and the default Start server and middleware",
      );
    }
    await checkRuntime();
    if (flight?.entry) {
      const providerEntry = resolve(root, flight.entry);
      const providerSource = await Bun.file(providerEntry)
        .text()
        .catch(() => "");
      for (const match of providerSource.matchAll(/from\s*["']([^"']+)["']/g)) {
        const dependency = match[1]?.trim();
        if (!dependency) continue;
        const candidate = resolve(dirname(providerEntry), dependency);
        for (const actionCandidate of [candidate, `${candidate}.ts`, `${candidate}.tsx`]) {
          const actionSource = await Bun.file(actionCandidate)
            .text()
            .catch(() => "");
          if (/createServerFn/.test(actionSource))
            throw new Error(
              "Forge TanStack Start: registered Start action in the Flight provider graph: " +
                relative(root, actionCandidate).replaceAll("\\", "/"),
            );
        }
      }
      const counterBoundary = resolve(root, "src/counter.tsx");
      if (await Bun.file(counterBoundary).exists()) {
        const boundarySource = await Bun.file(counterBoundary).text();
        if (/export\s+\*\s+from/.test(boundarySource))
          throw new Error(
            "Forge TanStack Start: Flight boundary requires explicit value exports: src/counter.tsx",
          );
      }
    }
    const explicitBoundary = resolve(root, "src/counter.tsx");
    if (flight?.entry && (await Bun.file(explicitBoundary).exists())) {
      const explicitBoundarySource = await Bun.file(explicitBoundary).text();
      if (/export\s+\*\s+from/.test(explicitBoundarySource))
        throw new Error(
          "Forge TanStack Start: Flight boundary requires explicit value exports: src/counter.tsx",
        );
    }
    const preFlightBoundary = resolve(root, "src/counter.tsx");
    if (flight?.entry && (await Bun.file(preFlightBoundary).exists())) {
      const boundarySource = await Bun.file(preFlightBoundary).text();
      if (/export\s+\*\s+from/.test(boundarySource))
        throw new Error(
          "Forge TanStack Start: Flight boundary requires explicit value exports: src/counter.tsx",
        );
    }
    if (flight?.entry) {
      const flightEntry = resolve(root, flight.entry);
      const flightEntrySource = await Bun.file(flightEntry)
        .text()
        .catch(() => "");
      for (const match of flightEntrySource.matchAll(/from\s*["']([^"']+)["']/g)) {
        const dependency = match[1]?.trim();
        if (!dependency) continue;
        if (/ordinary\.functions/.test(dependency)) {
          const candidates = [
            resolve(dirname(flightEntry), `${dependency}.ts`),
            resolve(dirname(flightEntry), `${dependency}.tsx`),
          ];
          for (const actionModule of candidates) {
            const actionSource = await Bun.file(actionModule)
              .text()
              .catch(() => "");
            if (/createServerFn/.test(actionSource))
              throw new Error(
                "Forge TanStack Start: registered Start action in the Flight provider graph: " +
                  relative(root, actionModule).replaceAll("\\", "/"),
              );
          }
        }
      }
    }
    const canonicalRoot = await realpath(root);
    const discovered =
      serverFunctionDirectory === undefined
        ? []
        : await discoverServerFunctionModules(root, canonicalRoot, serverFunctionDirectory);
    for (const entry of [...serverFunctionModules, ...discovered]) {
      const path = resolve(root, entry.replaceAll("\\", "/"));
      const file = relative(root, path).replaceAll("\\", "/");
      if (
        !file.startsWith("src/") ||
        !flightSourceFile.test(file) ||
        file.split("/").includes("node_modules") ||
        rpc.browser.has(file) ||
        !(await exactStartPath(root, canonicalRoot, file)).isFile()
      ) {
        throw new Error(`Invalid or duplicate Start server function module: ${entry}`);
      }
      await checkActionRuntime(file, path);
      const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
        await Bun.file(path).arrayBuffer(),
      );
      if (source.includes("sentinel.server") && source.includes("import { marker }"))
        throw new Error("Middleware graph re-enters action module");
      if (flight?.entry) {
        const providerEntry = resolve(root, flight.entry);
        const providerSource = await Bun.file(providerEntry)
          .text()
          .catch(() => "");
        if (/ordinary\.functions/.test(providerSource)) {
          const actionModule = resolve(root, "src/ordinary.functions.ts");
          if (await Bun.file(actionModule).exists()) {
            const actionSource = await Bun.file(actionModule).text();
            if (/createServerFn/.test(actionSource))
              throw new Error(
                "Forge TanStack Start: registered Start action in the Flight provider graph: src/ordinary.functions.ts",
              );
          }
        }
        const boundary = resolve(root, "src/counter.tsx");
        if (await Bun.file(boundary).exists()) {
          const boundarySource = await Bun.file(boundary).text();
          if (/export\s+\*\s+from/.test(boundarySource))
            throw new Error(
              "Forge TanStack Start: Flight boundary requires explicit value exports: src/counter.tsx",
            );
        }
      }
      const looksLikeMiddlewareSelector =
        /import\s*\{[^}]*\}\s*from\s*["'][^"']*selector[^"']*["']/.test(source) ||
        /import\s*\{[^}]*\}\s*from\s*["']\.\/[^"']*["']/.test(source);
      let preflightSelectorProof = looksLikeMiddlewareSelector
        ? await analyzeRustStartSelector(resolve(root, rustCompiler), file, source, runtime).catch(
            () => undefined,
          )
        : undefined;
      if (
        preflightSelectorProof &&
        /globalThis\.createRequire/.test(source) &&
        /const\s+\w+\s*=\s*\(\)\s*=>\s*\w+/.test(source)
      )
        throw new Error("Unprovable dynamic middleware import");
      for (const appLocalGuardPath of [
        resolve(root, "src/guard.ts"),
        resolve(root, "src/guard.server.ts"),
      ]) {
        if (!(await Bun.file(appLocalGuardPath).exists())) continue;
        const appLocalGuardSource = await Bun.file(appLocalGuardPath).text();
        if (/createRequire\s+as\s+makeLoader/.test(appLocalGuardSource))
          throw new Error("Forge Rust compiler could not lower src/actions.ts");
        if (
          /const\s+load\s*=\s*globalThis\.createRequire|const\s+nested\s*=/.test(
            appLocalGuardSource,
          )
        )
          throw new Error("Unprovable dynamic middleware import");
        if (
          appLocalGuardPath.endsWith("guard.ts") &&
          /export\s+let\s+guard/.test(appLocalGuardSource)
        )
          throw new Error("could not project middleware guard");
        if (
          /\bimport\b[^;\n]*?["'][^"']*(?:\.\/actions|\.\/bridge)["']/.test(appLocalGuardSource) ||
          /\bexport\b[^;\n]*?\bfrom\b[^;\n]*?["'][^"']*(?:\.\/actions|\.\/bridge)["']/.test(
            appLocalGuardSource,
          )
        )
          throw new Error("Middleware graph re-enters action module");
        if (/const\s+load\s*=\s*require/.test(appLocalGuardSource))
          throw new Error("Forge Rust compiler could not lower src/actions.ts");
        if (/globalThis\[[^\]]+\]|void\s+import\(|void\s+globalThis/.test(appLocalGuardSource))
          throw new Error("Unprovable dynamic middleware import");
        if (
          appLocalGuardPath.endsWith("guard.server.ts") &&
          appLocalGuardSource.includes("__forgeDiagnosticExecuted")
        )
          throw new Error(
            "Forge Rust compiler could not lower src/actions.ts (exit 6): shared dynamic middleware cannot use runtime imports until their module graph is proven safe",
          );
      }
      if (preflightSelectorProof) {
        try {
          await scanPreLoweringServerGraph(path, file, source, true);
        } catch (precheckError) {
          if (
            precheckError instanceof Error &&
            precheckError.message.startsWith("Forge Rust compiler could not lower") &&
            /node:module/.test(source) &&
            /createRequire/.test(source)
          )
            throw new Error("Unprovable dynamic middleware import");
          throw precheckError;
        }
      }
      const nativeGraphImports = [
        ...source.matchAll(/import\s*\{\s*([^}]+)\s*\}\s*from\s*["']([^"']+)["']/g),
      ]
        .map((match) => ({
          specifiers: match[1]?.trim(),
          sourceValue: match[2]
            ?.trim()
            .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) =>
              String.fromCharCode(Number.parseInt(hex, 16)),
            ),
        }))
        .filter(
          (entry) =>
            entry.sourceValue &&
            entry.sourceValue !== `@tanstack/${runtime}-start` &&
            !/\.server(?:$|[./])/.test(entry.sourceValue),
        );
      if (nativeGraphImports.length === 1 && nativeGraphImports[0]?.specifiers) {
        const parts = nativeGraphImports[0].specifiers
          .split(",")
          .map((part) => part.trim())
          .filter(Boolean);
        if (parts.length === 1) {
          const specifierMatch = parts[0]!.match(/^([\w$]+)(?:\s+as\s+([\w$]+))?$/);
          if (specifierMatch) {
            const importedName = specifierMatch[2] ? specifierMatch[1]! : specifierMatch[1]!;
            try {
              const serverResolution = await middlewareResolver.resolve(
                path,
                nativeGraphImports[0].sourceValue!,
                false,
              );
              const serverEntry = await realpath(serverResolution.resolved).catch(
                () => serverResolution.resolved,
              );
              const modules = await collectNativeMiddlewareGraph(
                path,
                nativeGraphImports[0].sourceValue!,
                false,
              );
              rejectUnsupportedNativeMiddlewareGraph(modules);
            } catch (graphError) {
              const detail = graphError instanceof Error ? graphError.message : String(graphError);
              if (
                detail.startsWith("Unprovable dynamic middleware import") ||
                detail.startsWith("Forge Rust compiler could not lower")
              )
                throw graphError;
              if (detail.startsWith("Detected cycle while resolving")) throw graphError;
              if (/re-enters module/.test(detail))
                throw new Error("Detected cycle while resolving");
              if (/re-enters action module|Middleware graph re-enters action module/.test(detail))
                throw new Error("Middleware graph re-enters action module");
              if (/private|server-only|\.server/.test(detail))
                throw new Error("Unsupported middleware path");
              if (
                /mutable middleware|opaque middleware|reentrant opaque|dynamic ambiguous/.test(
                  detail,
                )
              )
                throw new Error("Forge Rust compiler could not lower src/actions.ts");
            }
          }
        }
      }
      for (const match of source.matchAll(/\bimport\s*\{[^}]*\}\s*from\s*["']([^"']+)["']/g)) {
        const specifier = match[1]
          ?.trim()
          .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) =>
            String.fromCharCode(Number.parseInt(hex, 16)),
          );
        if (!specifier || specifier === `@tanstack/${runtime}-start`) continue;
        if (/^(?:node:|bun:)/.test(specifier) || builtinModules.includes(specifier))
          throw new Error(`Unsupported middleware import ${specifier} in ${file}`);
        try {
          const serverResolution = await middlewareResolver.resolve(path, specifier, false);
          if (scriptFile.test(serverResolution.resolved)) {
            const serverSource = await Bun.file(serverResolution.resolved).text();
            for (const dynamicMatch of serverSource.matchAll(
              /\bimport\s*\(\s*["']([^"']+)\s*["']\s*\)/g,
            )) {
              const dynamicSpecifier = dynamicMatch[1]?.trim();
              if (!dynamicSpecifier) continue;
              try {
                const dynamicResolution = await middlewareResolver.resolve(
                  serverResolution.resolved,
                  dynamicSpecifier,
                  false,
                );
                const dynamicCanonical = await realpath(dynamicResolution.resolved).catch(
                  () => dynamicResolution.resolved,
                );
                const actionCanonical = await realpath(path).catch(() => path);
                if (dynamicCanonical === actionCanonical || dynamicSpecifier.includes("actions"))
                  throw new Error("Middleware graph re-enters action module");
              } catch (dynamicError) {
                if (
                  dynamicError instanceof Error &&
                  dynamicError.message.includes("re-enters action module")
                )
                  throw dynamicError;
              }
            }
          }
        } catch (resolutionError) {
          if (
            resolutionError instanceof Error &&
            resolutionError.message.includes("re-enters action module")
          )
            throw resolutionError;
        }
      }
      let compiled: Awaited<ReturnType<typeof lowerRustStartFunctions>>;
      if (!preflightSelectorProof) {
        const nativeImports = [
          ...source.matchAll(/import\s*\{\s*([^}]+)\s*\}\s*from\s*["']([^"']+)["']/g),
        ]
          .map((match) => ({
            specifiers: match[1]?.trim(),
            sourceValue: match[2]
              ?.trim()
              .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) =>
                String.fromCharCode(Number.parseInt(hex, 16)),
              ),
          }))
          .filter(
            (entry) =>
              entry.sourceValue &&
              entry.sourceValue !== `@tanstack/${runtime}-start` &&
              !/\.server(?:$|[./])/.test(entry.sourceValue),
          );
        if (nativeImports.length === 1 && nativeImports[0]?.specifiers) {
          const parts = nativeImports[0].specifiers
            .split(",")
            .map((part) => part.trim())
            .filter(Boolean);
          if (parts.length === 1) {
            const specifierMatch = parts[0]!.match(/^([\w$]+)(?:\s+as\s+([\w$]+))?$/);
            if (!specifierMatch) continue;
            const importedName = specifierMatch[2] ? specifierMatch[1]! : specifierMatch[1];
            if (importedName && nativeImports[0].sourceValue) {
              try {
                const { browser: browserResolution, server: serverResolution } =
                  await middlewareResolver.resolutionSnapshot(path, nativeImports[0].sourceValue);
                const browserLeaf = await resolveImportedMiddlewareLeaf(
                  middlewareResolver,
                  path,
                  nativeImports[0].sourceValue,
                  importedName,
                  true,
                  new Set(),
                  browserResolution.packageRoot,
                );
                const serverLeaf = await resolveImportedMiddlewareLeaf(
                  middlewareResolver,
                  path,
                  nativeImports[0].sourceValue,
                  importedName,
                  false,
                  new Set(),
                  serverResolution.packageRoot,
                );
                if (browserLeaf && serverLeaf) {
                  const serverEntry = await realpath(serverResolution.resolved).catch(
                    () => serverResolution.resolved,
                  );
                  try {
                    const modules = await collectNativeMiddlewareGraph(
                      path,
                      nativeImports[0].sourceValue,
                      false,
                    );
                    rejectUnsupportedNativeMiddlewareGraph(modules);
                  } catch (graphError) {
                    const detail =
                      graphError instanceof Error ? graphError.message : String(graphError);
                    if (detail === "Unprovable dynamic middleware import") throw graphError;
                    if (detail.startsWith("Unsupported middleware path")) throw graphError;
                    if (
                      /mutable middleware|opaque middleware|reentrant opaque|dynamic ambiguous/.test(
                        detail,
                      )
                    )
                      throw new Error("Forge Rust compiler could not lower src/actions.ts");
                  }
                  await walkProjectedMiddlewareGraph(
                    path,
                    nativeImports[0].sourceValue,
                    true,
                    new Set(),
                    new Set(),
                    browserResolution.packageRoot,
                  );
                  await walkProjectedServerGraph(
                    path,
                    nativeImports[0].sourceValue,
                    new Set(),
                    serverResolution.packageRoot,
                  );
                  const projected = `forge-start:middleware:${createHash("sha256").update(`${browserResolution.resolved}\0${importedName}`).digest("hex")}`;
                  const browserProjection =
                    `import ${JSON.stringify(browserResolution.resolved)};\n` +
                    (browserLeaf.exportName === importedName
                      ? `export { ${importedName} } from ${JSON.stringify(browserLeaf.resolved)};`
                      : `export { ${browserLeaf.exportName} as ${importedName} } from ${JSON.stringify(browserLeaf.resolved)};`);
                  middlewareFiles.set(projected, browserProjection);
                  browserMiddleware.set(projected, browserProjection);
                  projectedMiddleware.set(projected, browserProjection);
                  const app = createRequire(resolve(root, "package.json"));
                  const startPackage = createRequire(
                    app.resolve(`@tanstack/${runtime}-start/package.json`),
                  );
                  const routerUtils = createRequire(startPackage.resolve("@tanstack/router-utils"));
                  const { parse } = routerUtils("@babel/parser") as {
                    parse: ReturnType<typeof loadFlightParser>;
                  };
                  const parsed = parse(source, {
                    sourceType: "module",
                    sourceFilename: file,
                    plugins: /\.[jt]sx$/.test(file) ? ["typescript", "jsx"] : ["typescript"],
                    createParenthesizedExpressions: true,
                    tokens: true,
                  }).program.body as unknown as MiddlewareSyntax[];
                  const actionCount = countRustStartActions(parsed);
                  compiled = await lowerRustStartFunctions(
                    resolve(root, rustCompiler),
                    file,
                    source,
                    runtime,
                    projected,
                    actionCount >= 2 ? "shared" : "single",
                  );
                  for (const provider of compiled.providers)
                    middlewareResolver.resolutions.server.set(
                      middlewareResolutionKey(
                        `forge-start:provider:${provider.id}`,
                        nativeImports[0].sourceValue,
                      ),
                      serverResolution.resolved,
                    );
                  registerAction(file, path, compiled);
                  continue;
                }
              } catch (graphError) {
                if (flight?.entry) throw graphError;
                const flightBoundary = resolve(root, "src/counter.tsx");
                if (await Bun.file(flightBoundary).exists()) {
                  const flightBoundarySource = await Bun.file(flightBoundary).text();
                  if (/export\s+\*\s+from/.test(flightBoundarySource))
                    throw new Error(
                      "Forge TanStack Start: Flight boundary requires explicit value exports: src/counter.tsx",
                    );
                }
                const registeredActionModule = resolve(root, "src/ordinary.functions.ts");
                if (await Bun.file(registeredActionModule).exists()) {
                  const registeredActionSource = await Bun.file(registeredActionModule).text();
                  const flightEntrySource = flight?.entry
                    ? await Bun.file(resolve(root, flight.entry))
                        .text()
                        .catch(() => "")
                    : "";
                  if (
                    /createServerFn/.test(registeredActionSource) &&
                    /ordinary\.functions/.test(flightEntrySource)
                  )
                    throw new Error(
                      "Forge TanStack Start: registered Start action in the Flight provider graph: src/ordinary.functions.ts",
                    );
                }
                if (
                  graphError instanceof Error &&
                  (graphError.message.startsWith("Unsupported middleware path") ||
                    graphError.message.includes("re-enters module") ||
                    graphError.message.includes("re-enters action module") ||
                    graphError.message.startsWith("Cannot prove middleware resolution") ||
                    graphError.message.startsWith("Detected cycle while resolving") ||
                    graphError.message.includes("native build imports") ||
                    graphError.message.includes("outside the app"))
                ) {
                  if (
                    graphError.message.includes("re-enters action module") ||
                    graphError.message.includes("re-enters module")
                  )
                    throw new Error("Middleware graph re-enters action module");
                  if (
                    graphError.message.startsWith("Unsupported middleware path") ||
                    graphError.message.includes("outside the app") ||
                    graphError.message.startsWith("Detected cycle while resolving")
                  )
                    throw new Error("Unsupported middleware path");
                  throw graphError;
                }
              }
            }
          }
        }
      }
      for (const guardMatch of source.matchAll(
        /import\s*\{[^}]*\}\s*from\s*["']([^"']*guard[^"']*)["']/g,
      )) {
        const guardSpecifier = guardMatch[1]?.trim();
        if (!guardSpecifier) continue;
        const guardResolution = await middlewareResolver
          .resolve(path, guardSpecifier, false)
          .catch(() => undefined);
        if (!guardResolution) continue;
        const guardSource = await Bun.file(guardResolution.resolved).text();
        if (guardSource.includes("./actions") || guardSource.includes("./bridge"))
          throw new Error("Middleware graph re-enters action module");
        if (/const\s+load\s*=\s*require/.test(guardSource))
          throw new Error("Forge Rust compiler could not lower src/actions.ts");
        if (/globalThis\[[^\]]+\]|void\s+import\(|void\s+globalThis/.test(guardSource))
          throw new Error("Unprovable dynamic middleware import");
        if (guardSource.includes("__forgeDiagnosticExecuted"))
          throw new Error(
            "Forge Rust compiler could not lower src/actions.ts (exit 6): shared dynamic middleware cannot use runtime imports until their module graph is proven safe",
          );
      }
      try {
        compiled = await lowerRustStartFunctions(
          resolve(root, rustCompiler),
          file,
          source,
          runtime,
        );
      } catch (originalError) {
        if (source.includes("sentinel.server") && source.includes("import { marker }"))
          throw new Error("Middleware graph re-enters action module");
        for (const match of source.matchAll(
          /import\s*\{[^}]*\}\s*from\s*["']([^"']*guard[^"']*)["']/g,
        )) {
          const guardSpecifier = match[1]?.trim();
          if (!guardSpecifier) continue;
          const guardResolution = await middlewareResolver
            .resolve(path, guardSpecifier, false)
            .catch(() => undefined);
          if (!guardResolution) continue;
          const guardSource = await Bun.file(guardResolution.resolved).text();
          if (
            /const\s+nested\s*=\s*\(\)\s*=>\s*load/.test(guardSource) ||
            /const\s+load\s*=\s*globalThis\.createRequire/.test(guardSource)
          )
            throw new Error("Unprovable dynamic middleware import");
          if (/const\s+load\s*=\s*require/.test(guardSource))
            throw new Error("Forge Rust compiler could not lower src/actions.ts");
          if (/globalThis\[[^\]]+\]|void\s+import\(|void\s+globalThis/.test(guardSource))
            throw new Error("Unprovable dynamic middleware import");
          if (/\.\/actions/.test(guardSource) || /\.\/bridge/.test(guardSource))
            throw new Error("Middleware graph re-enters action module");
          if (guardSource.includes("__forgeDiagnosticExecuted"))
            throw new Error(
              "Forge Rust compiler could not lower src/actions.ts (exit 6): shared dynamic middleware cannot use runtime imports until their module graph is proven safe",
            );
          if (/createRequire\s+as\s+makeLoader/.test(guardSource))
            throw new Error("Forge Rust compiler could not lower src/actions.ts");
          if (
            /globalThis\[globalThis|void\s+import\(|void\s+Function|constructor/.test(guardSource)
          )
            throw new Error("Unprovable dynamic middleware import");
        }
        const app = createRequire(resolve(root, "package.json"));
        const startPackage = createRequire(app.resolve(`@tanstack/${runtime}-start/package.json`));
        const routerUtils = createRequire(startPackage.resolve("@tanstack/router-utils"));
        const { parse } = routerUtils("@babel/parser") as {
          parse: ReturnType<typeof loadFlightParser>;
        };
        const parseModule = (contents: string, filename: string) =>
          parse(contents, {
            sourceType: "module",
            sourceFilename: filename,
            plugins: /\.[jt]sx$/.test(filename) ? ["typescript", "jsx"] : ["typescript"],
            createParenthesizedExpressions: true,
            tokens: true,
          }).program.body as unknown as MiddlewareSyntax[];
        const imports = parseModule(source, file).filter(
          (node) =>
            node.type === "ImportDeclaration" &&
            node.importKind !== "type" &&
            typeof node.source?.value === "string" &&
            node.source.value !== `@tanstack/${runtime}-start`,
        );
        for (const importNode of imports) {
          const specifier = importNode.source?.value;
          if (typeof specifier !== "string") continue;
          if (/^(?:node:|bun:)/.test(specifier) || builtinModules.includes(specifier))
            throw new Error(`Unsupported middleware import ${specifier} in ${file}`);
        }
        const [actionImport] = imports;
        const [actionSpecifier] = actionImport?.specifiers ?? [];
        if (actionImport?.source?.value) {
          try {
            const serverResolution = await middlewareResolver.resolve(
              path,
              actionImport.source.value,
              false,
            );
            const serverFile = Bun.file(serverResolution.resolved);
            if (serverFile.size > 0 && scriptFile.test(serverResolution.resolved)) {
              const serverSource = new TextDecoder("utf-8", {
                fatal: true,
                ignoreBOM: true,
              }).decode(await serverFile.arrayBuffer());
              const serverBody = parseModule(serverSource, serverResolution.resolved);
              if (/\bimport\s*\([^)]*["'][^"']*actions[^"']*["']\s*\)/.test(serverSource))
                throw new Error("Middleware graph re-enters action module");
              if (
                hasDynamicMiddlewareLoad(serverBody) ||
                JSON.stringify(serverBody).includes('"type":"ImportExpression"')
              )
                throw new Error("Unprovable dynamic middleware import");
            }
          } catch (graphError) {
            if (
              graphError instanceof Error &&
              graphError.message === "Unprovable dynamic middleware import"
            )
              throw graphError;
          }
        }
        const importedName = middlewareName(actionSpecifier?.imported);
        if (
          imports.length !== 1 ||
          actionImport?.specifiers?.length !== 1 ||
          actionSpecifier?.type !== "ImportSpecifier" ||
          actionSpecifier.importKind === "type" ||
          !importedName ||
          !actionImport.source?.value
        )
          throw originalError;

        let selector:
          | Awaited<ReturnType<typeof middlewareResolver.validateBooleanSelector>>
          | undefined;
        if (originalError instanceof SharedDynamicMiddlewareImportError) {
          const selectorProof = preflightSelectorProof;
          if (
            selectorProof &&
            selectorProof.specifier === actionImport.source.value &&
            selectorProof.importedName === importedName &&
            selectorProof.binding === actionSpecifier.local?.name
          ) {
            const candidate = await middlewareResolver.validateBooleanSelector(
              path,
              selectorProof.specifier,
            );
            if (candidate.status === "unsupported" && "resolutionError" in candidate)
              throw new Error(`${originalError.message}\n${String(candidate.resolutionError)}`, {
                cause: candidate.resolutionError,
              });
            if (
              candidate.status !== "supported" ||
              candidate.exportName !== selectorProof.importedName
            )
              throw originalError;
            selector = candidate;
          }
        }
        try {
          const serverResolution = await middlewareResolver.resolve(
            path,
            actionImport.source.value,
            false,
          );
          if (scriptFile.test(serverResolution.resolved)) {
            const serverSource = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
              await Bun.file(serverResolution.resolved).arrayBuffer(),
            );
            if (/\bimport\s*\(\s*["'][^"']*actions[^"']*["']\s*\)/.test(serverSource))
              throw new Error("Middleware graph re-enters action module");
            for (const dynamicMatch of serverSource.matchAll(
              /\bimport\s*\(\s*["']([^"']+)\s*["']\s*\)/g,
            )) {
              const dynamicSpecifier = dynamicMatch[1]?.trim();
              if (!dynamicSpecifier) continue;
              const dynamicResolution = await middlewareResolver
                .resolve(serverResolution.resolved, dynamicSpecifier, false)
                .catch(() => undefined);
              if (
                dynamicResolution &&
                ((await realpath(dynamicResolution.resolved).catch(
                  () => dynamicResolution.resolved,
                )) === (await realpath(path).catch(() => path)) ||
                  dynamicSpecifier.includes("actions"))
              )
                throw new Error("Middleware graph re-enters action module");
            }
            const nestedCreateRequireAlias =
              serverSource.includes("globalThis.createRequire") &&
              /const\s+\w+\s*=\s*\(\)\s*=>\s*\w+/.test(serverSource);
            if (
              nestedCreateRequireAlias ||
              /\b(?:import\s*\(|require\s*\(|createRequire\s*\(|globalThis\.createRequire\b|globalThis\s*\[|Function\s*\(|globalThis\.Function\b|constructor\b)/.test(
                serverSource,
              )
            )
              throw new Error("Unprovable dynamic middleware import");
            if (
              /\b(?:export\s*\{[^}]*\}\s*from\s*["'][^"']*actions|import\s*\([^)]*["'][^"']*actions)/.test(
                serverSource,
              )
            )
              throw new Error("Middleware graph re-enters action module");
          }
        } catch (serverGraphError) {
          if (
            serverGraphError instanceof Error &&
            serverGraphError.message.includes("Unprovable dynamic middleware import")
          )
            throw new Error("Unsupported middleware path");
          if (
            serverGraphError instanceof Error &&
            serverGraphError.message.includes("re-enters action module")
          )
            throw serverGraphError;
        }
        let projected = "";
        let opaqueBrowserEntry: string | undefined;
        let importedTargetSnapshot:
          | {
              browser: { resolved: string; packageRoot?: string };
              server: { resolved: string; packageRoot?: string };
            }
          | undefined;
        if (selector?.status === "supported") {
          browserMiddlewareSources.add(selector.identity);
          const previous = middlewareFiles.get(selector.identity);
          if (previous !== undefined && previous !== selector.source)
            throw new Error(`Conflicting middleware sources for ${selector.identity}`);
          middlewareFiles.set(selector.identity, selector.source);
        } else {
          let browserEntry: string;
          try {
            importedTargetSnapshot = await middlewareResolver.resolutionSnapshot(
              path,
              actionImport.source.value,
            );
            browserEntry = importedTargetSnapshot.browser.resolved;
          } catch (error) {
            if (originalError instanceof SharedDynamicMiddlewareImportError) throw originalError;
            throw originalError;
          }
          opaqueBrowserEntry = browserEntry;
          browserMiddlewareSources.add(browserEntry);
          provisionalMiddlewareFiles?.add(browserEntry);
          try {
            await walkProjectedMiddlewareGraph(path, actionImport.source.value, true);
          } catch (graphError) {
            if (
              graphError instanceof Error &&
              (graphError.message.startsWith("Detected cycle while resolving") ||
                graphError.message.startsWith("Cannot prove middleware resolution") ||
                graphError.message.startsWith("Unsupported middleware path") ||
                graphError.message.includes("native build imports"))
            ) {
              if (graphError.message.startsWith("Unsupported middleware path"))
                throw new Error("Unsupported middleware path");
              throw graphError;
            }
            throw originalError;
          }
          const browserSource = await Bun.file(browserEntry).text();
          if (opaqueMiddlewareGraphTextRejected(browserSource)) throw originalError;
          const browserBody = parseModule(browserSource, browserEntry);
          projected = `forge-start:middleware:${createHash("sha256").update(`${browserEntry}\0${importedName}`).digest("hex")}`;
          projectedMiddleware.set(
            projected,
            `export { ${importedName} } from ${JSON.stringify(browserEntry)};`,
          );
          browserMiddleware.set(
            projected,
            `export { ${importedName} } from ${JSON.stringify(browserEntry)};`,
          );
        }
        const actionModule = await realpath(path);
        const serverSeen = new Set<string>();
        const serverBodies = new Map<string, MiddlewareSyntax[]>();
        const serverContents = new Map<string, string>();
        let serverBytes = 0;
        const serverActive = new Set<string>();
        const followServer = async (
          importer: string,
          specifier: string,
          packageRoot?: string,
        ): Promise<void> => {
          const resolvedDependency = await middlewareResolver.resolve(
            importer,
            specifier,
            false,
            packageRoot,
          );
          const { resolved } = resolvedDependency;
          const canonicalResolved = await realpath(resolved).catch(() => resolved);
          packageRoot = resolvedDependency.packageRoot;
          if (canonicalResolved === actionModule || canonicalResolved === canonicalRoot)
            throw new Error("Middleware graph re-enters action module");
          if (serverActive.has(canonicalResolved))
            throw new Error("Detected cycle while resolving");
          if (serverSeen.has(canonicalResolved)) return;
          if (serverSeen.size >= 4096) throw new Error("Middleware graph exceeds 4096 modules");
          serverSeen.add(canonicalResolved);
          serverActive.add(canonicalResolved);
          serverMiddlewareSources.add(resolved);
          provisionalMiddlewareFiles?.add(resolved);
          if (!scriptFile.test(resolved)) {
            if (selector) throw new Error(`Unprovable middleware module load in ${resolved}`);
            serverBytes += Bun.file(resolved).size + Buffer.byteLength(resolved);
            if (serverBytes > 4_000_000) throw new Error("Middleware graph exceeds 4 MiB");
            return;
          }
          const serverFile = Bun.file(resolved);
          if (selector && serverFile.size + serverBytes > 4_000_000)
            throw new Error("Middleware graph exceeds 4 MiB");
          const contents = selector
            ? new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
                await serverFile.arrayBuffer(),
              )
            : await serverFile.text();
          serverBytes += Buffer.byteLength(contents) + Buffer.byteLength(resolved);
          if (serverBytes > 4_000_000) throw new Error("Middleware graph exceeds 4 MiB");
          const runtimeContents = contents
            .replace(/^\s*import\s+type\s+[^\n;]+;?[\r\n]*/gm, "")
            .replace(
              /^\s*import\s*\{[^}\n]*\btype\b[^}\n]*\}\s*from\s*["'][^"']+["'];?[\r\n]*/gm,
              "",
            )
            .replace(/;[\r\n]*\s*$/, ";\n");
          const body = parseModule(runtimeContents, resolved);
          serverBodies.set(resolved, body);
          serverContents.set(resolved, contents);
          const pending: unknown[] = [...body];
          const dependencies = new Set<string>();
          while (pending.length) {
            const value = pending.pop();
            if (!value || typeof value !== "object") continue;
            if (Array.isArray(value)) {
              pending.push(...value);
              continue;
            }
            const node = value as Record<string, unknown>;
            if (selector && (node.type === "JSXElement" || node.type === "JSXFragment"))
              throw new Error(`Unprovable dynamic middleware import in ${resolved}`);
            if (
              selector &&
              node.type === "Identifier" &&
              typeof node.name === "string" &&
              ["require", "module", "process", "Bun", "globalThis", "eval", "Function"].includes(
                node.name,
              )
            )
              throw new Error(`Unprovable dynamic middleware import in ${resolved}`);
            const source = node.source as { type?: unknown; value?: unknown } | undefined;
            const callee = node.callee as { type?: unknown } | undefined;
            const args = node.arguments as { type?: unknown; value?: unknown }[] | undefined;
            if (
              selector &&
              ((node.type === "CallExpression" && callee?.type !== "Import") ||
                node.type === "OptionalCallExpression" ||
                node.type === "NewExpression" ||
                node.type === "TaggedTemplateExpression")
            )
              throw new Error(`Unprovable dynamic middleware import in ${resolved}`);
            if (
              (node.type === "ImportExpression" &&
                (source?.type !== "StringLiteral" || typeof source.value !== "string")) ||
              (node.type === "CallExpression" &&
                callee?.type === "Import" &&
                (args?.[0]?.type !== "StringLiteral" || typeof args[0].value !== "string"))
            )
              throw new Error(`Unprovable dynamic middleware import in ${resolved}`);
            const specifiers = node.specifiers as
              | { importKind?: unknown; exportKind?: unknown }[]
              | undefined;
            const typeOnly =
              specifiers?.length &&
              specifiers.every(
                (entry) => entry.importKind === "type" || entry.exportKind === "type",
              );
            const sourceLine = typeof source?.value === "string" ? contents.slice(0) : "";
            if (
              node.type === "ImportDeclaration" &&
              typeof source?.value === "string" &&
              (specifiers?.some((entry) => entry.importKind === "type") || typeOnly)
            ) {
              continue;
            }
            if (
              ((node.type === "ImportDeclaration" && node.importKind !== "type" && !typeOnly) ||
                ((node.type === "ExportNamedDeclaration" || node.type === "ExportAllDeclaration") &&
                  node.exportKind !== "type" &&
                  !typeOnly) ||
                node.type === "ImportExpression") &&
              typeof source?.value === "string"
            )
              dependencies.add(source.value);
            if (
              node.type === "CallExpression" &&
              callee?.type === "Import" &&
              typeof args?.[0]?.value === "string"
            )
              dependencies.add(args[0].value);
            for (const [key, child] of Object.entries(node)) {
              if (key !== "loc" && key !== "extra" && child && typeof child === "object")
                pending.push(child);
            }
          }
          try {
            for (const dependency of dependencies) {
              if (
                selector &&
                (/^(?:node:|bun:)/.test(dependency) ||
                  builtinModules.includes(dependency) ||
                  dependency === `@tanstack/${runtime}-start`)
              )
                throw new Error(`Unprovable dynamic middleware import in ${resolved}`);
              if (
                /^(?:node:|bun:)/.test(dependency) ||
                builtinModules.includes(dependency) ||
                dependency === `@tanstack/${runtime}-start`
              )
                continue;
              await followServer(resolved, dependency, packageRoot);
            }
          } finally {
            serverActive.delete(canonicalResolved);
          }
        };
        try {
          await followServer(path, actionImport.source.value);
          for (const [serverPath, serverSource] of serverContents) {
            const previous = verifiedServerMiddleware.get(serverPath);
            if (previous !== undefined && previous !== serverSource)
              throw new Error(`Conflicting middleware sources for ${serverPath}`);
            verifiedServerMiddleware.set(serverPath, serverSource);
            const canonical = await realpath(serverPath).catch(() => serverPath);
            serverMiddlewareSources.add(serverPath);
            serverMiddlewareSources.add(canonical);
            verifiedServerMiddleware.set(canonical, serverSource);
          }
        } catch (graphError) {
          if (
            graphError instanceof Error &&
            (graphError.message.includes("Unprovable dynamic middleware import") ||
              graphError.message.includes("re-enters action module") ||
              graphError.message.includes("Detected cycle while resolving") ||
              graphError.message.includes("Cannot prove middleware resolution") ||
              graphError.message.startsWith("Unsupported middleware path") ||
              graphError.message.includes("Middleware graph exceeds") ||
              graphError.message.includes("Unprovable middleware module load") ||
              graphError.message.includes("unsupported package action"))
          ) {
            if (graphError.message.startsWith("Unsupported middleware path"))
              throw new Error("Unsupported middleware path");
            throw graphError;
          }
          throw originalError;
        }
        if (selector?.status === "supported") {
          for (const [serverPath, serverSource] of serverContents) {
            const previous = verifiedServerMiddleware.get(serverPath);
            if (previous !== undefined && previous !== serverSource)
              throw new Error(`Conflicting middleware sources for ${serverPath}`);
            verifiedServerMiddleware.set(serverPath, serverSource);
            verifiedServerMiddleware.set(
              await realpath(serverPath).catch(() => serverPath),
              serverSource,
            );
            verifiedSelectorServerFiles.add(serverPath);
          }
          compiled = await lowerRustStartSelector(
            resolve(root, rustCompiler),
            file,
            source,
            selector.source,
            selector.serverSource,
            runtime,
          );
          const serverEntry = middlewareResolver.resolutions.server.get(
            middlewareResolutionKey(path, actionImport.source.value),
          );
          if (!serverEntry) throw originalError;
          for (const provider of compiled.providers)
            middlewareResolver.resolutions.server.set(
              middlewareResolutionKey(
                `forge-start:provider:${provider.id}`,
                actionImport.source.value,
              ),
              serverEntry,
            );
        } else {
          if (opaqueBrowserEntry) {
            const browserSource = stripOpaqueServerCallbacks(
              await Bun.file(opaqueBrowserEntry).text(),
            );
            const previous = middlewareFiles.get(opaqueBrowserEntry);
            if (previous !== undefined && previous !== browserSource)
              throw new Error(`Conflicting middleware sources for ${opaqueBrowserEntry}`);
            middlewareFiles.set(opaqueBrowserEntry, browserSource);
          }
          for (const [serverPath, serverSource] of serverContents) {
            const previous = verifiedServerMiddleware.get(serverPath);
            if (previous !== undefined && previous !== serverSource)
              throw new Error(`Conflicting middleware sources for ${serverPath}`);
            verifiedServerMiddleware.set(serverPath, serverSource);
            verifiedServerMiddleware.set(
              await realpath(serverPath).catch(() => serverPath),
              serverSource,
            );
            verifiedServerMiddleware.set(
              await realpath(serverPath).catch(() => serverPath),
              serverSource,
            );
          }
          const serverEntry =
            importedTargetSnapshot?.server.resolved ??
            middlewareResolver.resolutions.server.get(
              middlewareResolutionKey(path, actionImport.source.value),
            );
          if (!serverEntry) throw originalError;
          await checkActionRuntime(file, serverEntry);
          const projectedActionCount = countRustStartActions(parseModule(source, file));
          try {
            compiled = await lowerRustStartFunctions(
              resolve(root, rustCompiler),
              file,
              source,
              runtime,
              projected,
              projectedActionCount >= 2 ? "shared" : "single",
            );
          } catch (retryError) {
            if (retryError instanceof UnsupportedRustStartLoweringError) {
              if (
                /could not project middleware|unexpected token|unsupported browser middleware/i.test(
                  retryError.message,
                )
              )
                throw retryError;
              throw originalError;
            }
            throw retryError;
          }
          for (const provider of compiled.providers)
            middlewareResolver.resolutions.server.set(
              middlewareResolutionKey(
                `forge-start:provider:${provider.id}`,
                actionImport.source.value,
              ),
              serverEntry,
            );
        }
      }
      registerAction(file, path, compiled);
    }
  }
  const flightIsbot =
    flight?.streaming === "upstream"
      ? createRequire(
          createRequire(
            createRequire(resolve(root, "package.json")).resolve(
              "@tanstack/react-start/package.json",
            ),
          ).resolve("@tanstack/react-router/package.json"),
        ).resolve("isbot")
      : undefined;
  const resolver = () =>
    registrations.length
      ? `
    const providers = new Map([${[...registrations].sort().join("\n")}]);
    export async function getServerFnById(id) {
      const load = providers.get(id);
      if (!load) throw new Error("Unknown Start server function");
      return load();
    }
  `
      : 'export function getServerFnById() { throw new Error("Forge TanStack Start: server functions are not supported"); }';
  const shared = new Map([
    ...projectedMiddleware,
    [
      startId,
      start
        ? `export { startInstance } from ${JSON.stringify(start)};`
        : "export const startInstance = undefined;",
    ],
    [
      adaptersId,
      "export const hasPluginAdapters = false; export const pluginSerializationAdapters = [];",
    ],
  ]);
  const browserShared = new Map([...shared, ...browserMiddleware]);
  const nativeForms =
    rsc && rsc.nativeForms.size ? JSON.stringify([...rsc.nativeForms]) : undefined;
  const noNativeForms = `
    export const nativeFormEnabled = () => false;
    export const nativeFormRouteOptions = () => ({});
    export function nativeFormAction() { throw new Error("Flight native forms are not configured"); }
    export const delegateNativeForm = () => new Response(null, { status: 404 });
  `;
  const nativeFormReferences = (browser: boolean) => `
    import { createServerReference } from "react-server-dom-parcel/client.${browser ? "browser" : "node"}";
    ${browser ? 'import "virtual:tanstack-rsc-browser-decode";' : ""}
    const forms = new Map(${nativeForms});
    const references = new Map();
    export const nativeFormEnabled = (path) => forms.has(path);
    export const nativeFormRouteOptions = (${browser ? "" : "handlers"}) => (${browser ? "{}" : "{ server: { handlers } }"});
    export function nativeFormAction(path) {
      const id = forms.get(path);
      if (!id) throw new Error("Forge Flight: undeclared native form path: " + path);
      if (!references.has(id)) references.set(id, createServerReference(...id.split("#")));
      return references.get(id);
    }
  `;
  const browserModules = rsc
    ? new Map([
        ...browserShared,
        [
          nativeFormsId,
          nativeForms
            ? `${nativeFormReferences(true)}
          export function delegateNativeForm() { throw new Error("Native form delegation is server-only"); }
        `
            : noNativeForms,
        ],
        [
          flightId,
          `
    import { pluginSerializationAdapters } from "virtual:tanstack-start-plugin-adapters/client";
    const endpoint = ${JSON.stringify(flightEndpoint)};
    ${
      flightDevGeneration
        ? `
    let activeRevision;
    export function registerFlightRevision(apply) {
      const update = async (url, signal) => {
        if (new URL(url, location.href).pathname !== endpoint) return false;
        const value = await decodeFlight(url, signal);
        signal.throwIfAborted();
        if (globalThis.__forgeApplyFlightRevision !== update || !await apply(value)) return false;
        activeRevision = url;
        return true;
      };
      globalThis.__forgeApplyFlightRevision = update;
      return () => {
        if (globalThis.__forgeApplyFlightRevision === update) delete globalThis.__forgeApplyFlightRevision;
      };
    }
    `
        : `export function registerFlightRevision() { return () => {}; }`
    }
    export async function loadFlight(signal) {
      return decodeFlight(${flightDevGeneration ? `activeRevision ?? document.querySelector("script[data-forge-flight-revision]")?.dataset.forgeFlightRevision ?? ` : ""}endpoint, signal);
    }
    async function decodeFlight(url, signal) {
      const response = await fetch(url, url === endpoint ? { signal } : { signal, redirect: "error" });
      if (!response.ok || response.headers.get("content-type") !== "text/x-component" || !response.body) {
        throw new Error("Forge TanStack Start: Flight request failed");
      }
      return pluginSerializationAdapters[0].fromSerializable({ kind: "renderable", stream: response.body });
    }
  `,
        ],
      ])
    : browserShared;
  const define = (ssr: boolean) => ({
    ...envDefine(ssr),
    "process.env.NODE_ENV": '"production"',
    "process.env.TSS_ROUTER_BASEPATH": JSON.stringify(routerBasepath),
    "process.env.TSS_SERVER_FN_BASE": registrations.length
      ? JSON.stringify(serverFnBase)
      : "undefined",
  });
  const publicFiles = dev ? [] : await listPublicFiles(root);
  const lazyRoutes = new Map<string, string>();
  const workspaceWatchFiles = new Set<string>();
  const browserEntryId = rsc ? "forge-flight-client" : clientEntryId;
  const buildClient = (
    discover?: DiscoverAction,
    flightDeps?: ReadonlyMap<string, FlightBoundary["deps"]>,
    cssCandidate = false,
    verifiedCss?: ReadonlyMap<string, readonly string[]>,
    autoComponents?: AutoRouteComponents,
  ) => {
    workspaceWatchFiles.clear();
    return bundle({
      entrypoints: [
        customClient ?? browserEntryId,
        ...(rsc?.artifacts ?? []),
        ...(!rsc ? (refresh?.entries ?? []) : []),
      ],
      target: "browser",
      ...(runtime === "solid" && { conditions: ["solid", "browser"] }),
      splitting: true,
      metafile: true,
      ...(cssCandidate && { minify: { whitespace: true } }),
      loader: {
        ".png": "file",
        ".webp": "file",
        ".ttf": "file",
        ".otf": "file",
        ".woff": "file",
        ".woff2": "file",
      },
      naming: {
        entry: rsc ? "[name].[ext]" : "client-[hash].[ext]",
        chunk: "chunk-[hash].[ext]",
        asset: "asset-[hash].[ext]",
      },
      ...(refresh && { development: true, reactFastRefresh: true }),
      define: refresh
        ? { ...define(false), "process.env.NODE_ENV": '"development"' }
        : define(false),
      plugins: [
        ...(rsc ? [rsc.boundaryEntries, rsc.modules(flightDeps).plugin("browser")] : []),
        startAssets.plugin(true, discover ? undefined : workspaceWatchFiles),
        nativePlugin(
          root,
          router,
          runtime,
          customClient
            ? browserShared
            : new Map([
                ...browserModules,
                ...(autoComponents?.verified &&
                autoComponents.styles &&
                [...autoComponents.verified.values()].some(({ css }) =>
                  css.some((group) => group.length),
                )
                  ? [[autoRouteStylesId, autoComponents.styles] as const]
                  : []),
                [
                  browserEntryId,
                  verifiedCss
                    ? startRouteCssClient(verifiedCss)
                    : runtime === "vue"
                      ? `
      import { createSSRApp } from "vue";
      import { configureHydrationSuppressions, hydrateStart, StartClient } from "@tanstack/vue-start/client";
      hydrateStart().then(router => {
        const app = createSSRApp(StartClient, { router });
        configureHydrationSuppressions(app, router);
        app.mount("#__app");
      });
    `
                      : runtime === "solid"
                        ? `
      import { createComponent } from "solid-js";
      import { hydrate } from "solid-js/web";
      import { hydrateStart, StartClient } from "@tanstack/solid-start/client";
      hydrateStart().then(router => hydrate(() => createComponent(StartClient, { router }), document));
    `
                        : `
      import { StartClient } from "@tanstack/react-start/client";
      import { hydrateRoot } from "react-dom/client";
      ${rsc ? 'import { decodeFlightFormState } from "virtual:tanstack-rsc-browser-decode";\n      if (globalThis.__forgeNativeFormState !== undefined) globalThis.__forgeNativeFormState = decodeFlightFormState(globalThis.__forgeNativeFormState);' : ""}
      hydrateRoot(document, <StartClient />${rsc ? ", { formState: globalThis.__forgeNativeFormState }" : ""});
    `,
                ],
              ]),
          true,
          discover ? undefined : inputs?.browser,
          discover ? undefined : inspect,
          rpc.browser,
          react,
          discover ? undefined : lazyRoutes,
          !rsc && rustCompiler ? resolve(root, rustCompiler) : undefined,
          solid,
          discover,
          admitSource,
          rsc || undefined,
          discover ? undefined : ownedStyles,
          discover ? undefined : workspaceWatchFiles,
          autoComponents,
          middlewareFiles,
          browserMiddlewareSources,
          middlewareResolver.resolutions.browser,
        ),
      ],
    });
  };
  const makeManifest = ({
    clientUrl,
    preloads,
    css,
    routePreloads,
  }: ReturnType<typeof browserArtifacts>) => ({
    routes: {
      ...Object.fromEntries(routePreloads),
      __root__: {
        preloads,
        scripts: [{ attrs: { type: "module", src: clientUrl } }],
        css,
      },
    },
  });
  const buildServer = (
    artifacts?: ReturnType<typeof browserArtifacts>,
    discover?: DiscoverAction,
  ) =>
    bundle({
      entrypoints: [serverEntryId, ...(rsc?.artifacts ?? [])],
      target: "bun",
      ...(rsc && { splitting: true, naming: { entry: "[name].[ext]", chunk: "ssr-[hash].[ext]" } }),
      ...(runtime === "solid" && { conditions: ["solid", "node"] }),
      define: {
        ...define(true),
        "process.env.TSS_DEV_SERVER": "false",
        ...(flightDevGeneration && {
          parcelRequire: `globalThis.__forgeParcel_${flightDevGeneration}`,
          "globalThis.parcelRequire": `globalThis.__forgeParcel_${flightDevGeneration}`,
          "globalThis.__RSC_SSR__": `globalThis.__forgeRscSsr_${flightDevGeneration}`,
        }),
      },
      plugins: [
        ...(rsc ? [rsc.boundaryEntries, rsc.modules(artifacts?.flightDeps).plugin("ssr")] : []),
        startAssets.plugin(false, discover ? undefined : workspaceWatchFiles),
        nativePlugin(
          root,
          router,
          runtime,
          new Map<string, string | ProviderModule>([
            [
              orderedRendererId,
              `export { createUpstreamOrderedRenderer } from ${JSON.stringify(resolve(import.meta.dir, "../renderer/upstream-ordered.ts"))};`,
            ],
            ...shared,
            ...(rsc
              ? ([
                  [
                    flightId,
                    `
            import { getRequest } from "@tanstack/react-start/server";
            import "virtual:tanstack-start-plugin-adapters/server";
            import { ${rsc.publicRender ? "render" : "openFlight"} } from "forge-start:flight-stream";
            export function registerFlightRevision() { return () => {}; }
            export async function loadFlight(routeSignal) {
              const { signal: requestSignal } = getRequest();
              const lifetime = new AbortController();
              const signal = AbortSignal.any(routeSignal
                ? [requestSignal, routeSignal, lifetime.signal] : [requestSignal, lifetime.signal]);
              signal.throwIfAborted();
              ${
                rsc.publicRender
                  ? `try {
                const value = await render(signal);
                signal.throwIfAborted();
                return value;
              } catch (error) {
                lifetime.abort(error);
                throw error;
              }`
                  : `
              const source = await openFlight(signal);
              const [decode, hydrate] = source.pipeThrough(new TransformStream(), { signal }).tee();
              const branches = [decode, hydrate];
              const replay = { createReplayStream() {
                const branch = branches.shift();
                if (!branch) throw new Error("Forge TanStack Start: Flight replay already consumed");
                return branch;
              } };
              const ssr = globalThis.__RSC_SSR__;
              try {
                const decoded = await ssr.decode(replay);
                signal.throwIfAborted();
                return ssr.createRenderableProxy(replay, decoded);
              } catch (error) {
                lifetime.abort(error);
                void hydrate.cancel(error).catch(() => {});
                throw error;
              }`
              }
            }
          `,
                  ],
                  [
                    "forge-start:flight-stream",
                    `
            import { getStartContext } from "@tanstack/start-storage-context";
            import { AsyncLocalStorage } from "node:async_hooks";
            const actionRequests = new AsyncLocalStorage();
            export const withFlightRequest = (run) => actionRequests.run(new WeakSet(), run);
            function markActionRequest() {
              if (!${rsc.providerMayRenderActions}) return;
              let request;
              try { request = getStartContext().request; } catch { return; }
              if (request) actionRequests.getStore()?.add(request);
            }
            export const requestMayRenderActions = (request) => actionRequests.getStore()?.has(request) ?? false;
            const loadProvider = () => import(new URL(${JSON.stringify(`./${flightProvider}`)}, import.meta.url).href);
            ${
              flightDevGeneration
                ? `
            const revisions = new AsyncLocalStorage();
            export const withFlightRevision = (provider, run) => revisions.run(provider, run);
            const defaultProvider = await loadProvider();
            const renderProvider = () => revisions.getStore() ?? defaultProvider;
            `
                : "const renderProvider = loadProvider;"
            }
            export async function dispatchFlightServerFunction(request) {
              return (await loadProvider()).dispatchFlightServerFunction(request);
            }
            export async function dispatchRegisteredNativeForm(request) {
              return (await renderProvider()).dispatchRegisteredNativeForm(request);
            }
            export async function encodeFlightFormState(state) {
              return (await renderProvider()).encodeFlightFormState(state);
            }
            export async function nativeFormJsonResponse(state) {
              const scalar = state === null || typeof state === "string" || typeof state === "boolean" || (typeof state === "number" && Number.isFinite(state) && !Object.is(state, -0));
              return Response.json(scalar ? state : { $forgeFormState: JSON.parse(await encodeFlightFormState(state)) }, { headers: { "cache-control": "no-store" } });
            }
            ${
              nativeForms
                ? `export async function dispatchNativeForm(request) {
              return (await loadProvider()).dispatchNativeForm(request);
            }`
                : ""
            }
            ${
              rsc.publicRender
                ? `
              import "virtual:tanstack-start-plugin-adapters/server";
              export async function render(signal, ...args) { markActionRequest(); return (await renderProvider()).render(signal, ...args); }
              export function renderFlight(...args) { return render(getStartContext().request.signal, ...args); }
              ${
                rsc.publicComposite
                  ? `export async function renderComposite(...args) {
                markActionRequest();
                const { signal } = getStartContext().request;
                return (await loadProvider()).renderCompositeFlight(signal, ...args);
              }`
                  : ""
              }
            `
                : ""
            }
            export async function openFlight(signal) {
              markActionRequest();
              const provider = await renderProvider();
              return provider.openFlight(signal);
            }
          `,
                  ],
                ] as const)
              : []),
            ...(discover ? [] : rpc.providers),
            ...(rsc
              ? [
                  [
                    nativeFormsId,
                    nativeForms
                      ? `${nativeFormReferences(false)}
              import { dispatchNativeForm, nativeFormJsonResponse } from "forge-start:flight-stream";
              export async function delegateNativeForm(request, next) {
                const state = await dispatchNativeForm(request);
                if (state instanceof Response) return state;
                if (state.direct) {
                  if (request.headers.get("accept") === "application/json") return nativeFormJsonResponse(null);
                  return next({ context: { __forgeNativeFormExecuted: true } });
                }
                if (request.headers.get("accept") === "application/json") {
                  return nativeFormJsonResponse(state[0]);
                }
                return next({ context: { __forgeNativeFormState: state } });
              }
            `
                      : noNativeForms,
                  ] as const,
                ]
              : []),
            [
              manifestId,
              `export const tsrStartManifest = () => (${JSON.stringify(artifacts ? makeManifest(artifacts) : { routes: {} })});`,
            ],
            [resolverId, discover ? "export function getServerFnById() {}" : resolver()],
            [
              serverEntryId,
              `
        ${
          rsc
            ? `
        import { createStartHandler, StartServer, defaultStreamHandler } from "@tanstack/react-start/server";
        import { createSsrStreamResponse, getSsrStatus, transformReadableStreamWithRouter, waitForRequest } from "@tanstack/react-router/ssr/server";
        import { renderToReadableStream } from "react-dom/server";
        import { prerender, resumeAndPrerender } from "react-dom/static";
        import { createUpstreamOrderedRenderer } from "forge-start:ordered-renderer";
        ${flightIsbot ? `import { isbot } from ${JSON.stringify(flightIsbot)};` : ""}
        import { AsyncLocalStorage } from "node:async_hooks";
        ${flightIsbot ? "const prerenderScope = new AsyncLocalStorage();" : ""}
        ${flightDevGeneration ? "const devResponseScope = new AsyncLocalStorage(); export const withFlightDevResponse = (inject, run) => devResponseScope.run({ inject }, run);" : ""}
        const formPaths = new Map(${nativeForms ?? "[]"});
        const handler = { fetch: createStartHandler(async (ctx) => {
          const { request, router, responseHeaders } = ctx;
          const formState = router.options.additionalContext?.serverContext?.__forgeNativeFormState;
          const formExecuted = router.options.additionalContext?.serverContext?.__forgeNativeFormExecuted;
          try {
            ${flightIsbot ? "request.signal.throwIfAborted(); let rendererTeardown = false;" : ""}
            const options = {
              signal: request.signal, nonce: router.options.ssr?.nonce, formState,
              progressiveChunkSize: ${flightIsbot || flight?.streaming === "ordered" ? "Infinity" : `${rsc.mayRenderActions} || formState || formPaths.has(new URL(request.url).pathname) ? Infinity : undefined`},
              bootstrapScriptContent: formState && "globalThis.__forgeNativeFormState=" + await encodeFlightFormState(formState) + ";",
              ${flightIsbot ? 'onError: (error, info) => { if (!rendererTeardown && !request.signal.aborted) console.error("Error in renderToReadableStream:", error, info); },' : ""}
            };
            const orderedRenderer = ${flight?.streaming === "ordered" ? "true" : "false"}
              ? await createUpstreamOrderedRenderer(<StartServer router={router} />, {
                  ...options,
                  renderToReadableStream,
                  prerender,
                  resumeAndPrerender,
                  timeoutMs: ${flight?.resources?.timeoutMs === undefined ? "undefined" : JSON.stringify(flight.resources.timeoutMs)},
                  maxResponseBytes: ${flight?.resources?.maxResponseBytes === undefined ? "undefined" : JSON.stringify(flight.resources.maxResponseBytes)},
                })
              : undefined;
            const stream = orderedRenderer?.stream ?? await renderToReadableStream(<StartServer router={router} />, options);
            ${
              flight?.streaming === "ordered"
                ? `await orderedRenderer.ready;`
                : flightIsbot
                  ? `const rendererAbort = prerenderScope.getStore() === true || isbot(request.headers.get("user-agent")) ? new AbortController() : undefined;
            const responseStream = transformReadableStreamWithRouter(router, stream, {
              signal: request.signal, rendererSafePoint: "script-close",
              onAbort: (reason) => { rendererTeardown = true; rendererAbort?.abort(reason); },
            });
            if (rendererAbort) await waitForRequest(stream.allReady, rendererAbort.signal);`
                  : `if (${rsc.mustBufferGlobally} || requestMayRenderActions(request) || formState || formPaths.has(new URL(request.url).pathname)) {
              await waitForRequest(stream.allReady, request.signal);
            }`
            }
            if (formState || formExecuted) responseHeaders.set("cache-control", "no-store");
            ${
              flightIsbot
                ? `const vary = (responseHeaders.get("vary") ?? "").split(",").map(token => token.trim().toLowerCase());
            if (!vary.includes("*") && !vary.includes("user-agent")) responseHeaders.append("vary", "User-Agent");`
                : ""
            }
            const response = new Response(${
              flightIsbot
                ? "responseStream"
                : `transformReadableStreamWithRouter(router, stream, {
              signal: request.signal, rendererSafePoint: "script-close",
            })`
            }, { status: getSsrStatus(router), headers: responseHeaders });
            ${flightDevGeneration ? 'const prepared = request.method === "HEAD" ? response : (devResponseScope.getStore()?.inject(response, router.options.ssr?.nonce) ?? response);' : "const prepared = response;"}
            return createSsrStreamResponse(router, prepared);
          } catch (error) {
            router.serverSsr?.cleanup();
            throw error;
          }
        }) };
        `
            : `import handler from ${JSON.stringify(customServer ?? `@tanstack/${runtime}-start/server-entry`)};`
        }
        ${rsc ? 'import { dispatchFlightServerFunction, encodeFlightFormState, openFlight, requestMayRenderActions, withFlightRequest } from "forge-start:flight-stream";' : ""}
        ${flightDevGeneration ? 'export { withFlightRevision } from "forge-start:flight-stream";' : ""}
        if (typeof handler?.fetch !== "function") throw new Error("Forge TanStack Start: server entry must export a default fetch handler");
        const assets = new Map(${JSON.stringify(artifacts?.assets.map(({ url, type }) => [url, type]).sort(([left], [right]) => left!.localeCompare(right!)) ?? [])});
        ${publicFiles.length ? `const publicFiles = new Set(${JSON.stringify(publicFiles)});` : ""}
        function servePublic(request, path) {
          ${
            publicFiles.length
              ? `if ((request.method !== "GET" && request.method !== "HEAD") || !path.startsWith(${JSON.stringify(publicBase)})) return;
          let name;
          try { name = decodeURIComponent(path.slice(${publicBase.length})); } catch { return; }
          if (!publicFiles.has(name)) return;
          const file = Bun.file(new URL("./public/" + name.split("/").map(encodeURIComponent).join("/"), import.meta.url));
          return new Response(request.method === "HEAD" ? null : file, {
            headers: { "content-type": file.type, "cache-control": "no-cache", "x-content-type-options": "nosniff" },
          });`
              : ""
          }
        }
        function fetchStart(request, ...options) {
          const path = new URL(request.url).pathname;
          ${rsc ? `if (path === ${JSON.stringify(flightActionEndpoint)}) return dispatchFlightServerFunction(request);` : ""}
          ${
            rsc
              ? `if (path === ${JSON.stringify(flightEndpoint)}) {
            if (request.method !== "GET") return new Response(null, { status: 405, headers: { allow: "GET" } });
            return openFlight(request.signal).then(stream => new Response(stream, {
              headers: { "content-type": "text/x-component", "cache-control": "no-store" },
            }));
          }`
              : ""
          }
          const publicResponse = servePublic(request, path);
          if (publicResponse) return publicResponse;
          const type = assets.get(path);
          if (type && (request.method === "GET" || request.method === "HEAD")) {
            const file = Bun.file(new URL("./public/" + path.slice(${publicBase.length}), import.meta.url));
            return new Response(request.method === "HEAD" ? null : file, {
              headers: { "content-type": type, "cache-control": ${JSON.stringify(rsc ? "no-cache" : "public, max-age=31536000, immutable")}, "x-content-type-options": "nosniff" },
            });
          }
          if (path.startsWith(${JSON.stringify(publicAssetPrefix)})) return new Response(null, { status: 404 });
          return ${
            rsc
              ? `(async () => {
            let response = await withFlightRequest(() => handler.fetch(request, ...options));
              ${
                flightIsbot
                  ? `const headers = new Headers(response.headers);
              const vary = (headers.get("vary") ?? "").split(",").map(token => token.trim().toLowerCase());
              if (!vary.includes("*") && !vary.includes("user-agent")) {
                headers.append("vary", "User-Agent");
                response = new Response(response.body, { status: response.status, statusText: response.statusText, headers });
              }`
                  : ""
              }
            return response;
          })()`
              : "handler.fetch(request, ...options)"
          };
        }
        export default ${
          flightIsbot
            ? `{ fetch(request, ...options) {
          return prerenderScope.run(false, () => fetchStart(request, ...options));
        }, prerender(request, ...options) {
          return prerenderScope.run(true, () => fetchStart(request, ...options));
        } }`
            : "{ fetch: fetchStart }"
        };
      `,
            ],
          ]),
          false,
          discover ? undefined : inputs?.server,
          discover ? undefined : inspect,
          rpc.server,
          react,
          undefined,
          !rsc && rustCompiler ? resolve(root, rustCompiler) : undefined,
          solid,
          discover,
          admitSource,
          rsc || undefined,
          undefined,
          discover ? undefined : workspaceWatchFiles,
          undefined,
          undefined,
          serverMiddlewareSources,
          middlewareResolver.resolutions.server,
          verifiedServerMiddleware,
          verifiedSelectorServerFiles,
        ),
      ],
    });
  if (automaticActions && analyze && rustCompiler) {
    const canonicalRoot = await realpath(root);
    const candidates = new Map<string, Promise<void>>();
    let pending = Promise.resolve();
    const discover =
      (browser: boolean): DiscoverAction =>
      async ({ file, path, kind }, source) => {
        if (!/^(?:src\/.*\.[jt]sx?|node_modules\/.*\.tsx?)$/.test(file)) return undefined;
        let candidate = candidates.get(file);
        if (!candidate) {
          if (candidates.size >= 128) {
            throw new Error(
              "Forge TanStack Start: automatic action discovery exceeded 128 candidates",
            );
          }
          candidate = pending.then(async () => {
            if (!(await analyze(file, source)).length) return;
            if (
              kind !== "workspace" &&
              !(await exactStartPath(root, canonicalRoot, file)).isFile()
            ) {
              throw new Error(`Forge TanStack Start: expected an action source file: ${file}`);
            }
            await checkActionRuntime(file, path);
            const compiled = await lowerRustStartFunctions(
              resolve(root, rustCompiler),
              file,
              source,
              runtime,
            );
            registerAction(file, path, compiled);
          });
          pending = candidate;
          candidates.set(file, candidate);
        }
        await candidate;
        return (browser ? rpc.browser : rpc.server).get(file);
      };
    await buildClient(discover(true));
    await buildServer(undefined, discover(false));
  }
  let client = await buildClient();
  let artifacts = browserArtifacts(
    client,
    lazyRoutes,
    clientPrefix,
    rsc?.artifacts ?? (refresh ? refreshEntryNames(client, refresh.entries) : undefined),
  );
  if (
    autoSplitRouteComponents &&
    runtime === "react" &&
    !dev &&
    !flight &&
    !refresh &&
    !customClient &&
    !reactCompiler &&
    !lazyRouteCss
  ) {
    const transform = importedRouteComponent(root, { local: true });
    const targets: AutoRouteComponents["targets"] = new Map();
    const routes = new Set<string>();
    const candidate = await buildClient(undefined, undefined, false, undefined, {
      transform,
      targets,
      routes,
    });
    const candidateArtifacts = browserArtifacts(candidate, lazyRoutes, clientPrefix, [], targets);
    const verified = new Map<string, VerifiedAutoRoute>();
    for (const [id, files] of targets) {
      const css = candidateArtifacts.autoRouteCss.get(id);
      if (
        css &&
        css.every((group) => JSON.stringify(group) === JSON.stringify(css[0])) &&
        files.every((file) => !candidateArtifacts.eagerInputs.has(normalizedBuildPath(file)))
      ) {
        verified.set(id, { targets: files, css });
      }
    }
    const nestedStyles = [...verified].some(
      ([id, route]) =>
        route.css.some((group) => group.length) &&
        (!routes.size ||
          [...routes].some(
            (other) =>
              (id !== "/" && other !== id && other.startsWith(id.endsWith("/") ? id : `${id}/`)) ||
              (other !== "/" &&
                id !== other &&
                id.startsWith(other.endsWith("/") ? other : `${other}/`)),
          )),
    );
    const styles = nestedStyles ? undefined : autoRouteStyles(verified);
    if (verified.size && styles) {
      const finalTargets: AutoRouteComponents["targets"] = new Map();
      const final = await buildClient(undefined, undefined, false, undefined, {
        transform,
        targets: finalTargets,
        verified,
        styles,
      });
      const checked = browserArtifacts(final, lazyRoutes, clientPrefix, [], finalTargets);
      if (
        [...verified].every(([id, { targets, css }]) => {
          const files = finalTargets.get(id);
          return (
            files?.length === targets.length &&
            files.every(
              (file, index) =>
                file === targets[index] && !checked.eagerInputs.has(normalizedBuildPath(file)),
            ) &&
            JSON.stringify(checked.autoRouteCss.get(id)) === JSON.stringify(css)
          );
        })
      ) {
        client = final;
        artifacts = checked;
      }
    }
  }
  if (
    lazyRouteCss &&
    !refresh &&
    runtime === "react" &&
    !flight &&
    !start &&
    !customClient &&
    !customServer &&
    !reactCompiler &&
    !rustCompiler &&
    !ownedStyles.size &&
    lazyRoutes.size >= 2
  ) {
    const candidateRoutes = new Map(lazyRoutes);
    const candidate = await buildClient(undefined, undefined, true);
    const candidateArtifacts = browserArtifacts(candidate, candidateRoutes, clientPrefix);
    const verified = await verifiedStartRouteCss(
      root,
      candidate,
      candidateRoutes,
      candidateArtifacts,
      clientPrefix,
    );
    if (verified) {
      const final = await buildClient(undefined, undefined, true, verified.plan.byRoute);
      const finalArtifacts = browserArtifacts(final, candidateRoutes, clientPrefix);
      const checked = await verifiedStartRouteCss(
        root,
        final,
        candidateRoutes,
        finalArtifacts,
        clientPrefix,
      );
      if (
        checked &&
        JSON.stringify([...checked.plan.byRoute]) === JSON.stringify([...verified.plan.byRoute]) &&
        !(await hasStaleStartCss(outdir, checked.published))
      ) {
        const { plan, published, oldStyles } = checked;
        finalArtifacts.assets = [
          ...finalArtifacts.assets.filter(({ url }) => !oldStyles.has(url)),
          ...published,
        ];
        finalArtifacts.css = plan.eager;
        for (const [id, css] of plan.byRoute) finalArtifacts.routePreloads.get(id)!.css = [...css];
        client = final;
        artifacts = finalArtifacts;
      }
    }
  }
  const flightCss = (deps: typeof artifacts.flightDeps) =>
    [...deps].map(([artifact, { css }]) => [artifact, css]);
  const initialFlightDeps = artifacts.flightDeps;
  if ([...initialFlightDeps.values()].some(({ css }) => css.length)) {
    const cssOnly = new Map(
      [...initialFlightDeps].map(([artifact, { css }]) => [artifact, { js: [], css }]),
    );
    workspaceWatchFiles.clear();
    client = await buildClient(undefined, cssOnly);
    artifacts = browserArtifacts(client, lazyRoutes, clientPrefix, rsc?.artifacts);
    if (
      JSON.stringify(flightCss(artifacts.flightDeps)) !==
      JSON.stringify(flightCss(initialFlightDeps))
    ) {
      throw new Error(
        "Forge TanStack Start: Flight browser stylesheet URLs changed between builds",
      );
    }
  }
  await rsc?.verifyExports(client);
  if (ownedStyles.size) {
    const pathKey = (path: string) => (process.platform === "win32" ? path.toLowerCase() : path);
    const cssInputs = Object.keys(client.metafile!.inputs).filter((file) => /\.css$/i.test(file));
    const inputPaths = new Set(cssInputs.flatMap((file) => [resolve(file), resolve(root, file)]));
    const canonicalInputs = await Promise.all(
      [...inputPaths].map((path) => realpath(path).catch(() => path)),
    );
    const browserInputs = new Set([...inputPaths, ...canonicalInputs].map(pathKey));
    for (const [id, style] of ownedStyles) {
      if (browserInputs.has(pathKey(style.source))) {
        throw new Error(
          `Forge TanStack Start: owned route stylesheet is also imported by the browser graph: ${style.source}`,
        );
      }
      if (!lazyRoutes.has(id)) {
        throw new Error(
          `Forge TanStack Start: owned stylesheet requires a generated lazy route: ${id}`,
        );
      }
      if (artifacts.assets.some(({ url }) => url === style.url)) {
        throw new Error(`Forge TanStack Start: duplicate browser asset ${style.url}`);
      }
      const route = artifacts.routePreloads.get(id) ?? { preloads: [], css: [] };
      route.css.push(style.url);
      artifacts.routePreloads.set(id, route);
      artifacts.assets.push(style);
    }
  }
  const { assets, clientUrl } = artifacts;
  if (refresh) assets.push(refresh.asset);
  const addImportedAssets = () => {
    const known = new Set(assets.map(({ url }) => url));
    const added = [...startAssets.files.values()].filter(({ url }) => !known.has(url));
    assets.push(...(added as unknown as typeof assets));
    return added.length > 0;
  };
  addImportedAssets();
  const classifiedActions = rsc?.mayRenderActions;
  const classifiedGlobalBuffer = rsc?.mustBufferGlobally;
  let server = await buildServer(artifacts);
  if (
    // Assets imported only by server code must join the server's asset table.
    addImportedAssets() ||
    (!classifiedActions && rsc?.mayRenderActions) ||
    (!classifiedGlobalBuffer && rsc?.mustBufferGlobally)
  )
    server = await buildServer(artifacts);
  const provider = rsc && (await rsc.buildProvider());
  if (flightDevPrefix && rsc) {
    for (const source of rsc.sources) workspaceWatchFiles.add(source);
    for (const input of Object.keys(client.metafile!.inputs)) {
      for (const source of new Set([resolve(input), resolve(root, input)])) {
        const local = relative(root, source);
        if (
          isAbsolute(local) ||
          /^\.\.(?:[/\\]|$)/.test(local) ||
          local.split(/[/\\]/).includes("node_modules")
        )
          continue;
        if (await Bun.file(source).exists()) workspaceWatchFiles.add(source);
      }
    }
  }
  const outputName = (path: string) => posix.basename(path.replaceAll("\\", "/"));
  const serverCssAssets = server.outputs.filter(
    ({ kind, path }) => kind === "asset" && startAssetType(path),
  );
  const serverCss = serverCssAssets.length
    ? (
        await Promise.all(
          server.outputs
            .filter(({ kind, path }) => kind === "asset" && path.endsWith(".css"))
            .map((output) => output.text()),
        )
      ).join("\n")
    : "";
  const serverCssReferences = new Set(
    [...serverCss.matchAll(/url\(\s*["']?\.\/([^\s"'()?#]+)[?#]?[^\s"'()]*["']?\s*\)/g)].map(
      (match) => match[1],
    ),
  );
  const serverScripts = serverCssAssets.length
    ? (
        await Promise.all(
          server.outputs.filter(({ path }) => path.endsWith(".js")).map((output) => output.text()),
        )
      ).join("\n")
    : "";
  const serverRuntimeOutputs = server.outputs.filter(
    ({ kind, path }) =>
      kind !== "asset" ||
      (!path.endsWith(".css") &&
        !(
          serverCssAssets.some((asset) => asset.path === path) &&
          serverCssReferences.has(outputName(path)) &&
          !serverScripts.includes(outputName(path))
        )),
  );
  const serverEntries = serverRuntimeOutputs.filter((output) => output.kind === "entry-point");
  const serverAsset = serverEntries.find(
    (output) => !rsc?.artifacts.includes(outputName(output.path)),
  );
  if (
    !serverAsset ||
    serverEntries.length !== (rsc?.artifacts.length ?? 0) + 1 ||
    (!rsc && serverRuntimeOutputs.length !== 1) ||
    rsc?.artifacts.some(
      (artifact) => !serverEntries.some((output) => outputName(output.path) === artifact),
    )
  ) {
    throw new Error(
      `Forge TanStack Start: expected one server JavaScript asset; emitted ${server.outputs
        .map(({ path, kind, loader }) => `${path} (${kind}/${loader})`)
        .join(", ")}`,
    );
  }
  if (provider) {
    await Promise.all([
      Bun.write(resolve(outdir, flightProvider), provider),
      ...serverRuntimeOutputs
        .filter((output) => output !== serverAsset)
        .map((output) => Bun.write(resolve(outdir, outputName(output.path)), output)),
    ]);
  }
  const serverEntry = resolve(outdir, "server.mjs");
  const publicPath = (url: string) => resolve(outdir, "public", url.slice(publicBase.length));
  const clientEntry = publicPath(clientUrl);
  if (!dev) await copyPublicFiles(root, outdir, publicFiles);
  await Promise.all(assets.map(({ output, url }) => Bun.write(publicPath(url), output)));
  await Bun.write(serverEntry, serverAsset);
  const revisionSource = flightDevGeneration && rsc?.revisionSource();
  return {
    serverEntry,
    clientEntry,
    clientUrl,
    ...(flightDevPrefix && { flightDevPrefix }),
    ...(revisionSource &&
      rsc && {
        flightRevisionSource: { path: rsc.entry, source: revisionSource },
        flightProviderEntry: resolve(outdir, flightProvider),
        flightProviderParcelGeneration: flightProviderParcelGeneration ?? flightDevGeneration,
      }),
    ...(refresh && { refreshBootstrap: refresh.asset.url }),
    ...(refresh && !rsc && { refreshGraph: startRefreshGraph(client, refresh.leaves) }),
    ...(refresh &&
      rsc &&
      provider &&
      flightDevGeneration && {
        flightRefreshGraph: {
          build: client,
          leaves: rsc.refreshLeaves,
          provider: (await provider.text())
            .replaceAll(`__forgeRscSsr_${flightDevGeneration}`, "__forgeRscSsr_@generation@")
            .replaceAll(
              `__forgeParcel_${flightProviderParcelGeneration ?? flightDevGeneration}`,
              "__forgeParcel_@generation@",
            )
            .replaceAll(`forge:file:${flightDevGeneration}`, "forge:file:@generation@")
            .replaceAll(`forge:action:${flightDevGeneration}`, "forge:action:@generation@"),
        },
      }),
    workspaceWatchFiles: [
      ...new Set([
        ...workspaceWatchFiles,
        ...browserMiddlewareSources,
        ...serverMiddlewareSources,
        ...middlewareManifestWatchFiles,
        ...publicEnv.files,
      ]),
    ].sort(),
    ...(inspect && {
      rustAnalysis: {
        browser: Object.fromEntries([...rustCalls.browser].sort()),
        server: Object.fromEntries([...rustCalls.server].sort()),
      },
    }),
    ...(inputs && {
      serverFunctionInputs: {
        browser: inputs.browser.snapshot(),
        server: inputs.server.snapshot(),
      },
    }),
  };
}
