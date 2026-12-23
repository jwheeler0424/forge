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
  arguments?: Node[];
  elements?: Node[];
  properties?: Node[];
  key?: Node;
  computed?: boolean;
  shorthand?: boolean;
  imported?: Node;
  local?: Node;
  source?: Node;
  specifiers?: Node[];
  importKind?: string;
  attributes?: Node[];
  declarations?: Node[];
  declaration?: Node;
  kind?: string;
  body?: Node[];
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

function containsMetaProperty(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(containsMetaProperty);
  if ("type" in value && value.type === "MetaProperty") return true;
  return Object.values(value).some(containsMetaProperty);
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
  return (file: string, id: string, source: string, css: readonly string[] = []) => {
    if (!/\.[jt]sx?$/.test(file) || !source.includes("createFileRoute") || /\beval\b/.test(source))
      return;
    let result: { contents: string; target: string; virtualContents?: string } | undefined;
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
            let names = ["component", "errorComponent", "pendingComponent", "notFoundComponent"];
            const groupingProperties = options.properties?.filter(
              ({ key }) => (key?.name ?? key?.value) === "codeSplitGroupings",
            );
            if (groupingProperties?.length) {
              if (groupingProperties.length !== 1) return;
              const grouping = groupingProperties[0];
              const value = typeof grouping?.value === "object" ? grouping.value : undefined;
              const allowed = ["loader", ...names];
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
              const groups = value.elements.map((group) =>
                group.elements!.map((item) => String(item.value)),
              );
              const flattened = groups.flat();
              if (new Set(flattened).size !== flattened.length) return;
              names =
                groups.find((group) =>
                  options.properties?.some(({ key }) =>
                    group.includes(String(key?.name ?? key?.value)),
                  ),
                ) ?? [];
            }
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
                  parent.node.declarations?.length === 1 &&
                  parent.parentPath?.node.type === "Program" &&
                  [
                    "ArrowFunctionExpression",
                    "FunctionExpression",
                    "StringLiteral",
                    "NumericLiteral",
                    "BooleanLiteral",
                    "NullLiteral",
                    "BigIntLiteral",
                  ].includes(path.node.init?.type ?? "")
                )
                  return parent.node;
              };
              const candidates = new Map<string, Node>();
              for (const { view, binding } of views) {
                if (binding.path.parentPath?.node.type === "ImportDeclaration") {
                  if (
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
              const moved = [...candidates.values()];
              if (moved.some(containsMetaProperty)) return;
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
                      node.declaration?.type === "FunctionDeclaration",
                  )
                )
                  continue;
                const exported = new Set(
                  importedAst.program.body.map((node) =>
                    node.type === "ExportDefaultDeclaration"
                      ? "default"
                      : node.declaration?.id?.name,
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
              const shared: string[] = [];
              for (const [name, candidate] of bindings) {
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
                if (candidate.constantViolations.length) return;
                shared.push(name);
              }
              const aliases = shared.map((name) => ({
                name,
                alias: scope.generateUid(`forgeShared_${name}`),
              }));
              const target = `${file}.forge-auto-route${extname(file)}`;
              if (lstatSync(target, { throwIfNoEntry: false })) return;
              const from = `./${basename(target)}`;
              const lazy = scope.generateUid("forgeLazyRouteComponent");
              const lazyFn = scope.generateUid("forgeLazyFn");
              const loadCss = scope.generateUid("forgeLoadRouteStylesheet");
              const loadView = `import(${JSON.stringify(from)})`;
              const hasComponents = views.some(({ name }) => name !== "loader");
              const load =
                css.length && hasComponents
                  ? `Promise.all([${loadView}, ${css.map((href) => `${loadCss}(${JSON.stringify(href)})`).join(", ")}]).then(([module]) => module)`
                  : loadView;
              const imports =
                `import { ${[
                  ...(hasComponents ? [`lazyRouteComponent as ${lazy}`] : []),
                  ...(views.some(({ name }) => name === "loader") ? [`lazyFn as ${lazyFn}`] : []),
                ].join(", ")} } from "${routerPackage}";` +
                (css.length && hasComponents
                  ? `\nimport { forgeLoadStylesheet as ${loadCss} } from "${autoRouteStylesId}";`
                  : "");
              const edits = [
                ...moved.map((node) => ({ ...node, text: "" })),
                ...[...deferredImports].map((node) => ({ ...node, text: "" })),
                ...views.map(({ property, view, name }) => ({
                  ...view,
                  text: `${property.shorthand ? `${name}: ` : ""}${name === "loader" ? lazyFn : lazy}(() => ${name === "loader" ? loadView : load}, ${JSON.stringify(name)})`,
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
                ...[...deferredImports].map((node) => source.slice(node.start, node.end)),
                ...moved
                  .sort((left, right) => left.start - right.start)
                  .map((node) => source.slice(node.start, node.end)),
                `export { ${views.map(({ view, name }) => `${view.name} as ${name}`).join(", ")}${componentView ? `, ${componentView.view.name} as default` : ""} };`,
              ].join("\n");
              result = { contents, target, virtualContents };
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
}
