import { lstatSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, extname, resolve } from "node:path";

const routerPackage = "@tanstack/react-router";
export const autoRouteStylesId = "forge-start:auto-route-styles";

interface Node {
  type: string;
  start: number;
  end: number;
  name?: string;
  value?: string | Node;
  id?: Node;
  init?: Node;
  callee?: Node;
  expression?: Node;
  argument?: Node;
  arguments?: Node[];
  elements?: Node[];
  properties?: Node[];
  key?: Node;
  object?: Node;
  property?: Node;
  computed?: boolean;
  shorthand?: boolean;
  imported?: Node;
  exported?: Node;
  local?: Node;
  source?: Node;
  specifiers?: Node[];
  importKind?: string;
  attributes?: Node[];
  declarations?: Node[];
  declaration?: Node;
  kind?: string;
  body?: Node[];
  left?: Node;
  right?: Node;
  operator?: string;
}

interface Binding {
  path: Path;
  constantViolations: Path[];
  referencePaths: Path[];
}

interface Scope {
  getBinding(name: string): Binding | undefined;
  getProgramParent(): { bindings: Record<string, Binding>; path: Path };
  generateUid(name: string): string;
}

interface Path {
  node: Node;
  parentPath?: Path;
  scope: Scope;
  traverse(visitors: Record<string, (path: Path) => void>): void;
}

interface AutoRouteGroup {
  target: string;
  virtualContents: string;
  names: string[];
  css: string[];
  dependencies: string[];
}

export function orderedAutoRouteStyles(groups: readonly (readonly string[])[]) {
  const edges = new Map<string, Set<string>>();
  const incoming = new Map<string, number>();
  for (const group of groups) {
    for (const href of group) {
      if (!edges.has(href)) edges.set(href, new Set());
      if (!incoming.has(href)) incoming.set(href, 0);
    }
    for (let index = 1; index < group.length; index++) {
      const previous = group[index - 1]!;
      const next = group[index]!;
      if (previous === next || edges.get(previous)!.has(next)) continue;
      edges.get(previous)!.add(next);
      incoming.set(next, incoming.get(next)! + 1);
    }
  }
  const order: string[] = [];
  while (order.length < incoming.size) {
    const next = [...incoming]
      .filter(([href, count]) => count === 0 && !order.includes(href))
      .map(([href]) => href)
      .sort()[0];
    if (!next) return;
    order.push(next);
    for (const href of edges.get(next)!) incoming.set(href, incoming.get(href)! - 1);
  }
  return order;
}

function containsMetaProperty(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(containsMetaProperty);
  if ("type" in value && value.type === "MetaProperty") return true;
  return Object.values(value).some(containsMetaProperty);
}

function isPrivateLiteral(node: Node | undefined): boolean {
  return (
    ["StringLiteral", "NumericLiteral", "BooleanLiteral", "NullLiteral", "BigIntLiteral"].includes(
      node?.type ?? "",
    ) ||
    (node?.type === "UnaryExpression" &&
      ((["+", "-"].includes(node.operator ?? "") && node.argument?.type === "NumericLiteral") ||
        (node.operator === "-" && node.argument?.type === "BigIntLiteral")))
  );
}

export function ordinaryGeneratedRoutes(tree: string) {
  const ids = /^export const forgeRoutes = (\[.*\]);$/m.exec(tree)?.[1];
  const routes = new Map<string, string>();
  if (!ids) return routes;
  const routeIds = JSON.parse(ids) as string[];
  for (const [, index, file] of tree.matchAll(
    /^import \{ Route as route(\d+) \} from (".*");$/gm,
  )) {
    const id = routeIds[Number(index)];
    const updates = [...tree.matchAll(new RegExp(`^route${index}\\.(update|lazy)\\(.*$`, "gm"))];
    if (
      id &&
      updates.length === 1 &&
      updates[0]?.[1] === "update" &&
      !updates[0][0].includes("lazyFn(")
    ) {
      routes.set(resolve(JSON.parse(file!)), id);
    }
  }
  return routes;
}

/**
 * Start build handoff: register every group's target and virtualContents in
 * autoRouteModules. Analyze each target separately in browserArtifacts; verify
 * every group is non-eager, then pass their ordered CSS lists back in group order
 * for the final build and reverify each group. Union the groups' preloads and CSS
 * in order for the route manifest. dependencies lists direct virtual-module import
 * specifiers, not transitive assets. The top-level target and virtualContents alias
 * the first group for existing single-group consumers.
 */
export function importedRouteComponent(root: string, capabilities?: { local?: boolean }) {
  const app = createRequire(resolve(root, "package.json"));
  const start = createRequire(app.resolve("@tanstack/react-start/package.json"));
  const utils = createRequire(start.resolve("@tanstack/router-utils"));
  const { parse } = utils("@babel/parser") as {
    parse(source: string, options: { sourceType: "module"; plugins: string[] }): unknown;
  };
  const dce = createRequire(utils.resolve("babel-dead-code-elimination"));
  const { default: traverse } = dce("@babel/traverse") as {
    default(ast: unknown, visitors: Record<string, (path: Path) => void>): void;
  };
  const transformGroup = (
    file: string,
    id: string,
    source: string,
    css: readonly string[],
    groupIndex?: number,
    targetIndex = 0,
    orderedCss = false,
  ) => {
    if (!/\.[jt]sx?$/.test(file) || !source.includes("createFileRoute") || /\beval\b/.test(source))
      return;
    let result: { contents: string; group: AutoRouteGroup; groupIndices: number[] } | undefined;
    try {
      traverse(
        parse(source, {
          sourceType: "module",
          plugins: [
            ...(/\.tsx?$/.test(file) ? ["typescript"] : []),
            ...(/\.[jt]sx$/.test(file) ? ["jsx"] : []),
          ],
        }),
        {
          VariableDeclarator({ node, parentPath, scope }) {
            if (
              node.id?.type !== "Identifier" ||
              node.id.name !== "Route" ||
              parentPath?.parentPath?.node.type !== "ExportNamedDeclaration" ||
              parentPath.parentPath.parentPath?.node.type !== "Program"
            )
              return;
            const call = node.init;
            const factory = call?.callee;
            const identifier = factory?.callee;
            if (
              call?.type !== "CallExpression" ||
              factory?.type !== "CallExpression" ||
              identifier?.type !== "Identifier" ||
              factory.arguments?.length !== 1 ||
              factory.arguments[0]?.type !== "StringLiteral" ||
              factory.arguments[0].value !== id
            )
              return;
            const factoryBinding = scope.getBinding(identifier.name!);
            const factoryImport = factoryBinding?.path.node;
            const factoryDeclaration = factoryBinding?.path.parentPath?.node;
            if (
              !factoryBinding ||
              factoryBinding.constantViolations.length ||
              factoryImport?.type !== "ImportSpecifier" ||
              factoryImport.imported?.name !== "createFileRoute" ||
              factoryImport.importKind === "type" ||
              factoryDeclaration?.source?.value !== routerPackage ||
              factoryDeclaration.importKind === "type"
            )
              return;
            const options = call.arguments?.[0];
            if (
              call.arguments?.length !== 1 ||
              options?.type !== "ObjectExpression" ||
              options.properties?.some(
                (property) => property.computed || property.type === "SpreadElement",
              )
            )
              return;
            const allowedNames = [
              "component",
              "errorComponent",
              "pendingComponent",
              "notFoundComponent",
            ];
            let groups = [["component"], ["errorComponent"], ["notFoundComponent"]];
            const groupingProperties = options.properties?.filter(
              ({ key }) => (key?.name ?? key?.value) === "codeSplitGroupings",
            );
            if (groupingProperties?.length) {
              if (groupingProperties.length !== 1) return;
              const grouping = groupingProperties[0];
              const value = typeof grouping?.value === "object" ? grouping.value : undefined;
              const allowed = ["loader", ...allowedNames];
              if (
                grouping?.type !== "ObjectProperty" ||
                value?.type !== "ArrayExpression" ||
                !value.elements?.every(
                  (group) =>
                    group?.type === "ArrayExpression" &&
                    group.elements?.every(
                      (item) =>
                        item?.type === "StringLiteral" && allowed.includes(String(item.value)),
                    ),
                )
              )
                return;
              groups = value.elements.map((group) =>
                group.elements!.map((item) => String(item.value)),
              );
              const flattened = groups.flat();
              if (new Set(flattened).size !== flattened.length) return;
            }
            const groupIndices = groups.flatMap((group, index) =>
              options.properties?.some(({ key }) => group.includes(String(key?.name ?? key?.value)))
                ? [index]
                : [],
            );
            const names = groups[groupIndex ?? groupIndices[0] ?? -1] ?? [];
            const properties =
              options.properties?.filter(({ key }) =>
                names.includes(String(key?.name ?? key?.value)),
              ) ?? [];
            if (
              names.some(
                (name) =>
                  properties.filter(({ key }) => (key?.name ?? key?.value) === name).length > 1,
              )
            )
              return;
            const views = properties.flatMap((property) => {
              const view = typeof property.value === "object" ? property.value : undefined;
              if (property.type !== "ObjectProperty" || view?.type !== "Identifier") return [];
              const binding = scope.getBinding(view.name!);
              if (!binding) return [];
              return [
                {
                  property,
                  view,
                  binding,
                  name: String(property.key?.name ?? property.key?.value),
                },
              ];
            });
            if (groupingProperties?.length && views.length !== properties.length) return;
            if (views.length) {
              if (!capabilities?.local) return;
              const program = scope.getProgramParent();
              if (
                program.path.node.body?.some((node) =>
                  [
                    "TSEnumDeclaration",
                    "TSModuleDeclaration",
                    "TSImportEqualsDeclaration",
                  ].includes(node.declaration?.type ?? node.type),
                ) ||
                (targetIndex === 0 &&
                  program.bindings.Route?.referencePaths.some((reference) => {
                    if (reference.node === parentPath?.parentPath?.node) return false;
                    const member = reference.parentPath?.node;
                    const call = reference.parentPath?.parentPath?.node;
                    return !(
                      member?.type === "MemberExpression" &&
                      member.object === reference.node &&
                      !member.computed &&
                      [
                        "useMatch",
                        "useRouteContext",
                        "useSearch",
                        "useParams",
                        "useLoaderDeps",
                        "useLoaderData",
                        "useNavigate",
                      ].includes(member.property?.name ?? "") &&
                      call?.type === "CallExpression" &&
                      call.callee === member
                    );
                  }))
              )
                return;
              const bindings = Object.entries(program.bindings);
              const statement = (candidate: Binding) => {
                const path = candidate.path;
                if (
                  path.node.type === "FunctionDeclaration" &&
                  path.parentPath?.node.type === "Program"
                )
                  return path.node;
                const parent = path.parentPath;
                if (
                  path.node.type === "VariableDeclarator" &&
                  path.node.id?.type === "Identifier" &&
                  parent?.node.type === "VariableDeclaration" &&
                  parent.node.kind === "const" &&
                  parent.parentPath?.node.type === "Program" &&
                  parent.node.declarations?.every(
                    (declaration) =>
                      declaration.id?.type === "Identifier" &&
                      (["ArrowFunctionExpression", "FunctionExpression"].includes(
                        declaration.init?.type ?? "",
                      ) ||
                        isPrivateLiteral(declaration.init) ||
                        (declaration.init?.type === "ArrayExpression" &&
                          declaration.init.elements?.every(isPrivateLiteral)) ||
                        (declaration.init?.type === "ObjectExpression" &&
                          declaration.init.properties?.every(
                            (property) =>
                              property?.type === "ObjectProperty" &&
                              !property.computed &&
                              !property.shorthand &&
                              ["Identifier", "StringLiteral"].includes(property.key?.type ?? "") &&
                              (property.key?.name ?? property.key?.value) !== "__proto__" &&
                              typeof property.value !== "string" &&
                              isPrivateLiteral(property.value),
                          ))),
                  )
                )
                  return parent.node;
              };
              const candidates = new Map<string, Node>();
              for (const { view, binding, name } of views) {
                if (binding.path.parentPath?.node.type === "ImportDeclaration") {
                  if (
                    name !== "loader" ||
                    binding.constantViolations.length ||
                    binding.path.node.importKind === "type" ||
                    !["ImportSpecifier", "ImportDefaultSpecifier"].includes(binding.path.node.type)
                  )
                    return;
                  continue;
                }
                const componentStatement = statement(binding);
                if (
                  !componentStatement ||
                  binding.constantViolations.length ||
                  (binding.path.node.type === "VariableDeclarator" &&
                    !["ArrowFunctionExpression", "FunctionExpression"].includes(
                      binding.path.node.init?.type ?? "",
                    )) ||
                  (binding.path.node.type === "VariableDeclarator" &&
                    componentStatement.start > view.start)
                )
                  return;
                candidates.set(view.name!, componentStatement);
              }
              const inside = (node: Node, container: Node) =>
                node.start >= container.start && node.end <= container.end;
              let changed = true;
              while (changed) {
                changed = false;
                for (const [name, candidate] of bindings) {
                  if (candidates.has(name) || candidate.constantViolations.length) continue;
                  const node = statement(candidate);
                  if (
                    node &&
                    candidate.referencePaths.some((reference) =>
                      [...candidates.values()].some((container) =>
                        inside(reference.node, container),
                      ),
                    )
                  ) {
                    candidates.set(name, node);
                    changed = true;
                  }
                }
              }
              changed = true;
              while (changed) {
                changed = false;
                for (const [name, node] of candidates) {
                  const candidate = program.bindings[name]!;
                  if (
                    (node.type === "VariableDeclaration" &&
                      node.declarations?.some(
                        (declaration) =>
                          !declaration.id?.name || candidates.get(declaration.id.name) !== node,
                      )) ||
                    candidate.referencePaths.some(
                      (reference) =>
                        !views.some(({ view }) => reference.node === view) &&
                        ![...candidates.values()].some((container) =>
                          inside(reference.node, container),
                        ),
                    )
                  ) {
                    if (views.some(({ view }) => view.name === name)) return;
                    candidates.delete(name);
                    changed = true;
                  }
                }
              }
              const moved = [...new Set(candidates.values())];
              if (moved.some(containsMetaProperty)) return;
              if (
                views.some(
                  ({ binding, name }) =>
                    name !== "loader" &&
                    binding.referencePaths.some((reference) =>
                      moved.some((container) => inside(reference.node, container)),
                    ),
                )
              )
                return;
              let unsafeIdentity = false;
              const identityVisitors = {
                CallExpression({ node }: Path) {
                  if (node.callee?.type === "Import") unsafeIdentity = true;
                },
                ImportExpression() {
                  unsafeIdentity = true;
                },
                MemberExpression({ node }: Path) {
                  if (
                    (node.computed &&
                      node.property?.type !== "StringLiteral" &&
                      node.property?.type !== "NumericLiteral") ||
                    (node.computed ? node.property?.value : node.property?.name) === "constructor"
                  )
                    unsafeIdentity = true;
                },
                OptionalMemberExpression({ node }: Path) {
                  if (
                    (node.computed &&
                      node.property?.type !== "StringLiteral" &&
                      node.property?.type !== "NumericLiteral") ||
                    (node.computed ? node.property?.value : node.property?.name) === "constructor"
                  )
                    unsafeIdentity = true;
                },
                ObjectProperty({ node, parentPath }: Path) {
                  if (
                    parentPath?.node.type === "ObjectPattern" &&
                    ((node.computed &&
                      node.key?.type !== "StringLiteral" &&
                      node.key?.type !== "NumericLiteral") ||
                      (node.computed ? node.key?.value : (node.key?.name ?? node.key?.value)) ===
                        "constructor")
                  )
                    unsafeIdentity = true;
                },
              };
              const safeGlobals = new Set([
                "undefined",
                "NaN",
                "Infinity",
                "String",
                "Number",
                "Boolean",
                "BigInt",
                "Symbol",
                "Array",
                "Math",
                "JSON",
                "Promise",
                "Error",
                "TypeError",
              ]);
              const checkLocalIdentity = (binding: Binding) => {
                binding.path.traverse({
                  ...identityVisitors,
                  ReferencedIdentifier(path) {
                    let child = path;
                    for (let parent = path.parentPath; parent; parent = parent.parentPath) {
                      if (
                        [
                          "TSTypeAnnotation",
                          "TSTypeParameterDeclaration",
                          "TSTypeParameterInstantiation",
                          "TSInterfaceDeclaration",
                          "TSTypeAliasDeclaration",
                        ].includes(parent.node.type)
                      )
                        return;
                      if (
                        ["TSAsExpression", "TSSatisfiesExpression", "TSTypeAssertion"].includes(
                          parent.node.type,
                        ) &&
                        parent.node.expression !== child.node
                      )
                        return;
                      child = parent;
                    }
                    const name = path.node.name;
                    if (!name || safeGlobals.has(name) || path.scope.getBinding(name)) return;
                    const member = path.parentPath?.node;
                    const use = path.parentPath?.parentPath?.node;
                    if (
                      name === "document" &&
                      member?.type === "UnaryExpression" &&
                      member.operator === "typeof"
                    )
                      return;
                    if (
                      name === "globalThis" &&
                      member?.type === "MemberExpression" &&
                      member.object === path.node &&
                      !member.computed &&
                      member.property?.type === "Identifier"
                    ) {
                      if (
                        use?.type === "AssignmentExpression" &&
                        use.operator === "=" &&
                        use.left === member
                      )
                        return;
                      const addition = path.parentPath?.parentPath?.parentPath?.node;
                      const assignment = path.parentPath?.parentPath?.parentPath?.parentPath?.node;
                      if (
                        use?.type === "LogicalExpression" &&
                        use.operator === "??" &&
                        use.left === member &&
                        use.right?.type === "NumericLiteral" &&
                        addition?.type === "BinaryExpression" &&
                        addition.operator === "+" &&
                        addition.left === use &&
                        addition.right?.type === "NumericLiteral" &&
                        assignment?.type === "AssignmentExpression" &&
                        assignment.operator === "=" &&
                        assignment.right === addition &&
                        assignment.left?.type === "MemberExpression" &&
                        assignment.left.object?.name === "globalThis" &&
                        !assignment.left.computed &&
                        assignment.left.property?.name === member.property.name
                      )
                        return;
                    }
                    unsafeIdentity = true;
                  },
                });
              };
              for (const name of candidates.keys()) checkLocalIdentity(program.bindings[name]!);
              if (unsafeIdentity) return;
              const visited = new Set<string>();
              const independent = (dependency: string, importer: string): boolean => {
                if (!dependency.startsWith("./") && !dependency.startsWith("../")) return false;
                if (/\.(?:css|json)$/.test(dependency)) return true;
                const base = resolve(dirname(importer), dependency);
                const paths = [
                  base,
                  ...[".ts", ".tsx", ".js", ".jsx"].map((suffix) => base + suffix),
                  ...["index.ts", "index.tsx", "index.js", "index.jsx"].map((name) =>
                    resolve(base, name),
                  ),
                ];
                if (paths.includes(resolve(file))) return false;
                const existing = paths.filter((path) => lstatSync(path, { throwIfNoEntry: false }));
                if (existing.length !== 1 || !lstatSync(existing[0]!).isFile()) return false;
                const path = existing[0]!;
                if (!/\.[jt]sx?$/.test(path)) return false;
                if (visited.has(path)) return true;
                visited.add(path);
                const ast = parse(readFileSync(path, "utf8"), {
                  sourceType: "module",
                  plugins: [
                    ...(/\.tsx?$/.test(path) ? ["typescript"] : []),
                    ...(/\.[jt]sx$/.test(path) ? ["jsx"] : []),
                  ],
                });
                let safe = true;
                traverse(ast, {
                  ...identityVisitors,
                  TSImportEqualsDeclaration() {
                    safe = false;
                  },
                  ImportDeclaration({ node }) {
                    if (
                      typeof node.source?.value !== "string" ||
                      !independent(node.source.value, path)
                    )
                      safe = false;
                  },
                  ExportNamedDeclaration({ node }) {
                    if (
                      typeof node.source?.value === "string" &&
                      !independent(node.source.value, path)
                    )
                      safe = false;
                  },
                  ExportAllDeclaration({ node }) {
                    if (
                      typeof node.source?.value !== "string" ||
                      !independent(node.source.value, path)
                    )
                      safe = false;
                  },
                  CallExpression({ node }) {
                    if (
                      node.callee?.type === "Import" ||
                      (node.callee?.type === "Identifier" &&
                        ["require", "eval"].includes(node.callee.name ?? ""))
                    )
                      safe = false;
                  },
                  ImportExpression() {
                    safe = false;
                  },
                  ReferencedIdentifier(path) {
                    const name = path.node.name;
                    if (
                      name &&
                      !["undefined", "NaN", "Infinity"].includes(name) &&
                      !path.scope.getBinding(name)
                    )
                      safe = false;
                  },
                });
                return safe && !unsafeIdentity;
              };
              const dependencies = new Set(
                bindings
                  .filter(([, binding]) =>
                    binding.referencePaths.some((reference) =>
                      moved.some((container) => inside(reference.node, container)),
                    ),
                  )
                  .map(([name]) => name),
              );
              for (const name of dependencies) {
                if (name === "Route") continue;
                const binding = program.bindings[name]!;
                const declaration = binding.path.parentPath?.node;
                if (declaration?.type === "ImportDeclaration") {
                  const specifier = declaration.source?.value;
                  if (
                    typeof specifier !== "string" ||
                    (specifier !== "react" &&
                      (specifier === routerPackage
                        ? binding.path.node.imported?.name !== "Outlet"
                        : !independent(specifier, file)))
                  )
                    return;
                  continue;
                }
                checkLocalIdentity(binding);
                if (unsafeIdentity) return;
                binding.path.traverse({
                  ReferencedIdentifier(path) {
                    const identifier = path.node.name;
                    if (
                      identifier &&
                      program.bindings[identifier] &&
                      path.scope.getBinding(identifier) === program.bindings[identifier]
                    )
                      dependencies.add(identifier);
                  },
                });
              }
              if (
                program.path.node.body?.some(
                  (node) =>
                    node.type === "ImportDeclaration" &&
                    (node.importKind === "type" ||
                      node.specifiers?.some((specifier) => specifier.importKind === "type")),
                )
              )
                return;
              let moduleGlobal = false;
              for (const name of candidates.keys()) {
                program.bindings[name]!.path.traverse({
                  ReferencedIdentifier(path) {
                    const identifier = path.node.name;
                    if (
                      identifier &&
                      ["module", "exports", "require", "__filename", "__dirname"].includes(
                        identifier,
                      ) &&
                      !path.scope.getBinding(identifier)
                    )
                      moduleGlobal = true;
                  },
                });
              }
              if (moduleGlobal) return;
              const deferredImports = new Set<Node>();
              for (const { binding } of views) {
                const declaration = binding.path.parentPath?.node;
                const specifier = declaration?.source?.value;
                if (
                  declaration?.type !== "ImportDeclaration" ||
                  typeof specifier !== "string" ||
                  (!specifier.startsWith("./") && !specifier.startsWith("../")) ||
                  declaration.importKind === "type" ||
                  declaration.attributes?.length ||
                  !declaration.specifiers?.length ||
                  declaration.specifiers.some((item) => {
                    const imported = item.local?.name && program.bindings[item.local.name];
                    return (
                      !imported ||
                      item.importKind === "type" ||
                      !["ImportSpecifier", "ImportDefaultSpecifier"].includes(item.type) ||
                      imported.constantViolations.length > 0 ||
                      imported.referencePaths.some(
                        (reference) => !views.some(({ view }) => reference.node === view),
                      ) ||
                      !views.some(({ binding: viewBinding }) => viewBinding === imported)
                    );
                  })
                )
                  continue;
                const base = resolve(dirname(file), specifier);
                const paths = [
                  base,
                  ...[".ts", ".tsx", ".js", ".jsx"].map((suffix) => base + suffix),
                ].filter((path) => lstatSync(path, { throwIfNoEntry: false }));
                if (paths.length !== 1 || !lstatSync(paths[0]!).isFile()) continue;
                const importedFile = paths[0]!;
                if (!/\.[jt]sx?$/.test(importedFile)) continue;
                const importedAst = parse(readFileSync(importedFile, "utf8"), {
                  sourceType: "module",
                  plugins: [
                    ...(/\.tsx?$/.test(importedFile) ? ["typescript"] : []),
                    ...(/\.[jt]sx$/.test(importedFile) ? ["jsx"] : []),
                  ],
                }) as { program: { body: Node[]; directives?: unknown[] } };
                if (
                  importedAst.program.directives?.length ||
                  !importedAst.program.body.every(
                    (node) =>
                      ["ExportNamedDeclaration", "ExportDefaultDeclaration"].includes(node.type) &&
                      (node.declaration?.type === "FunctionDeclaration" ||
                        (node.type === "ExportNamedDeclaration" &&
                          node.declaration?.type === "VariableDeclaration" &&
                          node.declaration.kind === "const" &&
                          node.declaration.declarations?.length &&
                          node.declaration.declarations.every(
                            (item) =>
                              item.id?.type === "Identifier" &&
                              ["ArrowFunctionExpression", "FunctionExpression"].includes(
                                item.init?.type ?? "",
                              ),
                          ))),
                  )
                )
                  continue;
                const exported = new Set(
                  importedAst.program.body.flatMap((node) =>
                    node.type === "ExportDefaultDeclaration"
                      ? ["default"]
                      : node.declaration?.type === "VariableDeclaration"
                        ? node.declaration.declarations!.map((item) => item.id?.name)
                        : [node.declaration?.id?.name],
                  ),
                );
                if (
                  declaration.specifiers.some(
                    (item) =>
                      !exported.has(
                        item.type === "ImportDefaultSpecifier"
                          ? "default"
                          : String(item.imported?.name ?? item.imported?.value),
                      ),
                  )
                )
                  continue;
                deferredImports.add(declaration);
              }
              const orderedDeferredImports = [...deferredImports].sort(
                (left, right) => left.start - right.start,
              );
              const shared: string[] = [];
              for (const [name, candidate] of bindings) {
                if (
                  !candidates.has(name) &&
                  candidate.constantViolations.some((violation) =>
                    moved.some((container) => inside(violation.node, container)),
                  )
                )
                  return;
                if (
                  candidates.has(name) ||
                  (candidate.path.parentPath &&
                    deferredImports.has(candidate.path.parentPath.node)) ||
                  (!views.some(
                    ({ view, binding }) => view.name === name && binding === candidate,
                  ) &&
                    !candidate.referencePaths.some((reference) =>
                      moved.some((container) => inside(reference.node, container)),
                    ))
                )
                  continue;
                shared.push(name);
              }
              const exportedNames = new Set(
                program.path.node.body?.flatMap((node) =>
                  node.type === "ExportNamedDeclaration"
                    ? (node.specifiers ?? []).map((specifier) =>
                        String(specifier.exported?.name ?? specifier.exported?.value),
                      )
                    : [],
                ),
              );
              const aliases = shared.map((name) => {
                let alias: string;
                do {
                  alias = scope.generateUid(
                    `forgeShared_${targetIndex ? `${targetIndex}_` : ""}${name}`,
                  );
                } while (exportedNames.has(alias));
                return { name, alias };
              });
              const target = resolve(
                dirname(file),
                `.${basename(file)}.forge-auto-route${targetIndex ? `-${targetIndex}` : ""}${extname(file)}`,
              );
              if (lstatSync(target, { throwIfNoEntry: false })) return;
              const from = `./${basename(target)}`;
              const lazy = scope.generateUid("forgeLazyRouteComponent");
              const lazyFn = scope.generateUid("forgeLazyFn");
              const loadCss = scope.generateUid("forgeLoadRouteStylesheet");
              const wrap = scope.generateUid("forgeWrapRouteComponent");
              const createElement = scope.generateUid("forgeCreateElement");
              const insertionEffect = scope.generateUid("forgeUseInsertionEffect");
              const loadView = `import(${JSON.stringify(from)})`;
              const hasComponents = views.some(({ name }) => name !== "loader");
              const load =
                css.length && hasComponents
                  ? `Promise.all([${loadView}, ${css.map((href) => `${loadCss}(${JSON.stringify(href)}${orderedCss ? `, ${JSON.stringify(id)}` : ""})`).join(", ")}]).then(([module]) => module)`
                  : loadView;
              const imports =
                `import { ${[
                  ...(hasComponents ? [`lazyRouteComponent as ${lazy}`] : []),
                  ...(views.some(({ name }) => name === "loader") ? [`lazyFn as ${lazyFn}`] : []),
                ].join(", ")} } from "${routerPackage}";` +
                (css.length && hasComponents
                  ? `\nimport { ${orderedCss ? "forgePrefetchStylesheet" : "forgeLoadStylesheet"} as ${loadCss}${orderedCss ? `, forgeWrapRouteComponent as ${wrap}` : ""} } from "${autoRouteStylesId}";`
                  : "") +
                (orderedCss && css.length && hasComponents
                  ? `\nimport { createElement as ${createElement}, useInsertionEffect as ${insertionEffect} } from "react";`
                  : "");
              const edits = [
                ...moved.map((node) => ({ ...node, text: "" })),
                ...orderedDeferredImports.map((node) => ({
                  ...node,
                  text: "",
                })),
                ...views.map(({ property, view, name }) => ({
                  ...view,
                  text: `${property.shorthand ? `${name}: ` : ""}${orderedCss && css.length && name !== "loader" ? `${wrap}(` : ""}${name === "loader" ? lazyFn : lazy}(() => ${name === "loader" ? loadView : load}, ${JSON.stringify(name)})${orderedCss && css.length && name !== "loader" ? `, ${JSON.stringify(css)}, ${createElement}, ${insertionEffect})` : ""}`,
                })),
              ].sort((left, right) => right.start - left.start);
              const contents =
                edits.reduce(
                  (text, edit) => text.slice(0, edit.start) + edit.text + text.slice(edit.end),
                  source,
                ) +
                "\n" +
                imports +
                (aliases.length
                  ? `\nexport { ${aliases.map(({ name, alias }) => `${name} as ${alias}`).join(", ")} };`
                  : "");
              const sharedImport = aliases.length
                ? `import { ${aliases.map(({ name, alias }) => `${alias} as ${name}`).join(", ")} } from ${JSON.stringify(`./${basename(file)}`)};`
                : "";
              const componentView = views.find(({ name }) => name === "component");
              const virtualContents = [
                sharedImport,
                ...orderedDeferredImports.map((node) => source.slice(node.start, node.end)),
                ...moved
                  .sort((left, right) => left.start - right.start)
                  .map((node) => source.slice(node.start, node.end)),
                `export { ${views.map(({ view, name }) => `${view.name} as ${name}`).join(", ")}${componentView ? `, ${componentView.view.name} as default` : ""} };`,
              ].join("\n");
              result = {
                contents,
                group: {
                  target,
                  virtualContents,
                  names: views.map(({ name }) => name),
                  css: hasComponents ? [...css] : [],
                  dependencies: [
                    ...(aliases.length ? [`./${basename(file)}`] : []),
                    ...orderedDeferredImports.map((node) => String(node.source!.value)),
                  ],
                },
                groupIndices,
              };
              return;
            }
          },
        },
      );
    } catch {
      return;
    }
    return result;
  };
  return (
    file: string,
    id: string,
    source: string,
    css: readonly string[] | readonly (readonly string[])[] = [],
  ) => {
    const groupCss = (index: number): readonly string[] =>
      Array.isArray(css[0])
        ? ((css as readonly (readonly string[])[])[index] ?? [])
        : (css as readonly string[]);
    const orderedCss = Array.isArray(css[0]);
    const first = transformGroup(file, id, source, groupCss(0), undefined, 0, orderedCss);
    if (!first) return;
    const groups = [first.group];
    let contents = first.contents;
    for (const index of first.groupIndices.slice(1)) {
      const next = transformGroup(
        file,
        id,
        contents,
        groupCss(groups.length),
        index,
        groups.length,
        orderedCss,
      );
      if (!next) return;
      contents = next.contents;
      groups.push(next.group);
    }
    return {
      contents,
      target: first.group.target,
      virtualContents: first.group.virtualContents,
      groups,
    };
  };
}
