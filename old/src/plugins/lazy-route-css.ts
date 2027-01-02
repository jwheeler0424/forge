import { Buffer } from "node:buffer";

export interface Stylesheet {
  href: string;
  bytes: Uint8Array;
  assets?: ReadonlyMap<string, Uint8Array>;
}

const publicPath = /^\/(?:[\w-]+\/)*[\w-][\w.-]*$/;
const assetUrl =
  /(?<![\w#@-])url\(\s*(?:"(\/assets\/[\w./-]+)"|'(\/assets\/[\w./-]+)'|(\/assets\/[\w./-]+))\s*\)/gi;

function verifiedText(sheet: Stylesheet, assets: Map<string, Uint8Array>): string | undefined {
  const text = Buffer.from(sheet.bytes).toString("latin1");
  if (
    !publicPath.test(sheet.href) ||
    !sheet.href.endsWith(".css") ||
    sheet.href.startsWith("/assets/") ||
    /[^\t\n\f\r\x20-\x7e]|\\|\/\*|<!--|-->/.test(text)
  )
    return undefined;
  let valid = true;
  const remaining = text.replace(assetUrl, (_, double, single, bare) => {
    const url: string = double ?? single ?? bare;
    const bytes = sheet.assets?.get(url);
    const previous = assets.get(url);
    if (!publicPath.test(url) || !bytes || (previous && Buffer.compare(previous, bytes) !== 0)) {
      valid = false;
    } else {
      if (!previous) assets.set(url, Uint8Array.from(bytes));
    }
    return "()";
  });
  if (
    !valid ||
    /["']|url\(/i.test(remaining) ||
    [...remaining.matchAll(/@([\w-]*)/g)].some(
      ([, name]) => !/^(?:layer|media|supports|container)$/i.test(name ?? ""),
    )
  )
    return undefined;

  const stack: string[] = [];
  let pending = false;
  let complete = false;
  for (const token of remaining) {
    if (/\s/.test(token)) continue;
    if (token === "(" || token === "[" || token === "{") {
      stack.push(token === "(" ? ")" : token === "[" ? "]" : "}");
      pending = true;
    } else if (token === ")" || token === "]" || token === "}") {
      if (stack.pop() !== token) return undefined;
      if (!stack.length && token === "}") {
        complete = true;
        pending = false;
      }
    } else {
      if (token === ";" && !stack.length) return undefined;
      pending = true;
    }
  }
  if (stack.length || pending || !complete) return undefined;
  return text;
}

/**
 * Selects existing artifacts for one active route at a time. The baseline must be
 * the same eager shell followed by that route's original reference stylesheet.
 * Serve the selected bytes unchanged as UTF-8 CSS at their given same-origin URLs,
 * with no redirects, and keep the route links contiguous at the reference's position.
 * A single final LF/CRLF on the shared sheet may be absent from the reference.
 * An undefined result leaves the caller's original delivery unchanged.
 */
export function planLazyRouteCss(
  shell: Stylesheet,
  shared: Stylesheet,
  routes: ReadonlyMap<string, { reference: Stylesheet; exclusive: Stylesheet }>,
) {
  if (routes.size < 2 || shell.href === shared.href) return undefined;

  const assets = new Map<string, Uint8Array>();
  if (!verifiedText(shell, assets)) return undefined;
  const sharedText = verifiedText(shared, assets);
  if (!sharedText) return undefined;
  const prefix = sharedText.replace(/\r?\n$/, "");
  const hrefs = new Set([shell.href, shared.href]);
  const byRoute = new Map<string, readonly string[]>();
  for (const [route, { reference, exclusive }] of routes) {
    if (hrefs.has(exclusive.href)) return undefined;
    const full = verifiedText(reference, assets);
    const suffix = verifiedText(exclusive, assets);
    if (!suffix || (full !== sharedText + suffix && full !== prefix + suffix)) return undefined;
    hrefs.add(exclusive.href);
    byRoute.set(route, [shared.href, exclusive.href]);
  }
  return { eager: [shell.href], byRoute, assets };
}

interface CssBuild {
  metafile: Bun.BuildMetafile;
  sheets: ReadonlyMap<string, Stylesheet>;
}

/**
 * Proves the direct-import case using stock Bun builds of the same source snapshot
 * and CSS options. The second build emits each plain CSS source as its own entry.
 * The baseline is the shell plus one active route's native CSS, not the global
 * effects of unrelated routes in Bun's eager aggregate.
 */
export function planStandaloneLazyRouteCss(
  native: CssBuild,
  standalone: CssBuild,
  entry: string,
  routes: ReadonlyMap<string, string>,
) {
  const { inputs, outputs } = native.metafile;
  const directImports = (path: string) => {
    const output = outputs[path];
    const source = output?.entryPoint;
    const input = source && inputs[source];
    if (
      !source ||
      !input ||
      input.format !== "esm" ||
      Object.keys(output.inputs).length !== 1 ||
      !Object.hasOwn(output.inputs, source)
    )
      return undefined;
    return input.imports;
  };
  const standaloneBySource = new Map<string, Stylesheet>();
  for (const [path, sheet] of standalone.sheets) {
    const output = standalone.metafile.outputs[path];
    const source = output?.entryPoint;
    const input = source && inputs[source];
    const separate = source && standalone.metafile.inputs[source];
    if (
      !source ||
      !input ||
      !separate ||
      input.format !== "css" ||
      separate.format !== "css" ||
      /\.module\.css$/i.test(source) ||
      input.bytes !== separate.bytes ||
      input.imports.length ||
      separate.imports.length ||
      output.imports.length ||
      Object.keys(output.inputs).length !== 1 ||
      !Object.hasOwn(output.inputs, source) ||
      standaloneBySource.has(source)
    )
      return undefined;
    standaloneBySource.set(source, sheet);
  }
  const entryImports = directImports(entry);
  const eagerSources = entryImports?.filter(({ kind }) => kind === "import-statement");
  const lazyImports = entryImports?.filter(({ kind }) => kind === "dynamic-import");
  const shellSource = eagerSources?.[0]?.path;
  const shell = shellSource && standaloneBySource.get(shellSource);
  const chunks = new Set(routes.values());
  if (
    !entryImports ||
    !shell ||
    eagerSources?.length !== 1 ||
    lazyImports?.length !== chunks.size ||
    chunks.size !== routes.size ||
    entryImports.length !== chunks.size + 1 ||
    new Set(lazyImports.map(({ path }) => path)).size !== chunks.size ||
    lazyImports.some(
      ({ path, entryPoint }) =>
        !entryPoint || !chunks.has(path) || outputs[path]?.entryPoint !== entryPoint,
    ) ||
    eagerSources[0]?.external
  )
    return undefined;

  const owned = new Map<string, { reference: Stylesheet; exclusive: Stylesheet }>();
  const claimed = new Set([shellSource]);
  let shared: Stylesheet | undefined;
  let sharedSource: string | undefined;
  for (const [route, chunk] of routes) {
    const imports = directImports(chunk);
    if (
      imports?.length !== 2 ||
      imports.some(({ kind, external }) => kind !== "import-statement" || external)
    )
      return undefined;
    const common = imports[0]?.path;
    const exclusive = imports[1]?.path;
    if (common === undefined || exclusive === undefined) return undefined;
    const commonSheet = standaloneBySource.get(common);
    const exclusiveSheet = standaloneBySource.get(exclusive);
    const bundle = outputs[chunk]?.cssBundle;
    const reference = bundle && native.sheets.get(bundle);
    const css = bundle && outputs[bundle];
    if (
      !commonSheet ||
      !exclusiveSheet ||
      !reference ||
      !css ||
      css.imports.length ||
      common === shellSource ||
      (sharedSource && common !== sharedSource) ||
      common === exclusive ||
      claimed.has(exclusive) ||
      Object.keys(css.inputs).length !== 2 ||
      !Object.hasOwn(css.inputs, common) ||
      !Object.hasOwn(css.inputs, exclusive)
    )
      return undefined;
    shared = commonSheet;
    sharedSource = common;
    claimed.add(exclusive);
    owned.set(route, { reference, exclusive: exclusiveSheet });
  }
  if (!shared || !sharedSource) return undefined;
  claimed.add(sharedSource);
  const eagerBundle = outputs[entry]?.cssBundle;
  const eager = eagerBundle && outputs[eagerBundle];
  const eagerSheet = eagerBundle && native.sheets.get(eagerBundle);
  if (!eager || !eagerSheet || eager.imports.length) return undefined;
  const order = Object.keys(eager.inputs);
  if (
    order[0] !== shellSource ||
    order.length !== claimed.size ||
    order.some((source) => !claimed.has(source))
  )
    return undefined;
  const original = verifiedText(eagerSheet, new Map())?.replace(/\r?\n$/, "");
  const candidate = order
    .map((source) =>
      Buffer.from(standaloneBySource.get(source)!.bytes)
        .toString("latin1")
        .replace(/\r?\n$/, ""),
    )
    .join("");
  if (original !== candidate) return undefined;
  return planLazyRouteCss(shell, shared, owned);
}
