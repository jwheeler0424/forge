import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { HmrStylesheet } from "./hmr-hub.ts";

interface Generation {
  directory: string;
  flightDevPrefix?: string;
}

export const ordinaryStartAssetPrefix = "/_forge/start/";

const chunkName = /^ssr-[a-z0-9]+\.js$/;
const chunkReference = /(["'])\.\/(ssr-[a-z0-9]+\.js)\1/g;

function normalizeAssetTable(source: string, urls: Set<string>): string {
  return source.replace(
    /(\bvar assets\d* = new Map\()(\[\[[^\r\n]*?\]\])(\);)/g,
    (original, opening, table, closing) => {
      let entries: unknown;
      try {
        entries = JSON.parse(table);
      } catch {
        return original;
      }
      if (!Array.isArray(entries) || entries.length !== urls.size) return original;
      const sorted = new Map<string, string>();
      for (const entry of entries) {
        if (
          !Array.isArray(entry) ||
          entry.length !== 2 ||
          !urls.has(entry[0]) ||
          typeof entry[1] !== "string" ||
          sorted.has(entry[0])
        )
          return original;
        sorted.set(entry[0], entry[1]);
      }
      return (
        opening +
        JSON.stringify([...sorted.keys()].sort().map((url) => [url, sorted.get(url)])) +
        closing
      );
    },
  );
}

async function snapshot({ directory, flightDevPrefix }: Generation) {
  const generation = /^\/_forge\/start\/dev-([a-f0-9]{32})\/$/.exec(flightDevPrefix ?? "")?.[1];
  if (!generation || !flightDevPrefix) return;
  const publicDir = join(directory, "public", flightDevPrefix.slice(1));
  const [server, browser] = await Promise.all([
    readdir(directory, { withFileTypes: true }),
    readdir(publicDir, { withFileTypes: true }),
  ]);
  const serverFiles = server.filter((entry) => entry.name !== "public");
  if (
    serverFiles.some((entry) => !entry.isFile() || !/\.(?:mjs|js)$/.test(entry.name)) ||
    browser.some((entry) => !entry.isFile() || !/^[\w-]+\.(?:js|css|png|webp)$/.test(entry.name))
  )
    return;
  const normalize = (source: string) =>
    source
      .replaceAll(flightDevPrefix, "/_forge/start/dev-@generation@/")
      .replaceAll(`__forgeParcel_${generation}`, "__forgeParcel_@generation@")
      .replaceAll(`__forgeRscSsr_${generation}`, "__forgeRscSsr_@generation@");
  const urls = new Set(browser.map(({ name }) => flightDevPrefix + name));
  const [executables, assets] = await Promise.all([
    Promise.all(
      serverFiles.map(async ({ name }) => {
        const source = await readFile(join(directory, name), "utf8");
        return [
          name,
          normalize(name === "server.mjs" ? normalizeAssetTable(source, urls) : source),
        ] as const;
      }),
    ),
    Promise.all(
      browser.map(async ({ name }) => {
        const content = await readFile(join(publicDir, name));
        const compared = name.endsWith(".js")
          ? Buffer.from(normalize(content.toString()))
          : content;
        return [name, compared] as const;
      }),
    ),
  ]);
  return {
    prefix: flightDevPrefix,
    publicDir,
    executables: new Map(executables),
    assets: new Map(assets),
  };
}

function equivalentExecutables(before: Map<string, string>, after: Map<string, string>): boolean {
  if (before.size !== after.size) return false;
  const chunkIds = (files: Map<string, string>) => {
    const ids = new Map<string, string>();
    for (const [name, source] of files) {
      if (!chunkName.test(name)) continue;
      const shape = source.replace(chunkReference, "$1./@chunk@$1");
      if (ids.has(shape)) return;
      ids.set(shape, name);
    }
    return ids;
  };
  const previous = chunkIds(before);
  const next = chunkIds(after);
  if (!previous || !next || previous.size !== next.size) return false;
  const names = new Map<string, string>();
  for (const [shape, name] of previous) {
    const replacement = next.get(shape);
    if (!replacement) return false;
    names.set(name, replacement);
  }
  for (const [name, source] of before) {
    const rewritten = source.replace(chunkReference, (reference, quote, target) =>
      names.has(target) ? `${quote}./${names.get(target)}${quote}` : reference,
    );
    if (after.get(names.get(name) ?? name) !== rewritten) return false;
  }
  return true;
}

/** Bun may recover malformed CSS. Only a failed Bun build rejects a single-sheet candidate. */
export async function startFlightStylesheetUpdate(
  paths: readonly string[],
  current: Generation,
  next: Generation,
): Promise<HmrStylesheet | undefined> {
  if (!paths.length || paths.some((path) => !path.endsWith(".css"))) return;
  const snapshots = await Promise.all([snapshot(current), snapshot(next)]).catch(() => undefined);
  if (!snapshots) return;
  const [before, after] = snapshots;
  if (
    !before ||
    !after ||
    before.prefix === after.prefix ||
    before.assets.size !== after.assets.size
  )
    return;
  let changed: string | undefined;
  for (const [name, content] of before.assets) {
    const replacement = after.assets.get(name);
    if (!replacement) return;
    if (content.equals(replacement)) continue;
    if (changed || !name.endsWith(".css")) return;
    changed = name;
  }
  if (!changed || !equivalentExecutables(before.executables, after.executables)) return;

  await parseStylesheet(after.publicDir, changed);
  return { from: before.prefix + changed, to: after.prefix + changed };
}

async function parseStylesheet(directory: string, name: string) {
  const parsed = await Bun.build({
    entrypoints: [join(directory, name)],
    target: "browser",
    external: ["*"],
    throw: false,
  });
  if (!parsed.success) {
    throw new Error(
      `Could not validate ${name}: ${parsed.logs.map(({ message }) => message).join("\n")}`,
    );
  }
}

const ordinaryAssetName = /^[\w-]+\.(?:js|css|png|webp)$/;
const ordinaryPublicDir = (directory: string) =>
  join(directory, "public", ordinaryStartAssetPrefix.slice(1));

export async function ordinaryStartAssetPaths(directory: string): Promise<string[]> {
  const entries = await readdir(ordinaryPublicDir(directory), { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && ordinaryAssetName.test(entry.name))
    .map(({ name }) => ordinaryStartAssetPrefix + name);
}

async function ordinarySnapshot({ directory }: Generation) {
  const files = await readdir(directory);
  if (files.length !== 2 || !files.includes("server.mjs") || !files.includes("public")) return;
  const publicDir = ordinaryPublicDir(directory);
  const entries = await readdir(publicDir, { withFileTypes: true });
  if (entries.some((entry) => !entry.isFile() || !ordinaryAssetName.test(entry.name))) return;
  const assets = new Map(
    await Promise.all(
      entries.map(async ({ name }) => [name, await readFile(join(publicDir, name))] as const),
    ),
  );
  const server = await readFile(join(directory, "server.mjs"), "utf8");
  return { assets, server, publicDir };
}

const scriptReference = /(["'])(\.\/|\/_forge\/start\/)((?:client|chunk)-[\w-]+\.js)\1/g;
const preloadReference = /\b__preload\("([\w-]+)"\)/g;
const routeStylesheetReference =
  /(\bforgeLoadStylesheet\()"(\/_forge\/start\/route-[\w-]+\.css)"(\))/g;

export async function ordinaryStartStylesheetUpdate(
  paths: readonly string[],
  current: Generation,
  next: Generation,
): Promise<HmrStylesheet | undefined> {
  if (!paths.length || paths.some((path) => !path.endsWith(".css"))) return;
  const snapshots = await Promise.all([ordinarySnapshot(current), ordinarySnapshot(next)]).catch(
    () => undefined,
  );
  if (!snapshots) return;
  const [before, after] = snapshots;
  if (!before || !after) return;

  const changedSheets = (previous: typeof before, candidate: typeof after) =>
    [...candidate.assets].filter(
      ([name, content]) => name.endsWith(".css") && !previous.assets.get(name)?.equals(content),
    );
  const removed = changedSheets(after, before);
  const added = changedSheets(before, after);
  for (const [name] of added) await parseStylesheet(after.publicDir, name);
  if (removed.length !== 1 || added.length !== 1 || before.assets.size !== after.assets.size)
    return;
  const from = removed[0]![0];
  const to = added[0]![0];
  if (before.assets.has(to) || after.assets.has(from)) return;

  const href = (name: string) => ordinaryStartAssetPrefix + name;
  const normalize = (source: string, name: string) =>
    source.replace(routeStylesheetReference, (reference, open, url, close) =>
      url === href(name) ? `${open}"@stylesheet@"${close}` : reference,
    );
  const rewriteScripts = (source: string, lookup: (name: string) => string | undefined) =>
    source
      .replace(scriptReference, (reference, quote, prefix, target) => {
        const name = lookup(target);
        return name ? `${quote}${prefix}${name}${quote}` : reference;
      })
      .replace(preloadReference, (reference, id) => {
        const name = lookup(`chunk-${id}.js`);
        return name ? `__preload(${JSON.stringify(name.slice(6, -3))})` : reference;
      });
  const scripts = (assets: typeof before.assets, stylesheet: string) => {
    const shapes = new Map<string, string>();
    for (const [name, content] of assets) {
      if (!name.endsWith(".js")) continue;
      const shape = rewriteScripts(normalize(content.toString(), stylesheet), (name) =>
        assets.has(name) ? "chunk-@script@.js" : undefined,
      );
      if (shapes.has(shape)) return;
      shapes.set(shape, name);
    }
    return shapes;
  };
  const previous = scripts(before.assets, from);
  const candidate = scripts(after.assets, to);
  if (!previous || !candidate || previous.size !== candidate.size) return;
  const names = new Map<string, string>();
  for (const [shape, name] of previous) {
    const replacement = candidate.get(shape);
    if (!replacement || name.split("-", 1)[0] !== replacement.split("-", 1)[0]) return;
    names.set(name, replacement);
  }
  for (const [name, content] of before.assets) {
    if (name === from) continue;
    const replacement = after.assets.get(names.get(name) ?? name);
    const sameName = after.assets.get(name);
    if (sameName && !content.equals(sameName)) return;
    if (
      !replacement ||
      (names.has(name)
        ? rewriteScripts(normalize(content.toString(), from), (target) => names.get(target)) !==
          normalize(replacement.toString(), to)
        : !content.equals(replacement))
    )
      return;
  }
  const sortTable = (source: string, assets: typeof before.assets) =>
    normalizeAssetTable(source, new Set([...assets.keys()].map(href)));
  const server = rewriteScripts(before.server, (target) => names.get(target)).replaceAll(
    JSON.stringify(href(from)),
    JSON.stringify(href(to)),
  );
  if (sortTable(server, after.assets) !== sortTable(after.server, after.assets)) return;
  return { from: href(from), to: href(to) };
}
