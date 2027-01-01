import { createHash } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readdir, realpath, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import type { BunPlugin } from "bun";

// Vite's default asset types, which upstream Start apps import as URLs.
const assetTypes: Record<string, string> = {
  apng: "image/apng",
  avif: "image/avif",
  bmp: "image/bmp",
  cur: "image/x-icon",
  gif: "image/gif",
  ico: "image/x-icon",
  jfif: "image/jpeg",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  jxl: "image/jxl",
  pjp: "image/jpeg",
  pjpeg: "image/jpeg",
  png: "image/png",
  svg: "image/svg+xml",
  webp: "image/webp",
  aac: "audio/aac",
  flac: "audio/flac",
  m4a: "audio/mp4",
  mov: "video/quicktime",
  mp3: "audio/mpeg",
  mp4: "video/mp4",
  ogg: "audio/ogg",
  opus: "audio/ogg",
  vtt: "text/vtt; charset=utf-8",
  wav: "audio/wav",
  webm: "video/webm",
  eot: "application/vnd.ms-fontobject",
  otf: "font/otf",
  ttf: "font/ttf",
  woff: "font/woff",
  woff2: "font/woff2",
  pdf: "application/pdf",
  txt: "text/plain; charset=utf-8",
  webmanifest: "application/manifest+json",
};
const extraTypes: Record<string, string> = {
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  json: "application/json",
};
const assetImport = new RegExp(
  `(?:\\?(?:url|raw)|\\.(?:${Object.keys(assetTypes).join("|")}))$`,
  "i",
);
const scriptImports = new Set(["import-statement", "require-call", "dynamic-import"]);
const windowsDeviceName = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i;

export function startAssetType(name: string): string | undefined {
  return assetTypes[extname(name).slice(1).toLowerCase()];
}

function inside(parent: string, child: string) {
  const path = relative(parent, child);
  return path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

export type StartAsset = { url: string; type: string; output: Blob };

export function createStartAssets({
  root,
  prefix,
  isServerModule,
  readScriptSource,
  isSafeScriptSource,
}: {
  root: string;
  prefix: string;
  isServerModule: (local: string) => boolean;
  readScriptSource: (path: string) => Promise<string>;
  isSafeScriptSource: (local: string, path: string, source: string) => Promise<boolean>;
}) {
  const files = new Map<string, StartAsset>();
  const add = (name: string, bytes: Uint8Array<ArrayBuffer>) => {
    const url = `${prefix}${name}`;
    const extension = extname(name).slice(1);
    const type = assetTypes[extension] ?? extraTypes[extension] ?? "application/octet-stream";
    files.set(url, { url, type, output: new Blob([bytes], { type }) });
    return url;
  };
  const emit = (file: string, bytes: Uint8Array<ArrayBuffer>) => {
    const extension = /^\.(\w+)$/.exec(extname(file))?.[1]?.toLowerCase() ?? "bin";
    const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
    return add(`asset-${hash}.${extension}`, bytes);
  };
  const stylesheet = async (file: string) => {
    const outdir = await mkdtemp(join(tmpdir(), "forge-start-css-"));
    try {
      // Bun.build inside a plugin callback can deadlock the bundler thread, so use a child process.
      const build = Bun.spawn(
        [
          process.execPath,
          "build",
          file,
          `--outdir=${outdir}`,
          "--target=browser",
          "--entry-naming=asset-[hash].[ext]",
          "--asset-naming=asset-[hash].[ext]",
          ...Object.keys(assetTypes).map((extension) => `--loader=.${extension}:file`),
        ],
        { stdout: "ignore", stderr: "pipe" },
      );
      const [code, errors] = await Promise.all([build.exited, new Response(build.stderr).text()]);
      if (code !== 0) {
        throw new Error(`Forge TanStack Start: could not build stylesheet ${file}\n${errors}`);
      }
      let url: string | undefined;
      for (const name of await readdir(outdir)) {
        const added = add(name, await Bun.file(join(outdir, name)).bytes());
        if (name.endsWith(".css")) url = added;
      }
      if (!url) throw new Error(`Forge TanStack Start: could not build stylesheet ${file}`);
      return url;
    } finally {
      await rm(outdir, { recursive: true, force: true });
    }
  };

  function plugin(browser: boolean, watched?: Set<string>): BunPlugin {
    const checkedSources = new Map<string, string>();
    const checkedBytes = new Map<string, Uint8Array<ArrayBuffer>>();
    const check = async (file: string, query: string) => {
      const [canonicalRoot, canonical] = await Promise.all([realpath(root), realpath(file)]);
      const dependency = /[/\\]node_modules[/\\]/.test(file);
      if (!dependency && !inside(canonicalRoot, canonical)) {
        throw new Error(`Forge TanStack Start: asset import is outside the app: ${file}`);
      }
      const local = relative(canonicalRoot, canonical).replaceAll("\\", "/");
      const hidden = dependency
        ? basename(canonical).startsWith(".")
        : local.split("/").some((segment) => segment.startsWith("."));
      if (hidden) {
        throw new Error(`Forge TanStack Start: hidden files cannot be imported: ${local}`);
      }
      // Anything but `?raw` publishes the file, even when only server code imports it.
      if ((browser || query !== "raw") && !dependency && isServerModule(local)) {
        throw new Error(`Forge TanStack Start: server-only file in the browser graph: ${local}`);
      }
      // A published or inlined script must not disclose server-only code.
      if ((query === "url" || query === "raw") && /\.[cm]?[jt]sx?$|\.vue$/i.test(canonical)) {
        const source = await readScriptSource(canonical);
        if ((browser || query === "url") && !(await isSafeScriptSource(local, canonical, source))) {
          throw new Error(`Forge TanStack Start: ?${query} would expose server code: ${local}`);
        }
        checkedSources.set(file, source);
        if (query === "url") {
          const bytes = await Bun.file(canonical)
            .bytes()
            .catch(() => undefined);
          checkedBytes.set(
            file,
            bytes && new TextDecoder().decode(bytes) === source ? bytes : Buffer.from(source),
          );
        }
      }
      if (!dependency) watched?.add(canonical);
    };
    return {
      name: "forge-start-assets",
      setup(builder) {
        builder.onResolve({ filter: assetImport }, async (args) => {
          if (!scriptImports.has(args.kind) || /\.css$/i.test(args.importer)) return;
          const [, specifier, query = ""] = /^(.*?)(?:\?(url|raw))?$/.exec(args.path)!;
          // "require-resolve" keeps this lookup from re-entering the hook.
          const resolved = await builder.resolve(specifier!, {
            importer: args.importer,
            resolveDir: args.resolveDir || dirname(args.importer),
            kind: "require-resolve",
          });
          if (resolved.errors.length || !isAbsolute(resolved.path)) {
            throw new Error(`Forge TanStack Start: could not resolve asset ${args.path}`);
          }
          await check(resolved.path, query);
          return { path: resolved.path, namespace: `forge-start-${query || "url"}` };
        });
        builder.onLoad({ filter: /.*/, namespace: "forge-start-raw" }, async ({ path }) => ({
          contents: `export default ${JSON.stringify(
            checkedSources.get(path) ?? (await Bun.file(path).text()),
          )};`,
          loader: "js",
        }));
        builder.onLoad({ filter: /.*/, namespace: "forge-start-url" }, async ({ path }) => {
          const url = /\.css$/i.test(path)
            ? await stylesheet(path)
            : emit(path, checkedBytes.get(path) ?? (await Bun.file(path).bytes()));
          return { contents: `export default ${JSON.stringify(url)};`, loader: "js" };
        });
      },
    };
  }

  return { files, plugin };
}

export async function listPublicFiles(root: string): Promise<string[]> {
  const directory = resolve(root, "public");
  let canonical: string;
  try {
    canonical = await realpath(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const files: string[] = [];
  const walk = async (current: string, ancestors: ReadonlySet<string>) => {
    for (const name of await readdir(resolve(directory, current))) {
      const local = current ? `${current}/${name}` : name;
      const real = await realpath(resolve(directory, local));
      if (!inside(canonical, real)) {
        throw new Error(`Forge TanStack Start: public/${local} links outside public/`);
      }
      if ((await stat(real)).isDirectory()) {
        if (!ancestors.has(real)) await walk(local, new Set([...ancestors, real]));
      } else {
        files.push(local);
      }
    }
  };
  await walk("", new Set([canonical]));
  if (files.some((file) => /^_forge(?:\/|$)/i.test(file))) {
    throw new Error("Forge TanStack Start: public/_forge is reserved");
  }
  return files.sort();
}

export async function copyPublicFiles(root: string, outdir: string, files: readonly string[]) {
  const source = resolve(root, "public");
  const target = resolve(outdir, "public");
  if (source === target) return;
  for (const file of files) {
    const destination = join(target, file);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(join(source, file), destination);
  }
}

/** Serves `public/` live for the dev server. */
export async function servePublicFile(
  root: string,
  base: string,
  request: Request,
): Promise<Response | undefined> {
  if (request.method !== "GET" && request.method !== "HEAD") return;
  const { pathname } = new URL(request.url);
  if (!pathname.startsWith(base)) return;
  let segments: string[];
  try {
    segments = decodeURIComponent(pathname.slice(base.length)).split("/");
  } catch {
    return;
  }
  if (
    segments[0]?.toLowerCase() === "_forge" ||
    segments.some(
      (segment) =>
        !segment ||
        /[\\:\0]/.test(segment) ||
        /[. ]$/.test(segment) ||
        windowsDeviceName.test(segment),
    )
  )
    return;
  try {
    const directory = await realpath(resolve(root, "public"));
    const file = await realpath(join(directory, ...segments));
    if (!inside(directory, file) || !(await stat(file)).isFile()) return;
    const body = Bun.file(file);
    return new Response(request.method === "HEAD" ? null : body, {
      headers: {
        "content-type": body.type,
        "cache-control": "no-cache",
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return;
  }
}
