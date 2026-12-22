import { lstatSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, extname, isAbsolute, relative, resolve } from "node:path";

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
  properties?: Node[];
  key?: Node;
  computed?: boolean;
  shorthand?: boolean;
  imported?: Node;
  source?: Node;
  specifiers?: Node[];
  importKind?: string;
  attributes?: Node[];
  declarations?: Node[];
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
  const canonicalRoot = realpathSync(root);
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
            const components = options.properties?.filter(
              ({ key }) => (key?.name ?? key?.value) === "component",
            );
            const component = components?.[0];
            const view = typeof component?.value === "object" ? component.value : undefined;
            if (
              components?.length !== 1 ||
              component?.type !== "ObjectProperty" ||
              view?.type !== "Identifier"
            )
              return;
            const binding = scope.getBinding(view.name!);
            const specifier = binding?.path.node;
            const declaration = binding?.path.parentPath?.node;
            if (binding && declaration?.type !== "ImportDeclaration") {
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
              const inside = (node: Node, container: Node) =>
                node.start >= container.start && node.end <= container.end;
              const candidates = new Map<string, Node>([[view.name!, componentStatement]]);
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
                        reference.node !== view &&
                        ![...candidates.values()].some((container) =>
                          inside(reference.node, container),
                        ),
                    )
                  ) {
                    if (node === componentStatement) return;
                    candidates.delete(name);
                    changed = true;
                  }
                }
              }
              const moved = [...candidates.values()];
              if (moved.some(containsMetaProperty)) return;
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
              const shared: string[] = [];
              for (const [name, candidate] of bindings) {
                if (
                  candidates.has(name) ||
                  candidate.path.parentPath?.node.type === "ImportDeclaration" ||
                  !candidate.referencePaths.some((reference) =>
                    moved.some((container) => inside(reference.node, container)),
                  )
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
              const loadCss = scope.generateUid("forgeLoadRouteStylesheet");
              const loadView = `import(${JSON.stringify(from)})`;
              const load = css.length
                ? `Promise.all([${loadView}, ${css.map((href) => `${loadCss}(${JSON.stringify(href)})`).join(", ")}]).then(([module]) => module)`
                : loadView;
              const imports =
                `import { lazyRouteComponent as ${lazy} } from "${routerPackage}";` +
                (css.length
                  ? `\nimport { forgeLoadStylesheet as ${loadCss} } from "${autoRouteStylesId}";`
                  : "");
              const edits = [
                ...moved.map((node) => ({ ...node, text: "" })),
                {
                  ...view,
                  text: `${component.shorthand ? "component: " : ""}${lazy}(() => ${load}, "default")`,
                },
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
              const originalImports = (program.path.node.body ?? [])
                .filter((node) => node.type === "ImportDeclaration")
                .map((node) => source.slice(node.start, node.end));
              const sharedImport = aliases.length
                ? `import { ${aliases.map(({ name, alias }) => `${alias} as ${name}`).join(", ")} } from ${JSON.stringify(`./${basename(file)}`)};`
                : "";
              const virtualContents = [
                ...originalImports,
                sharedImport,
                ...moved
                  .sort((left, right) => left.start - right.start)
                  .map((node) => source.slice(node.start, node.end)),
                `export { ${view.name} as default };`,
              ].join("\n");
              result = { contents, target, virtualContents };
              return;
            }
            if (
              !binding ||
              binding.constantViolations.length ||
              binding.referencePaths.length !== 1 ||
              binding.referencePaths[0]?.node !== view ||
              declaration?.type !== "ImportDeclaration" ||
              declaration.specifiers?.length !== 1 ||
              declaration.importKind === "type" ||
              declaration.attributes?.length ||
              specifier?.importKind === "type"
            )
              return;
            const exported =
              specifier?.type === "ImportDefaultSpecifier"
                ? "default"
                : specifier?.type === "ImportSpecifier"
                  ? (specifier.imported?.name ?? specifier.imported?.value)
                  : undefined;
            const from = declaration.source?.value;
            if (
              typeof exported !== "string" ||
              !exported ||
              typeof from !== "string" ||
              !/^\.\.?\//.test(from) ||
              /[?#\\]/.test(from)
            )
              return;
            const target = Bun.resolveSync(from, dirname(file));
            const local = relative(canonicalRoot, realpathSync(target));
            if (
              !local ||
              isAbsolute(local) ||
              /^(?:\.\.(?:[/\\]|$))/.test(local) ||
              /(?:^|[/\\])node_modules(?:[/\\]|$)/i.test(local) ||
              !/\.[jt]sx?$/.test(target) ||
              target === file
            )
              return;

            const lazy = scope.generateUid("forgeLazyRouteComponent");
            const loadCss = scope.generateUid("forgeLoadRouteStylesheet");
            const loadView = `import(${JSON.stringify(from)})`;
            const imports =
              `import { lazyRouteComponent as ${lazy} } from "${routerPackage}";` +
              (css.length
                ? `\nimport { forgeLoadStylesheet as ${loadCss} } from "${autoRouteStylesId}";`
                : "");
            const load = css.length
              ? `Promise.all([${loadView}, ${css.map((href) => `${loadCss}(${JSON.stringify(href)})`).join(", ")}]).then(([module]) => module)`
              : loadView;
            const edits = [
              { ...declaration, text: imports },
              {
                ...view,
                text: `${component.shorthand ? "component: " : ""}${lazy}(() => ${load}, ${JSON.stringify(exported)})`,
              },
            ].sort((left, right) => right.start - left.start);
            const contents = edits.reduce(
              (text, edit) => text.slice(0, edit.start) + edit.text + text.slice(edit.end),
              source,
            );
            result = { contents, target };
          },
        },
      );
    } catch {
      return;
    }
    return result;
  };
}
