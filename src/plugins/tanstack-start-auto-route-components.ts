import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, relative, resolve } from "node:path";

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
}

interface Scope {
  getBinding(
    name: string,
  ): { path: Path; constantViolations: Path[]; referencePaths: Path[] } | undefined;
  generateUid(name: string): string;
}

interface Path {
  node: Node;
  parentPath?: Path;
  scope: Scope;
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

export function importedRouteComponent(root: string) {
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
    let result: { contents: string; target: string } | undefined;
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
