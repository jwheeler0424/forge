import type { BuildConfig, BuildOutput, BunPlugin } from "bun";
import { createHash } from "node:crypto";
import { lstat, readdir, realpath } from "node:fs/promises";
import { createRequire } from "node:module";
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
  createRustStartAnalyzer,
  type RustServerFunctionCall,
  type StartFramework,
} from "./tanstack-start-rust.ts";
import {
  createStartCompiler,
  needsStartTransform,
  readStartSource,
  startSourceIdentity,
  type StartEnvironment,
  type StartServerFunction,
} from "./tanstack-start-compiler.ts";
import { createMiddlewareGraphResolver } from "./tanstack-start-middleware.ts";
import { claimGeneratedRouteTree, tanstackRouterPlugin } from "./tanstack-router.ts";
import { compileVueSfc } from "./tanstack-router-vue.ts";
import {
  browserStylesheetLoader,
  createTanStackFlightModules,
  flightReferenceSource,
  loadFlightParser,
  lowerFlightServerFile,
  type FlightBoundary,
} from "./tanstack-flight-modules.ts";
import { createWorkspaceSourceAdmission } from "./workspace-source-admission.ts";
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

type MiddlewareSyntax = never; // end marker read by the autoRouteStyles tests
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
const useServerSource = /["'`]use server["'`]/;
// `*.browser.*` builds such as react-dom's server.browser.js are intentionally client-safe.
const serverVariant = /(?:^|\/)(?:server\/|(?:[^/]+\.)?server\.[cm]?[jt]sx?$)/;

function isServerOnlyDependency(path: string) {
  const parts = path.replaceAll("\\", "/").split("/node_modules/").at(-1)!.split("/");
  const name = parts.splice(0, parts[0]!.startsWith("@") ? 2 : 1).join("/");
  return name === "server-only" || serverVariant.test(parts.join("/"));
}
const unsupportedSource =
  /\bcreate(?:ServerFn|ServerOnlyFn|ClientOnlyFn|IsomorphicFn)\b|(?:\bserver\b|["'`]server["'`]\s*\]?)\s*:|["'`]use server["'`]/;
const runtimeHelpers = new Map([
  ["getStartOptions", "() => window.__TSS_START_OPTIONS__"],
  ["getRouterInstance", "() => window.__TSR_ROUTER__"],
  ["getGlobalStartContext", "() => void 0"],
]);

function checkUseServer(file: string, source: string) {
  if (useServerSource.test(source)) {
    throw new Error(`Forge TanStack Start: unsupported "use server" directive in ${file}`);
  }
}

/** Start transforms are not applied inside the Flight provider graph. */
function checkFlightSource(file: string, source: string) {
  if (unsupportedSource.test(source.replace(/["'`]use server["'`]/g, ""))) {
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

function isScriptLoader(loader: string): loader is ReturnType<typeof scriptLoader> {
  return loader === "js" || loader === "jsx" || loader === "ts" || loader === "tsx";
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

type ProviderModule = { file: string; path: string };
type CompileStart = (
  file: string,
  path: string,
  source: string,
  environment: StartEnvironment,
) => Promise<string>;
const actionPackagePath = /^node_modules\/(?:@[^/]+\/)?[^/]+\//;
const startPackagePath = /[/\\]node_modules[/\\]@tanstack[/\\]/;

/** A file of a package the app links into node_modules; files that escape the package are not one. */
async function linkedPackageSource(root: string, resolvedPath: string) {
  const path = await realpath(resolvedPath).catch(() => undefined);
  if (!path) return undefined;
  for (let owner = dirname(path); dirname(owner) !== owner; owner = dirname(owner)) {
    const manifest = resolve(owner, "package.json");
    if (!(await Bun.file(manifest).exists())) continue;
    const { name } = await Bun.file(manifest).json();
    if (typeof name !== "string") continue;
    if (!/^(?:@[a-z\d_-][\w.-]*\/)?[a-z\d_-][\w.-]*$/i.test(name)) return undefined;
    const inside = relative(owner, path).replaceAll("\\", "/");
    if (inside.split("/").includes("node_modules")) return undefined;
    for (let base = root; ; base = dirname(base)) {
      const link = resolve(base, "node_modules", name);
      if (relative(link, owner) !== "" && (await realpath(link).catch(() => undefined)) === owner)
        return { file: `node_modules/${name}/${inside}`, inside, path, manifest };
      if (dirname(base) === base) return undefined;
    }
  }
  return undefined;
}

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
  inputs: ReturnType<typeof compilerInputs> | undefined,
  inspect: ((file: string, source: string, browser: boolean) => Promise<void>) | undefined,
  compileStart: CompileStart,
  isSafeScriptSource: ReturnType<typeof createStartCompiler>["safeAttributedSource"],
  actionSources: Map<string, Promise<string>>,
  react?: Awaited<ReturnType<typeof loadReactCompiler>>,
  lazyRoutes?: Map<string, string>,
  solid?: Awaited<ReturnType<typeof loadSolidCompiler>>,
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
  explicitActions?: boolean,
  development = false,
): BunPlugin {
  const host = new ForgePluginHost();
  host.register(tanstackRouterPlugin);
  let ordinaryRoutes: ReadonlyMap<string, string> | undefined;
  const vueStyles = new Map<string, { contents: string; resolveDir: string }>();
  const autoRouteModules = new Map<string, string>();
  const importedAppModules = new Set<string>();
  const flightRouterModules = new Set<string>();
  // Dependency packages are watched only once one of their files needs a Start transform.
  const packageFiles = new Map<string, Set<string>>();
  const startPackages = new Set<string>();
  const linkedResolver =
    workspaceWatchFiles &&
    createMiddlewareGraphResolver({
      root,
      runtime,
      development,
      watched: workspaceWatchFiles,
      provisional: workspaceWatchFiles,
    });
  const environment = browser ? "client" : "ssr";
  const transformStart = async (file: string, path: string, source: string) =>
    needsStartTransform(source, environment)
      ? compileStart(file, path, source, environment)
      : source;
  const loadLowered = async (
    path: string,
    source: string,
    loader?: ReturnType<typeof scriptLoader>,
  ): Promise<{
    contents: string;
    loader: ReturnType<typeof scriptLoader>;
    resolveDir: string;
  }> => {
    const compileSolid = /\.[jt]sx$/.test(path) ? solid : undefined;
    return {
      contents: compileSolid ? await compileSolid(path, source, browser) : source,
      loader: compileSolid ? (path.endsWith(".tsx") ? "ts" : "js") : (loader ?? scriptLoader(path)),
      resolveDir: dirname(path),
    };
  };
  return {
    name: "forge-native-tanstack-start",
    async setup(builder) {
      // Read per build: Bun ignores the app's own `browser` remaps and caches manifests in-process.
      const manifest = await Bun.file(resolve(root, "package.json"))
        .json()
        .catch(() => undefined);
      const remaps: Record<string, unknown> =
        browser && typeof manifest?.browser === "object" ? manifest.browser : {};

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
      if (runtime === "vue") {
        builder.onResolve({ filter: /^forge-start:vue-style:/ }, ({ path }) => {
          if (!browser || vueStyles.has(path)) return { path, namespace: "forge-start-vue-style" };
        });
        builder.onLoad({ filter: /.*/, namespace: "forge-start-vue-style" }, ({ path }) => ({
          ...(browser ? vueStyles.get(path)! : { contents: "", resolveDir: root }),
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
        if (typeof module === "string")
          return { contents: module, loader: "jsx", resolveDir: root };
        const identity = await startSourceIdentity(module.path);
        const source =
          (await actionSources.get(identity)) ??
          (module.path.endsWith(".vue")
            ? await compileVueSfc(root, module.path, {
                validateScript() {},
                stylesheet: () => undefined,
              })
            : await readStartSource(actionSources, identity));
        return loadLowered(
          module.path,
          await compileStart(module.file, module.path, source, "provider"),
        );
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
      builder.onResolve({ filter: /.*/ }, async ({ path, importer, kind }) => {
        if (!isAbsolute(importer) || /[/\\]node_modules[/\\]/.test(importer)) return;
        const packageName = /^(?:@[^/]+\/[^/]+|[^@./:#][^/:]*)(?=\/|$)/.exec(path)?.[0];
        if (linkedResolver && packageName && kind === "import-statement") {
          for (let directory = dirname(importer); ; directory = dirname(directory)) {
            const link = resolve(directory, "node_modules", packageName);
            const target = await realpath(link).catch(() => undefined);
            if (target) {
              if (relative(link, target) !== "") {
                const { resolved } = await linkedResolver.resolve(importer, path, browser);
                return { path: resolved, namespace: "file" };
              }
              break;
            }
            if (dirname(directory) === directory) break;
          }
        }
        const relativeImport = path.startsWith(".");
        let resolved: string | undefined;
        try {
          resolved = Bun.resolveSync(path, dirname(importer));
        } catch {
          // Watch the candidate so that creating it rebuilds.
          if (relativeImport && workspaceWatchFiles)
            workspaceWatchFiles.add(
              resolve(dirname(importer), /\.[cm]?[jt]sx?$/.test(path) ? path : `${path}.ts`),
            );
        }
        const local = resolved && `./${relative(root, resolved).replaceAll("\\", "/")}`;
        const key = [path, local, local?.replace(/\.[cm]?[jt]sx?$/, "")].find(
          (key) => key !== undefined && Object.hasOwn(remaps, key),
        );
        if (key === undefined) return;
        const target = remaps[key];
        if (typeof target !== "string") return;
        return {
          path: Bun.resolveSync(target.startsWith(".") ? resolve(root, target) : target, root),
        };
      });
      builder.onLoad({ filter: /.*/ }, async ({ path: resolvedPath, loader, with: attributes }) => {
        const orderedRendererPath = resolve(import.meta.dir, "../renderer/upstream-ordered.ts");
        if (
          (await realpath(resolvedPath).catch(() => resolvedPath)) ===
          (await realpath(orderedRendererPath).catch(() => orderedRendererPath))
        ) {
          return loadLowered(resolvedPath, await Bun.file(resolvedPath).text());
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
        let admitted = await admitSource?.(resolvedPath);
        if (admitSource && !admitted) {
          const linked = await linkedPackageSource(root, resolvedPath);
          if (linked) {
            if (browser && serverModule.test(linked.inside))
              throw new Error(
                `Forge TanStack Start: server-only file in the browser graph: ${linked.file}`,
              );
            admitted = { kind: "workspace", file: linked.file, path: linked.path };
            workspaceWatchFiles?.add(linked.manifest);
          }
        }
        if (admitted?.kind === "workspace") workspaceWatchFiles?.add(admitted.path);
        const path = admitted?.path ?? resolvedPath;
        const identity = await startSourceIdentity(path);
        const local = admitted?.file ?? relative(root, resolvedPath).replaceAll("\\", "/");
        const dependency = admitted
          ? admitted.kind !== "app"
          : /(?:^|[/\\])node_modules[/\\]/.test(resolvedPath);
        if (
          browser &&
          /[/\\]node_modules[/\\]/.test(resolvedPath) &&
          !startPackagePath.test(resolvedPath) &&
          isServerOnlyDependency(resolvedPath)
        ) {
          throw new Error(
            `Forge TanStack Start: Unsupported middleware path: server-only module in the browser graph: ${local}`,
          );
        }
        const loadAttributed = async () => {
          if (!scriptFile.test(path)) return undefined;
          const override = attributes?.type ?? (isScriptLoader(loader) ? undefined : loader);
          if (override === undefined) return undefined;
          if (override !== "text" && override !== "json")
            throw new Error(
              `Forge TanStack Start: unsupported script loader override ${JSON.stringify(override)} in ${local}`,
            );
          const source = await readStartSource(actionSources, identity);
          if (browser && !(await isSafeScriptSource(local, path, source)))
            throw new Error(
              `Forge TanStack Start: ${override} import would expose server code: ${local}`,
            );
          return {
            contents: source,
            loader: override === "text" ? ("text" as const) : ("json" as const),
            resolveDir: dirname(path),
          };
        };
        const compileDependency = async () => {
          const attributed = await loadAttributed();
          if (attributed) return attributed;
          if (!scriptFile.test(path) || !isScriptLoader(loader)) return undefined;
          const source = await readStartSource(actionSources, identity);
          const compiled = startPackagePath.test(path)
            ? source
            : await transformStart(local, path, source);
          const name = actionPackagePath.exec(local)?.[0];
          if (name) {
            const files = packageFiles.get(name) ?? new Set<string>();
            packageFiles.set(name, files.add(await realpath(path)));
            if (needsStartTransform(source, environment)) startPackages.add(name);
            if (startPackages.has(name)) for (const file of files) workspaceWatchFiles?.add(file);
          }
          if (compiled === source) return { contents: source, loader, resolveDir: dirname(path) };
          return loadLowered(path, compiled, loader);
        };
        if (
          dependency &&
          !(
            admitSource &&
            actionPackagePath.test(local) &&
            (!explicitActions || admitted?.kind === "workspace")
          )
        )
          return compileDependency();
        if ((admitSource && !admitted) || isAbsolute(local) || /^\.\.(?:\/|$)/.test(local)) {
          throw new Error(
            `Forge TanStack Start: native build imports a source file outside the app: ${path}`,
          );
        }
        if (browser && serverModule.test(local)) {
          throw new Error(`Forge TanStack Start: server-only file in the browser graph: ${local}`);
        }
        const attributed = await loadAttributed();
        if (attributed) return attributed;
        if (attributes?.type && !scriptFile.test(path)) return undefined;
        if (runtime === "vue" && local.endsWith(".vue")) {
          const contents = await compileVueSfc(root, path, {
            validateScript(source, file) {
              if (browser && serverModule.test(file)) {
                throw new Error(
                  `Forge TanStack Start: server-only file in the browser graph: ${file}`,
                );
              }
              checkUseServer(file, source);
            },
            stylesheet(contents, filename, index) {
              if (!browser) return;
              const specifier = `forge-start:vue-style:${index}/${local}.css`;
              vueStyles.set(specifier, { contents, resolveDir: dirname(filename) });
              return specifier;
            },
          });
          return {
            contents: await transformStart(
              local,
              path,
              (await actionSources.get(identity)) ?? contents,
            ),
            loader: "js",
            resolveDir: dirname(path),
          };
        }
        if (scriptFile.test(local) && isScriptLoader(loader)) {
          let source = await readStartSource(actionSources, identity);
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
          const original = source;
          if (explicitActions && !dependency) workspaceWatchFiles?.add(await realpath(path));
          source = await transformStart(local, path, source);
          if (dependency)
            return source === original
              ? { contents: source, loader, resolveDir: dirname(path) }
              : loadLowered(path, source, loader);
          await inspect?.(local, original, browser);
          checkUseServer(local, source);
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
          return loadLowered(path, source, loader);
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
    const message = `Forge TanStack Start (${config.target}):\n${error.errors.map((diagnostic) => String(diagnostic)).join("\n")}`;
    throw new Error(message, { cause: new AggregateError(error.errors, message) });
  }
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
          checkFlightSource(local, contents);
          if (lowered.kind === "file") {
            await linkActions(local, lowered);
            serverFiles.add(resolve(path));
          }
          return { contents: lowered.contents, loader, resolveDir: dirname(path) };
        }
        checkFlightSource(local, contents);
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
      rustCalls[browser ? "browser" : "server"].set(file, await analyze(file, source));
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
  const explicitActions = serverFunctionModules.length > 0 || serverFunctionDirectory !== undefined;
  const actionSources = new Map<string, Promise<string>>();
  const compiler = createStartCompiler({
    root,
    framework: runtime,
    rustCompiler,
    sources: actionSources,
  });
  const isSafeScriptSource: typeof compiler.safeAttributedSource = async (file, path, source) =>
    !unsupportedSource.test(source) &&
    !/\bcreateMiddleware\b/.test(source) &&
    (await compiler.safeAttributedSource(file, path, source));
  const startAssets = createStartAssets({
    root,
    prefix: clientPrefix,
    isServerModule: (local) => serverModule.test(local),
    readScriptSource: (path) => readStartSource(actionSources, path),
    isSafeScriptSource,
  });
  const serverFunctions = new Map<
    string,
    { provider: string; exportName: string; client: boolean }
  >();
  const providers = new Map<string, ProviderModule>();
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
  const register = async (
    file: string,
    path: string,
    functions: readonly StartServerFunction[],
    client: boolean,
  ) => {
    if (!functions.length) return;
    await checkActionRuntime(file, path);
    const provider = `forge-start:provider:${createHash("sha256").update(file).digest("hex")}`;
    providers.set(provider, { file, path });
    // Only functions the browser bundle references are callable over HTTP.
    for (const { id, exportName } of functions)
      serverFunctions.set(id, {
        provider,
        exportName,
        client: client || !!serverFunctions.get(id)?.client,
      });
  };
  const compileStart: CompileStart = async (file, path, source, environment) => {
    provisionalMiddlewareFiles?.add(path);
    const identity = await startSourceIdentity(path);
    let pending = actionSources.get(identity);
    if (!pending) {
      pending = Promise.resolve(source);
      actionSources.set(identity, pending);
    }
    source = await pending;
    const { code, functions } = await compiler.compile(file, path, source, environment);
    await register(file, path, functions, environment === "client");
    return code;
  };
  if (explicitActions) {
    await checkRuntime();
    const canonicalRoot = await realpath(root);
    const discovered =
      serverFunctionDirectory === undefined
        ? []
        : await discoverServerFunctionModules(root, canonicalRoot, serverFunctionDirectory);
    const seen = new Set<string>();
    const entries: { file: string; path: string; source: string }[] = [];
    for (const entry of [...serverFunctionModules, ...discovered]) {
      const path = resolve(root, entry.replaceAll("\\", "/"));
      const file = relative(root, path).replaceAll("\\", "/");
      if (
        !file.startsWith("src/") ||
        !flightSourceFile.test(file) ||
        file.split("/").includes("node_modules") ||
        seen.has(file) ||
        !(await exactStartPath(root, canonicalRoot, file)).isFile()
      ) {
        throw new Error(`Invalid or duplicate Start server function module: ${entry}`);
      }
      seen.add(file);
      await checkActionRuntime(file, path);
      const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
        await Bun.file(path).arrayBuffer(),
      );
      actionSources.set(await startSourceIdentity(path), Promise.resolve(source));
      entries.push({ file, path, source });
    }
    for (const { file, path, source } of entries) {
      const functions = await compiler.functions(file, path, source);
      if (!functions.length)
        throw new Error(`Forge TanStack Start: no createServerFn declarations in ${file}`);
      await register(file, path, functions, true);
    }
  }
  const rsc =
    flight &&
    (await prepareFlight(
      root,
      flight,
      async (file, source) =>
        needsStartTransform(source, "ssr") &&
        (await compiler.functions(file, resolve(root, file), source)).length > 0,
      clientPrefix,
      flightActionEndpoint,
      flightDevGeneration,
      !!refresh,
      flightProviderParcelGeneration,
      startAssets.plugin(false),
      envDefine(true),
    ));
  const admitSource =
    flight && rustCompiler === undefined ? undefined : await createWorkspaceSourceAdmission(root);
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
    serverFunctions.size
      ? `
    const functions = new Map([${[...serverFunctions]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(
        ([id, { provider, exportName, client }]) =>
          `[${JSON.stringify(id)}, [() => import(${JSON.stringify(provider)}), ${JSON.stringify(exportName)}, ${client}]]`,
      )
      .join(",\n")}]);
    export async function getServerFnById(id, access) {
      const entry = functions.get(id);
      if (!entry || (access?.origin !== "server" && !entry[2]))
        throw new Error("Unknown Start server function");
      return (await entry[0]())[entry[1]];
    }
  `
      : 'export function getServerFnById() { throw new Error("Forge TanStack Start: server functions are not supported"); }';
  const shared = new Map([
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
        ...shared,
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
    : shared;
  const define = (ssr: boolean) => ({
    ...envDefine(ssr),
    "process.env.NODE_ENV": '"production"',
    "process.env.TSS_ROUTER_BASEPATH": JSON.stringify(routerBasepath),
    "process.env.TSS_SERVER_FN_BASE": JSON.stringify(serverFnBase),
  });
  const publicFiles = dev ? [] : await listPublicFiles(root);
  const lazyRoutes = new Map<string, string>();
  const workspaceWatchFiles = new Set<string>();
  // A failed build returns nothing, so dev watches what was admitted before the failure.
  if (provisionalMiddlewareFiles) {
    const add = workspaceWatchFiles.add.bind(workspaceWatchFiles);
    workspaceWatchFiles.add = (file) => (provisionalMiddlewareFiles.add(file), add(file));
  }
  const browserEntryId = rsc ? "forge-flight-client" : clientEntryId;
  const buildClient = (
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
        startAssets.plugin(true, workspaceWatchFiles),
        nativePlugin(
          root,
          router,
          runtime,
          customClient
            ? shared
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
          inputs?.browser,
          inspect,
          compileStart,
          isSafeScriptSource,
          actionSources,
          react,
          lazyRoutes,
          solid,
          admitSource,
          rsc || undefined,
          ownedStyles,
          workspaceWatchFiles,
          autoComponents,
          explicitActions,
          dev,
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
  const buildServer = (artifacts?: ReturnType<typeof browserArtifacts>) =>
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
        startAssets.plugin(false, workspaceWatchFiles),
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
            ...providers,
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
            [resolverId, resolver()],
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
          inputs?.server,
          inspect,
          compileStart,
          isSafeScriptSource,
          actionSources,
          react,
          undefined,
          solid,
          admitSource,
          rsc || undefined,
          undefined,
          workspaceWatchFiles,
          undefined,
          explicitActions,
          dev,
        ),
      ],
    });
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
    const candidate = await buildClient(undefined, false, undefined, {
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
      const final = await buildClient(undefined, false, undefined, {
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
    const candidate = await buildClient(undefined, true);
    const candidateArtifacts = browserArtifacts(candidate, candidateRoutes, clientPrefix);
    const verified = await verifiedStartRouteCss(
      root,
      candidate,
      candidateRoutes,
      candidateArtifacts,
      clientPrefix,
    );
    if (verified) {
      const final = await buildClient(undefined, true, verified.plan.byRoute);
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
    client = await buildClient(cssOnly);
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
  // Provider modules can reveal more server functions, so rebuild until the resolver is complete.
  const buildCompleteServer = async () => {
    for (;;) {
      const known = serverFunctions.size;
      const result = await buildServer(artifacts);
      if (serverFunctions.size === known) return result;
    }
  };
  let server = await buildCompleteServer();
  if (
    // Assets imported only by server code must join the server's asset table.
    addImportedAssets() ||
    (!classifiedActions && rsc?.mayRenderActions) ||
    (!classifiedGlobalBuffer && rsc?.mustBufferGlobally)
  )
    server = await buildCompleteServer();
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
      ...new Set([...workspaceWatchFiles, ...publicEnv.files, resolve(root, "package.json")]),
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
