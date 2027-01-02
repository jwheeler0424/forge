import { readFile, realpath, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";

interface VueBlock {
  attrs: Record<string, string | true>;
  content: string;
  lang?: string;
  src?: string;
}

interface SyntaxNode {
  type: string;
  start: number;
  end: number;
  value?: string;
  source?: SyntaxNode;
  callee?: SyntaxNode;
  arguments?: SyntaxNode[];
}

interface VueStyleOptions {
  source: string;
  filename: string;
  id: string;
  scoped?: boolean;
  isProd: boolean;
}

interface VueStyleResult {
  code: string;
  errors: (string | Error)[];
  modules?: Record<string, string>;
}

interface VueCompiler {
  parse(
    source: string,
    options: { filename: string },
  ): {
    descriptor: {
      script: VueBlock | null;
      scriptSetup: VueBlock | null;
      template: VueBlock | null;
      styles: (VueBlock & { scoped?: boolean; module?: string | true })[];
      customBlocks: unknown[];
      cssVars: string[];
    };
    errors: (string | Error)[];
  };
  compileScript(
    descriptor: ReturnType<VueCompiler["parse"]>["descriptor"],
    options: { id: string; genDefaultAs: string; isProd: boolean },
  ): { content: string; bindings: Record<string, string> };
  compileTemplate(options: {
    source: string;
    filename: string;
    id: string;
    scoped: boolean;
    compilerOptions: { bindingMetadata?: Record<string, string>; isTS: boolean };
  }): { code: string; errors: (string | Error)[] };
  compileStyle(options: VueStyleOptions): VueStyleResult;
  compileStyleAsync(options: VueStyleOptions & { modules: true }): Promise<VueStyleResult>;
  babelParse(
    source: string,
    options: { sourceType: "module"; plugins?: ["typescript"] },
  ): SyntaxNode;
}

const typescript = new Bun.Transpiler({ loader: "ts" });

function isAppSource(root: string, filename: string): boolean {
  const path = relative(root, filename);
  const parts = path.split(sep);
  return (
    Boolean(path) &&
    !isAbsolute(path) &&
    parts[0] !== ".." &&
    !parts.some((part) => part.toLowerCase() === "node_modules")
  );
}

async function readExternalBlock(
  root: string,
  filename: string,
  src: string,
  extensions: string[],
) {
  if (!src.trim() || /^[\\/]|[:?#\x00]/.test(src)) {
    throw new Error(`expected a relative app-local SFC src: ${JSON.stringify(src)}`);
  }
  const candidate = resolve(dirname(filename), src.replaceAll("\\", "/"));
  if (!isAppSource(root, candidate))
    throw new Error(`SFC src is outside app source: ${JSON.stringify(src)}`);
  try {
    const canonical = await realpath(candidate);
    if (!isAppSource(root, canonical)) throw new Error("resolved outside app source");
    if (!extensions.includes(extname(canonical)) || !(await stat(canonical)).isFile()) {
      throw new Error(`expected a ${extensions.join(" or ")} file`);
    }
    return { filename: canonical, content: await readFile(canonical, "utf8") };
  } catch (cause) {
    const message =
      cause instanceof Error ? ("code" in cause ? cause.code : cause.message) : String(cause);
    throw new Error(`could not load SFC src ${JSON.stringify(src)}: ${message}`, { cause });
  }
}

function rebaseBlockImports(
  compiler: VueCompiler,
  code: string,
  from: string,
  to: string,
  isTS: boolean,
): string {
  if (from === to) return code;
  const edits: { start: number; end: number; path: string }[] = [];
  const visit = (value: unknown) => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    const node = value as SyntaxNode;
    const source =
      node.type === "ImportDeclaration" ||
      node.type === "ExportNamedDeclaration" ||
      node.type === "ExportAllDeclaration" ||
      node.type === "ImportExpression"
        ? node.source
        : node.type === "CallExpression" && node.callee?.type === "Import"
          ? node.arguments?.[0]
          : undefined;
    if (source?.type === "StringLiteral" && source.value && /^\.\.?\//.test(source.value)) {
      edits.push({ start: source.start, end: source.end, path: source.value });
    }
    for (const child of Object.values(value)) visit(child);
  };
  visit(
    compiler.babelParse(code, { sourceType: "module", plugins: isTS ? ["typescript"] : undefined }),
  );
  for (const source of edits.sort((left, right) => right.start - left.start)) {
    const path = relative(to, resolve(from, source.path));
    const rebased = isAbsolute(path) ? path : `./${path.replaceAll("\\", "/")}`;
    code = code.slice(0, source.start) + JSON.stringify(rebased) + code.slice(source.end);
  }
  return code;
}

export async function compileVueSfc(
  root: string,
  filename: string,
  options?: {
    validateScript?: (source: string, file: string) => void;
    stylesheet?: (source: string, filename: string, index: number) => string | undefined;
  },
): Promise<string> {
  const file = relative(root, filename).replaceAll("\\", "/");
  try {
    const require = createRequire(join(root, "package.json"));
    let compiler: VueCompiler;
    try {
      compiler = require("vue/compiler-sfc");
    } catch (cause) {
      throw new Error("could not load vue/compiler-sfc from the app; install Vue in the app", {
        cause,
      });
    }
    const check = (errors: (string | Error)[]) => {
      if (errors.length) {
        throw new Error(
          errors.map((error) => (typeof error === "string" ? error : error.message)).join("\n"),
        );
      }
    };
    const { descriptor, errors } = compiler.parse(await Bun.file(filename).text(), { filename });
    check(errors);
    const { script, scriptSetup, template, styles, customBlocks } = descriptor;
    const hasExternal = [script, scriptSetup, template, ...styles].some(
      (block) => block?.attrs.src !== undefined,
    );
    if ([script, scriptSetup].some((block) => block?.lang && !["js", "ts"].includes(block.lang))) {
      throw new Error("only JavaScript and TypeScript SFC scripts are supported");
    }
    if (template?.lang && template.lang !== "html")
      throw new Error("only HTML templates are supported");
    if (styles.some((style) => style.lang && style.lang !== "css"))
      throw new Error("only CSS styles are supported");
    if (customBlocks.length) throw new Error("custom SFC blocks are not supported");
    const canonicalRoot = hasExternal ? await realpath(root) : root;
    const canonicalSfc = hasExternal ? await realpath(filename) : filename;
    if (hasExternal && !isAppSource(canonicalRoot, canonicalSfc))
      throw new Error("SFC is outside app source");
    const load = (block: VueBlock, extensions: string[]) => {
      if (block.attrs.src === undefined) return { filename, content: block.content };
      return readExternalBlock(canonicalRoot, canonicalSfc, block.src ?? "", extensions);
    };
    const scriptSource =
      script && (await load(script, script.lang ? [`.${script.lang}`] : [".js", ".ts"]));
    const scriptLang =
      script?.lang ??
      (script?.src !== undefined && scriptSource && extname(scriptSource.filename) === ".ts"
        ? "ts"
        : undefined);
    if (scriptSource) {
      const scriptFile =
        script?.src === undefined
          ? file
          : relative(canonicalRoot, scriptSource.filename).replaceAll("\\", "/");
      options?.validateScript?.(scriptSource.content, scriptFile);
    }
    if (scriptSetup) options?.validateScript?.(scriptSetup.content, file);

    const id = `data-v-${Bun.hash(file).toString(16)}`;
    const scoped = styles.some((style) => style.scoped);
    const isTS = (scriptSetup?.lang ?? scriptLang) === "ts";
    const compiled =
      script || scriptSetup
        ? compiler.compileScript(
            script && scriptSource && script.src !== undefined
              ? {
                  ...descriptor,
                  script: { ...script, content: scriptSource.content, lang: scriptLang },
                }
              : descriptor,
            { id, genDefaultAs: "__forge_sfc__", isProd: false },
          )
        : undefined;
    const resolveDir = dirname(filename);
    const blockCode = (code: string, sourceFile: string) =>
      rebaseBlockImports(compiler, code, dirname(sourceFile), resolveDir, isTS);
    const code = [
      compiled && script?.src !== undefined && scriptSource
        ? blockCode(compiled.content, scriptSource.filename)
        : (compiled?.content ?? "const __forge_sfc__ = {};"),
    ];
    if (template) {
      const source = await load(template, [".html"]);
      const rendered = compiler.compileTemplate({
        source: source.content,
        filename: source.filename,
        id,
        scoped,
        compilerOptions: { bindingMetadata: compiled?.bindings, isTS },
      });
      check(rendered.errors);
      code.push(
        template.src !== undefined ? blockCode(rendered.code, source.filename) : rendered.code,
        "__forge_sfc__.render = render;",
      );
    }
    if (scoped) code.push(`__forge_sfc__.__scopeId = ${JSON.stringify(id)};`);
    if (styles.length) {
      const compiledStyles = await Promise.all(
        styles.map(async (style) => {
          const source = await load(style, [".css"]);
          const options = {
            source: source.content,
            filename: source.filename,
            id,
            scoped: style.scoped,
            isProd: false,
          };
          const name = style.module === true ? "$style" : style.module;
          const result =
            name === undefined
              ? compiler.compileStyle(options)
              : await compiler.compileStyleAsync({ ...options, modules: true });
          check(result.errors);
          if (name !== undefined && !result.modules)
            throw new Error(`Vue compiler returned no CSS Module map for ${JSON.stringify(name)}`);
          return { name, filename: source.filename, ...result };
        }),
      );
      const modules = compiledStyles.flatMap(({ name, modules }) =>
        name === undefined ? [] : [[name, modules]],
      );
      if (modules.length) {
        const serialized = JSON.stringify(Object.fromEntries(modules));
        code.push(
          `__forge_sfc__.__cssModules = Object.assign(Object.create(null), JSON.parse(${JSON.stringify(serialized)}));`,
        );
      }
      if (options?.stylesheet) {
        for (const [index, style] of compiledStyles.entries()) {
          const specifier = options.stylesheet(style.code, style.filename, index);
          if (specifier) code.push(`import ${JSON.stringify(specifier)};`);
        }
      } else {
        const css = compiledStyles.map((style) => style.code).join("\n");
        code.push(`if (typeof document !== "undefined") {
  const style = document.createElement("style");
  style.setAttribute(${JSON.stringify(id)}, "");
  style.textContent = ${JSON.stringify(css)};
  document.head.append(style);
}`);
      }
    }
    code.push("export default __forge_sfc__;");
    return typescript.transformSync(code.join("\n"));
  } catch (error) {
    throw new Error(
      `TanStack Router: could not compile ${file}: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}
