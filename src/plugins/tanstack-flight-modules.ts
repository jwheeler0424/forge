import { createRequire } from "node:module";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";

type FlightGraph = "browser" | "ssr" | "rsc";

export interface FlightBoundary {
  id: string;
  source: string;
  exports: readonly string[];
  artifact: string;
  deps?: { js: readonly string[]; css: readonly string[] };
}

const runtimeId = "virtual:tanstack-rsc-runtime";
const browserId = "virtual:tanstack-rsc-browser-decode";
const ssrId = "virtual:tanstack-rsc-ssr-decode";
const hmrId = "virtual:tanstack-rsc-hmr";
const adapterId = "#tanstack-start-plugin-adapters";
const clientAdapterId = "virtual:tanstack-start-plugin-adapters/client";
const serverAdapterId = "virtual:tanstack-start-plugin-adapters/server";
const publicRscId = "@tanstack/react-start/rsc";
const functionsId = "forge-start:flight-functions";
const virtualIds = new Set([
  runtimeId,
  browserId,
  ssrId,
  hmrId,
  adapterId,
  clientAdapterId,
  serverAdapterId,
  functionsId,
]);
const namespace = "forge-tanstack-flight";
const parcel = "react-server-dom-parcel";
const literal = JSON.stringify;

interface SyntaxNode {
  type: string;
  start: number;
  end: number;
  name?: string;
  value?: string | SyntaxNode;
  id?: SyntaxNode | null;
  init?: SyntaxNode | null;
  declaration?: SyntaxNode | null;
  declarations?: SyntaxNode[];
  specifiers?: SyntaxNode[];
  attributes?: SyntaxNode[];
  expression?: SyntaxNode;
  local?: SyntaxNode;
  exported?: SyntaxNode;
  source?: SyntaxNode | null;
  kind?: string;
  exportKind?: string;
  async?: boolean;
  generator?: boolean;
  declare?: boolean;
  body?: SyntaxNode | SyntaxNode[];
  left?: SyntaxNode;
  params?: SyntaxNode[];
  typeParameters?: SyntaxNode;
}

interface ScopePath {
  node: SyntaxNode;
  parentPath?: ScopePath;
  scope: {
    getBinding(name: string):
      | {
          path: ScopePath;
          scope: { path: ScopePath };
          constant: boolean;
          kind: string;
          referencePaths: ScopePath[];
        }
      | undefined;
  };
  traverse(visitors: ScopeVisitors): void;
}

type ScopeVisitors = Record<string, (path: ScopePath) => void>;
type FlightTraverse = (ast: unknown, visitors: ScopeVisitors) => void;

type FlightParser = (
  code: string,
  options: {
    sourceType: "module";
    sourceFilename: string;
    plugins: string[];
    createParenthesizedExpressions: true;
    tokens: true;
  },
) => {
  program: { directives: SyntaxNode[]; body: SyntaxNode[] };
  tokens: { start: number; end: number; value?: unknown; type: { label?: string } }[];
};

export function loadFlightParser(root: string): FlightParser & { loadScope: () => FlightTraverse } {
  try {
    const app = createRequire(resolve(root, "package.json"));
    const start = createRequire(app.resolve("@tanstack/react-start/package.json"));
    const routerUtils = createRequire(start.resolve("@tanstack/router-utils"));
    const { parse } = routerUtils("@babel/parser") as { parse: FlightParser };
    return Object.assign((...args: Parameters<FlightParser>) => parse(...args), {
      loadScope() {
        const dce = createRequire(routerUtils.resolve("babel-dead-code-elimination"));
        return (dce("@babel/traverse") as { default: FlightTraverse }).default;
      },
    });
  } catch (cause) {
    throw new Error(
      "Forge TanStack Start: Flight use server requires the installed TanStack Babel parser",
      { cause },
    );
  }
}

function asyncFunction(node: SyntaxNode | null | undefined): boolean {
  while (
    node &&
    [
      "ParenthesizedExpression",
      "TSAsExpression",
      "TSSatisfiesExpression",
      "TSTypeAssertion",
      "TSNonNullExpression",
    ].includes(node.type)
  )
    node = node.expression;
  return (
    !!node?.async &&
    !node.generator &&
    ["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"].includes(node.type)
  );
}

function isDirective(node: SyntaxNode, value: string) {
  return node.type === "Directive" && typeof node.value === "object" && node.value.value === value;
}

function hasNestedServerDirective(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasNestedServerDirective);
  if (!value || typeof value !== "object" || !("type" in value)) return false;
  return (
    isDirective(value as SyntaxNode, "use server") ||
    Object.values(value).some(hasNestedServerDirective)
  );
}

function lowerInlineFlightAction(
  file: string,
  contents: string,
  ast: ReturnType<FlightParser>,
  loadScope: (() => FlightTraverse) | undefined,
  targetId: (name: string) => string,
) {
  const reject = (reason: string): never => {
    throw new Error(
      `Forge TanStack Start: unsupported inline Flight use server in ${file}: ${reason}`,
    );
  };
  const traverse = loadScope?.() ?? reject("AST scope analysis is unavailable");
  const names = new Set(
    ast.tokens
      .filter(({ type }) => ["name", "jsxName"].includes(type.label ?? ""))
      .map(({ value }) => value),
  );
  const unique = (base: string) => {
    while (names.has(base)) base += "_";
    return base;
  };
  const hoisted = unique("__forgeInlineFlightAction");
  const register = unique("__forgeRegisterFlightFile");
  const bind = unique("__forgeBindFlightAction");
  let transformed: string | undefined;
  traverse(ast, {
    "TSEnumDeclaration|TSModuleDeclaration|TSImportEqualsDeclaration"() {
      reject("TypeScript runtime scopes are not supported");
    },
    Directive(path) {
      if (!isDirective(path.node, "use server")) return;
      const body = path.parentPath;
      const action = body?.parentPath;
      const ownerBody = action?.parentPath;
      const owner = ownerBody?.parentPath;
      const ownerParent = owner?.parentPath;
      const module = ownerParent?.node.type.startsWith("Export")
        ? ownerParent.parentPath
        : ownerParent;
      if (
        !action ||
        action.node.type !== "FunctionDeclaration" ||
        !asyncFunction(action.node) ||
        !owner ||
        owner.node.type !== "FunctionDeclaration" ||
        module?.node.type !== "Program" ||
        owner.node.body !== ownerBody?.node ||
        body?.node !== action.node.body
      )
        return reject(
          "expected a file-level directive or a named async declaration directly inside a top-level provider function",
        );
      const actionName = action.node.id;
      const ownerName = owner.node.id?.name;
      if (!actionName?.name || !ownerName || !/^[A-Z]/.test(ownerName)) {
        return reject("expected a named provider component and action function");
      }
      const declarationBinding = owner.scope.getBinding(actionName.name);
      if (declarationBinding?.path !== action || !declarationBinding.constant) {
        return reject("expected a unique, unmodified action binding");
      }
      if (transformed !== undefined)
        return reject("only one inline action per module is supported");

      const captures = new Set<string>();
      action.traverse({
        ReferencedIdentifier(reference) {
          const name = reference.node.name!;
          if (name === "eval" || name === "arguments") reject(`cannot hoist ${name}`);
          const binding = reference.scope.getBinding(name);
          if (!binding || binding.scope.path.node.type === "Program") return;
          const { start, end } = binding.scope.path.node;
          if (start < action.node.start || end > action.node.end) {
            if (reference.node.start < body.node.start) {
              reject(`captures local binding ${literal(name)} in action parameters`);
            }
            const declaration = binding.path.parentPath;
            if (
              !binding.constant ||
              binding.scope.path !== owner ||
              (binding.kind !== "param" &&
                (binding.kind !== "const" ||
                  declaration?.parentPath !== ownerBody ||
                  declaration.node.end > action.node.start))
            )
              reject(`captures unsupported local binding ${literal(name)}`);
            captures.add(name);
          }
        },
        "ThisExpression|Super|MetaProperty|JSXElement|JSXFragment|AssignmentExpression|UpdateExpression"(
          reference,
        ) {
          reject(`cannot hoist ${reference.node.type}`);
        },
        "ForInStatement|ForOfStatement"(reference) {
          if (reference.node.left?.type !== "VariableDeclaration")
            reject("cannot hoist loop assignment");
        },
      });
      const { start, end } = action.node;
      const count = captures.size;
      const target = literal(targetId(`inline:${ownerName}:${actionName.name}`));
      if (count) {
        if (count > 32) return reject("too many captured arguments");
        if (declarationBinding.referencePaths.some((reference) => reference.node.start < start)) {
          return reject("captured action is referenced before its declaration");
        }
        const parameter = ast.tokens.find(
          ({ start, type }) =>
            start >= (action.node.typeParameters?.end ?? actionName.end) && type.label === "(",
        )!.end;
        const prefix = [...captures].join(", ");
        const declaration =
          contents.slice(start, actionName.start) +
          hoisted +
          contents.slice(actionName.end, parameter) +
          prefix +
          (action.node.params?.length ? ", " : "") +
          contents.slice(parameter, path.node.start) +
          contents.slice(path.node.end, end);
        transformed =
          contents.slice(0, start) +
          `const ${actionName.name} = ${bind}(${hoisted}, ${prefix});` +
          contents.slice(end) +
          `\n${declaration}\nimport { registerFlightFileFunction as ${register}, bindFlightFileFunction as ${bind} } from ${literal(functionsId)};\n` +
          `${register}(${target}, ${hoisted}, ${count});`;
        return;
      }
      const declaration =
        contents.slice(start, actionName.start) +
        hoisted +
        contents.slice(actionName.end, path.node.start) +
        contents.slice(path.node.end, end);
      const first = (ownerBody.node.body as SyntaxNode[])[0]!.start;
      const withoutAction = contents.slice(0, start) + contents.slice(end);
      transformed =
        withoutAction.slice(0, first) +
        `var ${actionName.name} = ${hoisted};\n` +
        withoutAction.slice(first) +
        `\n${declaration}\nimport { registerFlightFileFunction as ${register} } from ${literal(functionsId)};\n` +
        `${register}(${target}, ${hoisted});`;
    },
  });
  if (transformed === undefined) return reject("no supported action declaration found");
  return {
    kind: "inline" as const,
    exports: new Map<string, string>(),
    forwards: new Map<string, { source: string; name: string }>(),
    contents: transformed,
  };
}

export function lowerFlightServerFile(
  file: string,
  contents: string,
  parse: FlightParser & { loadScope?: () => FlightTraverse },
  targetId: (name: string) => string,
) {
  if (!contents.includes("use server")) return;
  const ast = parse(contents, {
    sourceType: "module",
    sourceFilename: file,
    plugins: [
      ...(/\.[cm]?tsx?$/.test(file) ? ["typescript"] : []),
      ...(/\.[jt]sx$/.test(file) ? ["jsx"] : []),
    ],
    createParenthesizedExpressions: true,
    tokens: true,
  });
  const { program, tokens } = ast;
  const fileServer = program.directives.some((node) => isDirective(node, "use server"));
  const client = program.directives.some((node) => isDirective(node, "use client"));
  if (hasNestedServerDirective(program.body)) {
    if (fileServer || client) {
      throw new Error(
        `Forge TanStack Start: inline Flight use server requires a provider module: ${file}`,
      );
    }
    return lowerInlineFlightAction(file, contents, ast, parse.loadScope, targetId);
  }
  if (!fileServer) return;
  if (client) {
    throw new Error(
      `Forge TanStack Start: Flight module cannot use both use client and use server: ${file}`,
    );
  }
  const unsupported = (reason: string): never => {
    throw new Error(
      `Forge TanStack Start: unsupported Flight use server export in ${file}: ${reason}`,
    );
  };
  const identifierNames = new Set(
    tokens.filter(({ type }) => type.label === "name").map(({ value }) => value),
  );
  const unique = (name: string) => {
    while (identifierNames.has(name) || bindings.has(name)) name += "_";
    return name;
  };
  const bindings = new Set<string>();
  const exposed = new Map<string, string>();
  const forwards = new Map<string, { source: string; name: string }>();
  let defaultBinding: string | undefined;
  const edits: { start: number; end: number; text: string }[] = [];
  const define = (declaration: SyntaxNode, exported: boolean) => {
    if (
      declaration.type === "TSInterfaceDeclaration" ||
      declaration.type === "TSTypeAliasDeclaration"
    )
      return;
    if (
      declaration.type === "FunctionDeclaration" &&
      declaration.id?.name &&
      asyncFunction(declaration)
    ) {
      bindings.add(declaration.id.name);
      if (exported) exposed.set(declaration.id.name, declaration.id.name);
      return;
    }
    if (
      declaration.type === "VariableDeclaration" &&
      declaration.kind === "const" &&
      !declaration.declare
    ) {
      for (const { id, init } of declaration.declarations ?? []) {
        if (id?.type === "Identifier" && id.name && asyncFunction(init)) {
          bindings.add(id.name);
          if (exported) exposed.set(id.name, id.name);
        } else if (exported) unsupported("expected a const initialized with an async function");
      }
      return;
    }
    if (exported) unsupported("expected a top-level async function or const async initializer");
  };
  for (const statement of program.body) {
    if (statement.exportKind === "type") continue;
    if (statement.type === "ExportAllDeclaration")
      unsupported("wildcard exports are not supported");
    if (
      statement.type === "TSExportAssignment" ||
      statement.type === "TSNamespaceExportDeclaration"
    ) {
      unsupported("expected an ES module action export");
    }
    if (statement.type === "ExportNamedDeclaration") {
      if (statement.declaration) define(statement.declaration, true);
      for (const specifier of statement.specifiers ?? []) {
        if (specifier.exportKind === "type") continue;
        const name = specifier.local?.name ?? unsupported("expected an explicit named export");
        const exported =
          specifier.exported?.name ?? unsupported("expected an identifier export name");
        if (statement.source) {
          if (statement.attributes?.length)
            unsupported("forwarding exports cannot have import attributes");
          const source = statement.source.value;
          if (
            typeof source !== "string" ||
            !/^(?:\.\.?\/)+(?:[\w-]+\/)*[\w-]+\.tsx?$/.test(source)
          ) {
            unsupported("forwarding exports require an explicit relative .ts or .tsx source");
          } else {
            forwards.set(exported, { source, name });
          }
        } else {
          exposed.set(exported, name);
        }
      }
    } else if (statement.type === "ExportDefaultDeclaration" && statement.declaration) {
      const declaration = statement.declaration;
      if (declaration.type === "TSInterfaceDeclaration") continue;
      if (!asyncFunction(declaration)) unsupported("default export must be an async function");
      const name =
        (declaration.type === "FunctionDeclaration" && declaration.id?.name) ||
        unique("__forgeDefaultFlightFile");
      bindings.add(name);
      defaultBinding = name;
      exposed.set("default", name);
      if (declaration.type === "FunctionDeclaration") {
        if (!declaration.id) {
          const keyword = tokens.find(
            ({ start, type }) => start >= declaration.start && type.label === "function",
          )!;
          edits.push({ start: keyword.end, end: keyword.end, text: ` ${name}` });
        }
      } else {
        edits.push({
          start: statement.start,
          end: declaration.start,
          text: `const { default: ${name} } = { default: `,
        });
        edits.push({
          start: declaration.end,
          end: declaration.end,
          text: ` }; export default ${name};`,
        });
      }
    } else {
      define(statement, false);
    }
  }
  if (!exposed.size && !forwards.size) unsupported("expected at least one runtime action export");
  const targets = new Map<string, string>();
  for (const [name, local] of exposed) {
    if (!bindings.has(local))
      unsupported(`${name} must refer to a top-level async function or const async initializer`);
    if (!targets.has(local))
      targets.set(local, targetId(local === defaultBinding ? "default" : local));
  }
  let transformed = contents;
  for (const { start, end, text } of edits.reverse()) {
    transformed = transformed.slice(0, start) + text + transformed.slice(end);
  }
  const binding = unique("__forgeRegisterFlightFile");
  return {
    kind: "file" as const,
    exports: new Map([...exposed].map(([name, local]) => [name, targets.get(local)!])),
    forwards,
    contents: targets.size
      ? `${transformed}\nimport { registerFlightFileFunction as ${binding} } from ${literal(functionsId)};\n${[...targets].map(([local, id]) => `${binding}(${literal(id)}, ${local});`).join("\n")}`
      : transformed,
  };
}

export function flightReferenceSource(id: string, names: readonly string[]) {
  const token = `forge:${id}`;
  if (
    !names.length ||
    new Set(names).size !== names.length ||
    names.some((name) => !/^[$\w]+$/.test(name) || /^\d/.test(name))
  ) {
    throw new Error(`Invalid Flight export list: ${id}`);
  }
  return `import { createClientReference } from "${parcel}/server.node";\n${names
    .map(
      (name, index) =>
        `const ref${index} = createClientReference(${literal(token)}, ${literal(name)}, [${literal(token)}]); export { ref${index} as ${name} };`,
    )
    .join("\n")}`;
}

export const browserStylesheetLoader = `const forgeStylesheets = new Map();
function forgeLoadStylesheet(href) {
  if (forgeStylesheets.has(href)) return forgeStylesheets.get(href);
  const url = new URL(href, location.href).href;
  const existing = [...document.querySelectorAll('link[rel="stylesheet"]')].find(link => link.href === url);
  if (existing?.sheet) return;
  const link = existing && document.readyState !== "complete" ? existing : document.createElement("link");
  const ready = new Promise((resolve, reject) => {
    link.addEventListener("load", resolve, { once: true });
    link.addEventListener("error", () => reject(new Error("Start stylesheet failed: " + href)), { once: true });
  });
  forgeStylesheets.set(href, ready);
  if (link !== existing) {
    link.rel = "stylesheet";
    link.href = href;
    document.head.append(link);
  }
  return ready;
}`;

export function createTanStackFlightModules({
  root,
  boundaries,
  assetBase = "/assets/",
  publicRender = false,
  publicComposite = false,
  tanstackRscDir,
  actionEndpoint,
  loadServerReferences,
  nativeForms,
  refresh,
}: {
  root: string;
  boundaries: readonly FlightBoundary[];
  assetBase?: string;
  publicRender?: boolean;
  publicComposite?: boolean;
  tanstackRscDir?: string;
  actionEndpoint?: string;
  loadServerReferences?: (path: string) => Promise<ReadonlyMap<string, string> | undefined>;
  nativeForms?: ReadonlyMap<string, string>;
  refresh?: boolean;
}) {
  root = resolve(root);
  if (!/^\/(?:[\w-]+\/)*$/.test(assetBase)) throw new Error("Invalid Flight asset base");
  const references = new Map<string, string>();
  const entries = new Map<
    string,
    { artifact: string; browser: string; deps: { js: readonly string[]; css: readonly string[] } }
  >();
  const artifacts = new Set<string>();
  for (const boundary of boundaries) {
    const path = resolve(root, boundary.source);
    const within = relative(root, path);
    if (!within || within === ".." || within.startsWith(`..${sep}`) || isAbsolute(within)) {
      throw new Error(`Flight boundary is outside the root: ${path}`);
    }
    const token = `forge:${boundary.id}`;
    if (!/^[\w-]+$/.test(boundary.id))
      throw new Error(`Invalid Flight boundary ID: ${boundary.id}`);
    const artifact = boundary.artifact;
    if (!/^[\w-]+\.m?js$/.test(artifact)) throw new Error(`Invalid Flight artifact: ${artifact}`);
    if (references.has(path) || entries.has(token) || artifacts.has(artifact.toLowerCase())) {
      throw new Error(`Duplicate Flight boundary or artifact: ${boundary.id}`);
    }
    references.set(path, flightReferenceSource(boundary.id, boundary.exports));
    const browser = assetBase + artifact;
    const deps = {
      js: [...new Set([browser, ...(boundary.deps?.js ?? [])])],
      css: [...new Set(boundary.deps?.css ?? [])],
    };
    if (
      [...deps.js, ...deps.css].some(
        (href) =>
          !href.startsWith(assetBase) || !/^\/(?:[\w-]+\/)*[\w.-]+\.(?:m?js|css)$/.test(href),
      )
    ) {
      throw new Error(`Invalid Flight asset dependency: ${boundary.id}`);
    }
    entries.set(token, { artifact, browser, deps });
    artifacts.add(artifact.toLowerCase());
  }

  function decoder(isSsr: boolean): string {
    const manifest = [...entries]
      .map(
        ([token, entry]) => `[${literal(token)}, {
      url: ${isSsr ? `new URL(${literal(`./${entry.artifact}`)}, import.meta.url).href` : literal(entry.browser)},
      deps: ${literal(entry.deps)}
    }]`,
      )
      .join(",\n");
    return `import * as codec from "${parcel}/client.${isSsr ? "node" : "browser"}";
${
  isSsr
    ? `import { AsyncLocalStorage } from "node:async_hooks";
const seenByDecode = new AsyncLocalStorage();
let onClientReference;
export function setOnClientReference(callback) { onClientReference = callback; }`
    : ""
}
const entries = new Map([${manifest}]);
const pending = new Map();
const loaded = new Map();
${isSsr ? "" : browserStylesheetLoader}
function resolve(token) {
  const entry = entries.get(token);
  if (!entry) throw new Error("Unknown Flight reference: " + token);
  return entry;
}
function requireModule(token) {
  resolve(token);
  const namespace = loaded.get(token);
  if (!namespace) throw new Error("Flight reference not loaded: " + token);
  return namespace;
}
const hook = Object.assign(requireModule, {
  async load(token) {
    const { url, deps } = resolve(token);
    ${
      isSsr
        ? `const seen = seenByDecode.getStore();
    if (seen && !seen.has(token)) {
      seen.add(token);
      onClientReference?.({ id: token, deps: { js: [...deps.js], css: [...deps.css] } });
    }`
        : ""
    }
    if (!pending.has(token)) pending.set(token, ${isSsr ? "import(url)" : "Promise.all([import(url), ...deps.css.map(forgeLoadStylesheet)]).then(([value]) => value)"}.then((value) => { loaded.set(token, value); }));
    await pending.get(token);
  },
  extendImportMap(map) {
    if (Object.keys(map).length) throw new Error("Flight does not accept a wire import map");
  },
  meta: {},
});
if (globalThis.parcelRequire !== undefined) throw new Error("Flight requires an isolated Parcel decoder realm");
globalThis.parcelRequire = hook;
${
  !isSsr && refresh
    ? `
globalThis.__forgeFlightRefreshBoundary = (prefix, token, previous) => {
  if (prefix !== ${literal(assetBase)} || globalThis.parcelRequire !== hook || !previous) return;
  const entry = entries.get(token);
  const current = loaded.get(token);
  if (!entry || entry.deps.css.length || !current) return;
  const [name, ...other] = Object.keys(current);
  if (other.length || current[name] !== previous) return;
  return (namespace) => {
    if (loaded.get(token) !== current || Object.keys(namespace).length !== 1 || !(name in namespace)) return false;
    loaded.set(token, namespace);
    return true;
  };
};`
    : ""
}
${
  !isSsr && actionEndpoint
    ? `${nativeForms?.size ? `const forms = new Map(${literal([...nativeForms])});` : ""}
codec.setServerCallback(async (id, args) => {
  ${
    nativeForms?.size
      ? `if (args.length === 2 && args[1] instanceof FormData && forms.get(location.pathname) === id) {
    const [previous, data] = args;
    const fields = new FormData();
    for (const [name, value] of data) if (!name.startsWith("$ACTION_")) fields.append(name, value);
    fields.append("$ACTION_REF_forge", "");
    fields.append("$ACTION_forge:0", JSON.stringify({ id, bound: "$@1" }));
    fields.append("$ACTION_forge:1", JSON.stringify([typeof previous === "string" && previous.startsWith("$") ? "$" + previous : previous]));
    fields.append("$ACTION_KEY", "p" + location.pathname);
    const response = await fetch(location.pathname, { method: "POST", body: fields, credentials: "same-origin",
      mode: "same-origin", redirect: "error", headers: { accept: "application/json" } });
    if (!response.ok || response.headers.get("content-type")?.split(";", 1)[0] !== "application/json") {
      throw new Error("Forge Flight native form request failed: " + response.status);
    }
    return response.json();
  }`
      : ""
  }
  const body = await codec.encodeReply(args);
  if (typeof body !== "string") throw new Error("Forge Flight only supports text-encoded Server Function arguments");
  const response = await fetch(${literal(actionEndpoint)}, {
    method: "POST", mode: "same-origin", credentials: "same-origin", redirect: "error",
    headers: { "content-type": "text/plain", "x-forge-flight-action": id }, body,
  });
  if (!response.ok || response.headers.get("content-type") !== "text/x-component") {
    throw new Error("Forge Flight Server Function request failed: " + response.status);
  }
  return codec.createFromFetch(Promise.resolve(response));
});`
    : ""
}
export function createFromReadableStream(stream) {
  return ${
    isSsr
      ? `seenByDecode.run(new Set(), () => codec.createFromReadableStream(stream, {
    encodeFormAction() { throw new Error("Forge Flight does not support native React action forms or useActionState"); },
  }))`
      : "codec.createFromReadableStream(stream)"
  };
}
${isSsr ? "" : "export function createFromFetch(response) { return codec.createFromFetch(response); }"}`;
  }

  function source(graph: FlightGraph, id: string): string {
    if (graph === "rsc" && id === functionsId) {
      return `import { ${nativeForms?.size ? "decodeFormState, " : ""}decodeReply, registerServerReference, renderToReadableStream } from "${parcel}/server.node";
const actions = new Map();
const registered = new WeakMap();
const asyncPrototype = Object.getPrototypeOf(async function () {});
const scalar = (value) => value === null || typeof value === "boolean" ||
  typeof value === "string" || Number.isFinite(value);
function compatibleCaptures(values) {
  const active = new WeakSet();
  const complete = new WeakSet();
  function visit(value, depth) {
    if (typeof value === "number") return true;
    if (typeof value === "bigint") return String(value).length <= 300;
    if (scalar(value)) return true;
    if (!value || typeof value !== "object" || depth > 64 || active.has(value)) return false;
    if (complete.has(value)) return true;
    const array = Array.isArray(value);
    if (Object.getPrototypeOf(value) !== (array ? Array.prototype : Object.prototype)) return false;
    active.add(value);
    const keys = Reflect.ownKeys(value);
    if (array && (keys.length !== value.length + 1 || keys[keys.length - 1] !== "length")) return false;
    for (const key of keys) {
      if (array && key === "length") continue;
      if (typeof key !== "string" || key.includes(":") || key === "__proto__" || key === "constructor" || key === "prototype") return false;
      const property = Object.getOwnPropertyDescriptor(value, key);
      if (!property || !property.enumerable || !("value" in property) || !visit(property.value, depth + 1)) return false;
    }
    active.delete(value);
    complete.add(value);
    return true;
  }
  if (!values.every(value => visit(value, 0))) return false;
  const paths = new WeakMap([[values, "$0"]]);
  let root = true;
  const encoded = JSON.stringify(values, function (key, value) {
    if (value && typeof value === "object") {
      if (root) { root = false; return value; }
      const path = paths.get(value);
      if (path !== undefined) return path;
      paths.set(value, paths.get(this) + ":" + key);
      return value;
    }
    if (typeof value === "string") return value.startsWith("$") ? "$" + value : value;
    if (typeof value === "bigint") return "$n" + value;
    if (typeof value === "number") {
      if (Object.is(value, -0)) return "$-0";
      if (!Number.isFinite(value)) return "$" + value;
    }
    return value;
  });
  return new TextEncoder().encode(encoded).byteLength <= 16_384;
}
function compatibleModel(model, captures) {
  if (!Array.isArray(model) || model.length < captures || model.length > captures + 32) return false;
  const completed = new Set();
  function visit(value, path, depth) {
    if (typeof value === "string") {
      return !value.startsWith("$") || value.startsWith("$$") || completed.has(value) ||
        ["$-0", "$NaN", "$Infinity", "$-Infinity"].includes(value) ||
        (value.startsWith("$n") && value.length <= 302 && /^-?(?:0|[1-9][0-9]*)$/.test(value.slice(2)));
    }
    if (scalar(value)) return true;
    if (!value || typeof value !== "object" || depth > 64) return false;
    for (const [key, child] of Object.entries(value)) {
      if (key.includes(":") || key === "__proto__" || key === "constructor" || key === "prototype" ||
          !visit(child, path + ":" + key, depth + 1)) return false;
    }
    completed.add(path);
    return true;
  }
  return model.every((value, index) => index < captures
    ? visit(value, "$0:" + index, 0)
    : scalar(value) && (typeof value !== "string" || !value.startsWith("$") || value.startsWith("$$")));
}
let sealed = false;
function register(moduleId, name, fn, captures = 0) {
  const id = moduleId + "#" + name;
  if (sealed || actions.has(id) ||
      typeof fn !== "function" || Object.getPrototypeOf(fn) !== asyncPrototype || registered.has(fn)) {
    throw new Error("Forge Flight requires a unique top-level async Server Function registration");
  }
  actions.set(id, { action: registerServerReference(fn, moduleId, name), captures });
  registered.set(fn, captures);
  return fn;
}
export function registerFlightServerFunction(name, fn) {
  if (typeof name !== "string" || !/^[\\w-]{1,64}$/.test(name)) {
    throw new Error("Forge Flight requires a unique top-level async Server Function registration");
  }
  return register("forge:action", name, fn);
}
export function registerFlightFileFunction(name, fn, captures = 0) {
  if (typeof name !== "string" || !/^[a-f0-9]{24}$/.test(name)) {
    throw new Error("Forge Flight requires a valid file Server Function target");
  }
  return register("forge:file", name, fn, captures);
}
export function bindFlightFileFunction(fn, ...captures) {
  if (!registered.has(fn) || registered.get(fn) !== captures.length || !compatibleCaptures(captures)) {
    throw new Error("Forge Flight only supports compatible plain-data inline action captures");
  }
  return fn.bind(null, ...captures);
}
export function sealFlightServerFunctions() { sealed = true; }
async function readFlightBody(request, limit) {
  const reader = request.body.getReader();
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 10_000);
  const abort = AbortSignal.any([request.signal, timeout.signal]);
  let rejectRead;
  const cancel = () => {
    void reader.cancel().catch(() => {});
    rejectRead?.(abort.reason);
  };
  abort.addEventListener("abort", cancel, { once: true });
  try {
    if (abort.aborted) { cancel(); return { status: 408 }; }
    const bytes = new Uint8Array(limit);
    let size = 0;
    for (;;) {
      const { done, value } = await new Promise((resolve, reject) => {
        rejectRead = reject;
        reader.read().then(resolve, reject);
      });
      rejectRead = undefined;
      abort.throwIfAborted();
      if (done) return { bytes: bytes.subarray(0, size) };
      if (size + value.byteLength > limit) { cancel(); return { status: 413 }; }
      bytes.set(value, size);
      size += value.byteLength;
    }
  } catch { return { status: abort.aborted ? 408 : 400 }; }
  finally {
    rejectRead = undefined;
    clearTimeout(timer);
    abort.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}
${
  nativeForms?.size
    ? `
const forms = new Map(${literal([...nativeForms])});
const formLimit = 65_536;
const formError = (status) => new Response(null, { status, headers: { "cache-control": "no-store" } });
export async function dispatchNativeForm(request) {
  if (request.method !== "POST") return formError(405);
  const url = new URL(request.url);
  const id = forms.get(url.pathname);
  const entry = actions.get(id);
  if (!entry || entry.captures) return formError(404);
  const { action } = entry;
  if (request.headers.get("origin") !== url.origin || request.headers.get("sec-fetch-site") === "cross-site") return formError(403);
  const type = request.headers.get("content-type") ?? "";
  if (!/^multipart\\/form-data\\s*;\\s*boundary=(?:"[\\w'+.()-]{1,70}"|[\\w'+.()-]{1,70})$/i.test(type) || !request.body) return formError(415);
  const length = request.headers.get("content-length");
  if (length !== null && !/^\\d+$/.test(length)) return formError(400);
  if (length !== null && Number(length) > formLimit) return formError(413);
  const body = await readFlightBody(request, formLimit);
  if (body.status) return formError(body.status);
  let submitted;
  try {
    if (length !== null && Number(length) !== body.bytes.byteLength) return formError(400);
    submitted = await new Response(body.bytes, { headers: { "content-type": type } }).formData();
  } catch { return formError(400); }
  let reference;
  let count = 0;
  const metadata = new Map();
  const fields = new FormData();
  for (const [name, value] of submitted) {
    if (++count > 128 || name.length > 256 || typeof value !== "string") return formError(400);
    if (!name.startsWith("$ACTION_")) { fields.append(name, value); continue; }
    if (metadata.has(name)) return formError(400);
    metadata.set(name, value);
    if (name.startsWith("$ACTION_REF_") && !reference) reference = name;
  }
  if (!reference || !/^\\$ACTION_REF_[\\w-]{1,64}$/.test(reference) || metadata.get(reference) !== "" || metadata.size !== 4) return formError(400);
  const key = metadata.get("$ACTION_KEY");
  if (key !== "p" + url.pathname && !/^k\\d{1,10}$/.test(key ?? "")) return formError(400);
  const prefix = "$ACTION_" + reference.slice(12) + ":";
  let previous;
  let state;
  try {
    const model = JSON.parse(metadata.get(prefix + "0"));
    if (!model || Object.keys(model).length !== 2 || model.id !== id || model.bound !== "$@1") return formError(400);
    const bound = JSON.parse(metadata.get(prefix + "1"));
    if (!Array.isArray(bound) || bound.length !== 1 || !scalar(bound[0])) return formError(400);
    previous = bound[0];
    if (typeof previous === "string" && previous.startsWith("$")) {
      if (!previous.startsWith("$$")) return formError(400);
      previous = previous.slice(1);
    }
    const safeMetadata = new FormData();
    safeMetadata.set(reference, "");
    safeMetadata.set("$ACTION_KEY", key);
    safeMetadata.set(prefix + "0", JSON.stringify({ id, bound: "$@1" }));
    safeMetadata.set(prefix + "1", JSON.stringify(bound));
    state = await decodeFormState(null, safeMetadata);
    if (!state || state[2] !== id || state[3] !== 0) return formError(400);
  } catch { return formError(400); }
  try {
    request.signal.throwIfAborted();
    const result = await action(previous, fields);
    if (!scalar(result)) return formError(500);
    state[0] = result;
    return state;
  } catch { return formError(500); }
}
`
    : ""
}
export async function dispatchFlightServerFunction(request) {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  if (request.headers.get("origin") !== new URL(request.url).origin) return new Response(null, { status: 403 });
  const entry = actions.get(request.headers.get("x-forge-flight-action"));
  if (!entry) return new Response(null, { status: 404 });
  const { action, captures } = entry;
  if (request.headers.get("content-type") !== "text/plain" || !request.body) return new Response(null, { status: 415 });
  let args;
  try {
    const read = await readFlightBody(request, captures ? 32_767 : 16_384);
    if (read.status) return new Response(null, { status: read.status });
    const body = new TextDecoder("utf-8", { fatal: true }).decode(read.bytes);
    const model = JSON.parse(body);
    if (captures && Array.isArray(model)) {
      const encoder = new TextEncoder();
      if (encoder.encode(JSON.stringify(model.slice(0, captures))).byteLength > 16_384 ||
          encoder.encode(JSON.stringify(model.slice(captures))).byteLength > 16_384) {
        return new Response(null, { status: 413 });
      }
    }
    if (!compatibleModel(model, captures)) {
      return new Response(null, { status: 400 });
    }
    args = await decodeReply(body);
  } catch { return new Response(null, { status: 400 }); }
  try {
    request.signal.throwIfAborted();
    const result = await action(...args);
    const stream = renderToReadableStream(result, { signal: request.signal, onError: () => {} });
    return new Response(stream, { headers: { "content-type": "text/x-component", "cache-control": "no-store" } });
  } catch { return new Response(null, { status: 500, headers: { "cache-control": "no-store" } }); }
}`;
    }
    if (id === publicRscId && tanstackRscDir && (graph === "rsc" || publicComposite)) {
      const leaf = (name: string) => literal(resolve(tanstackRscDir, `${name}.js`));
      return graph === "rsc"
        ? `export { renderServerComponent } from ${leaf("renderServerComponent")};${
            publicComposite
              ? `
      export { createCompositeComponent } from ${leaf("createCompositeComponent")};`
              : ""
          }`
        : `export { CompositeComponent } from ${leaf("CompositeComponent")};`;
    }
    if (graph === "rsc" && id === runtimeId) {
      return `${
        publicRender
          ? `import { AsyncLocalStorage } from "node:async_hooks";
import { renderToReadableStream as encode } from "${parcel}/server.node";
const renderSignal = new AsyncLocalStorage();
export function runWithFlightSignal(signal, render) { return renderSignal.run(signal, render); }
export function renderToReadableStream(node, options) {
  const signal = renderSignal.getStore();
  return encode(node, signal ? { ...options, signal } : options);
}
`
          : `export { renderToReadableStream } from "${parcel}/server.node";`
      }
export { createTemporaryReferenceSet, decodeReply } from "${parcel}/server.node";
const unsupported = () => { throw new Error("Forge Flight does not support RSC-side decoding or React server actions"); };
export { unsupported as createFromReadableStream, unsupported as loadServerAction, unsupported as decodeAction, unsupported as decodeFormState };`;
    }
    if (graph === "browser" && id === browserId) return decoder(false);
    if (graph === "ssr" && id === ssrId) return decoder(true);
    if (graph === "browser" && id === hmrId) return "export function setupRscHmr() {}";
    if (
      (graph === "browser" && (id === adapterId || id === clientAdapterId)) ||
      (graph === "ssr" && (id === adapterId || id === serverAdapterId))
    ) {
      return `import { rscSerializationAdapter } from "@tanstack/react-start/rsc/serialization/${graph === "browser" ? "client" : "server"}";
export const pluginSerializationAdapters = rscSerializationAdapter();
export const hasPluginAdapters = true;`;
    }
    throw new Error(`Unexpected Flight module ${id} in the ${graph} graph`);
  }

  function referenceSource(path: string): string | undefined {
    return references.get(resolve(root, path));
  }

  function plugin(graph: FlightGraph): Bun.BunPlugin {
    return {
      name: `${namespace}-${graph}`,
      setup(builder) {
        if (graph !== "rsc" && loadServerReferences) {
          builder.onLoad({ filter: /\.[cm]?[jt]sx?$/ }, async ({ path }) => {
            const exports = await loadServerReferences(path);
            if (!exports) return;
            const refs = new Map<string, string>();
            const statements = [
              `import { createServerReference } from "${parcel}/client.${graph === "browser" ? "browser" : "node"}";`,
            ];
            if (graph === "browser") statements.push(`import "${browserId}";`);
            for (const [name, id] of exports) {
              let binding = refs.get(id);
              if (!binding) {
                binding = `ref${refs.size}`;
                refs.set(id, binding);
                statements.push(
                  `const ${binding} = createServerReference("forge:file", ${literal(id)});`,
                );
              }
              statements.push(`export { ${binding} as ${name} };`);
            }
            return { contents: statements.join("\n"), loader: "js", resolveDir: root };
          });
        }
        if (graph === "rsc")
          builder.onResolve({ filter: /^forge-start:flight-functions$/ }, ({ path }) => ({
            path,
            namespace,
          }));
        if (tanstackRscDir && (graph === "rsc" || publicComposite)) {
          builder.onResolve({ filter: /^@tanstack\/react-start\/rsc$/ }, ({ path }) => ({
            path,
            namespace,
          }));
        }
        builder.onResolve(
          {
            filter:
              /^(?:virtual:tanstack-(?:rsc-|start-plugin-adapters\/)|#tanstack-start-plugin-adapters$)/,
          },
          ({ path }) => {
            if (virtualIds.has(path)) return { path, namespace };
          },
        );
        if (graph === "rsc") {
          builder.onResolve(
            { filter: /.*/, namespace: "file" },
            ({ path, importer, resolveDir }) => {
              if (!importer) return;
              let resolved: string;
              try {
                resolved = Bun.resolveSync(path, resolveDir || root);
              } catch {
                return;
              }
              if (references.has(resolved)) return { path: resolved, namespace };
            },
          );
        }
        builder.onLoad({ filter: /.*/, namespace }, ({ path }) => ({
          contents: referenceSource(path) ?? source(graph, path),
          resolveDir: root,
          loader: "js",
        }));
      },
    };
  }

  return { source, referenceSource, plugin };
}
