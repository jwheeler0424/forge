import { createHash } from "node:crypto";
import { copyFile, mkdir, open, readdir, realpath, stat } from "node:fs/promises";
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
  const stylesheet = async (
    file: string,
    check: (file: string, query: string) => Promise<string>,
  ) => {
    const pinned = new Map<string, Uint8Array<ArrayBuffer>>();
    let total = 0;
    const pin = async (path: string) => {
      const cached = pinned.get(path);
      if (cached) return cached;
      const canonical = await check(path, "url");
      const handle = await open(canonical, "r");
      try {
        const before = await handle.stat();
        if (!before.isFile() || before.size > 16 * 1024 * 1024)
          throw new Error(`Forge TanStack Start: could not verify stylesheet imports: ${file}`);
        const bytes = Buffer.alloc(before.size);
        const first = await handle.read(bytes, 0, bytes.length, 0);
        const verification = Buffer.alloc(before.size);
        const reread = await handle.read(verification, 0, verification.length, 0);
        const after = await handle.stat();
        const current = await stat(canonical);
        if (
          before.dev !== after.dev ||
          before.ino !== after.ino ||
          before.size !== after.size ||
          before.mtimeMs !== after.mtimeMs ||
          before.ctimeMs !== after.ctimeMs ||
          after.dev !== current.dev ||
          after.ino !== current.ino ||
          after.size !== current.size ||
          after.mtimeMs !== current.mtimeMs ||
          after.ctimeMs !== current.ctimeMs ||
          canonical !== (await check(path, "url")) ||
          first.bytesRead !== bytes.length ||
          reread.bytesRead !== bytes.length ||
          !bytes.equals(verification)
        )
          throw new Error(`Forge TanStack Start: stylesheet input changed: ${path}`);
        total += bytes.length;
        if (total > 64 * 1024 * 1024 || pinned.size >= 4096)
          throw new Error(`Forge TanStack Start: stylesheet snapshot exceeds limits: ${file}`);
        pinned.set(path, bytes);
        return bytes;
      } finally {
        await handle.close();
      }
    };
    await pin(file);
    const program = `
      const pending = new Map(); let next = 0;
      process.on("message", message => { const task = pending.get(message.id); pending.delete(message.id); message.error ? task.reject(new Error("invalid stylesheet input")) : task.resolve(message); });
      const request = data => new Promise((resolve, reject) => { const id = next++; pending.set(id, {resolve, reject}); process.send({id, ...data}); });
      const sources = new Map();
      const result = await Bun.build({entrypoints:[${JSON.stringify(file)}], write:false, target:"browser", naming:{entry:"asset-[hash].[ext]",asset:"asset-[hash].[ext]"}, plugins:[{name:"validated-css",setup(builder){
        builder.onResolve({filter:/.*/}, async args => {
          if (/^(?:https?:|\\/\\/|#|data:)/i.test(args.path)) return {path:args.path,external:true};
          const value = await request({path:args.path,importer:args.importer,kind:args.kind});
          sources.set(value.path, value.bytes);
          return {path:value.path,namespace:"validated",suffix:value.suffix};
        });
        builder.onLoad({filter:/.*/,namespace:"validated"}, args => ({contents:Buffer.from(sources.get(args.path),"base64"),loader:args.path.toLowerCase().endsWith(".css") ? "css" : "copy"}));
      }}]});
      if (!result.success) process.exit(1);
      const outputs = await Promise.all(result.outputs.map(async output => ({name:output.path.split(/[\\\\/]/).pop(),bytes:Buffer.from(await output.arrayBuffer()).toString("base64")})));
      process.stdout.write(JSON.stringify(outputs), () => process.exit(0));
    `;
    let failure: unknown;
    const build = Bun.spawn([process.execPath, "-e", program], {
      stdout: "pipe",
      stderr: "pipe",
      ipc(message, child) {
        void (async () => {
          try {
            const { id, path: requested, importer, kind } = message;
            const split = kind === "entry-point-build" ? -1 : requested.search(/[?#]/);
            const name = split < 0 ? requested : requested.slice(0, split);
            const suffix = split < 0 ? "" : requested.slice(split);
            if (kind !== "entry-point-build" && isAbsolute(name))
              throw new Error(`Forge TanStack Start: could not build stylesheet ${file}`);
            const bare =
              kind !== "entry-point-build" && kind !== "url-token" && !name.startsWith(".");
            if (bare && name.split(/[\\/]/).some((part: string) => part.startsWith(".")))
              throw new Error(`Forge TanStack Start: hidden files cannot be imported: ${name}`);
            if (
              bare &&
              (name === "server-only" || name.startsWith("server-only/") || isServerModule(name))
            )
              throw new Error(
                `Forge TanStack Start: server-only file in the browser graph: ${name}`,
              );
            const local = resolve(dirname(importer), name);
            let localFile: string | undefined;
            if (kind !== "entry-point-build" && kind !== "url-token") {
              for (const candidate of [local, `${local}.css`, join(local, "index.css")]) {
                if (
                  await stat(candidate).then(
                    (value) => value.isFile(),
                    () => false,
                  )
                ) {
                  localFile = candidate;
                  break;
                }
              }
            }
            const packageImport = bare && !localFile;
            const path =
              kind === "entry-point-build"
                ? file
                : packageImport
                  ? Bun.resolveSync(name, dirname(importer))
                  : (localFile ?? local);
            let packageRoot: string | undefined;
            if (packageImport) {
              const parts = name.split("/");
              const packageName = parts[0].startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
              for (let directory = dirname(importer); ;) {
                const candidate = join(directory, "node_modules", packageName);
                if (
                  await stat(candidate).then(
                    (value) => value.isDirectory(),
                    () => false,
                  )
                ) {
                  packageRoot = await realpath(candidate);
                  break;
                }
                const parent = dirname(directory);
                if (parent === directory) break;
                directory = parent;
              }
              if (!packageRoot || !inside(packageRoot, await realpath(path)))
                throw new Error(
                  `Forge TanStack Start: stylesheet import is outside its package: ${name}`,
                );
            }
            const packageMatch =
              /^(.*[/\\]node_modules[/\\](?:@[^/\\]+[/\\])?[^/\\]+)(?:[/\\]|$)/.exec(importer);
            if (
              importer &&
              !packageImport &&
              !inside(await realpath(packageMatch?.[1] ?? root), await realpath(path))
            )
              throw new Error(
                `Forge TanStack Start: stylesheet import is outside its boundary: ${importer}`,
              );
            if (!/\.css$/i.test(path) && !startAssetType(path))
              throw new Error(`Forge TanStack Start: could not build stylesheet ${file}`);
            const bytes = await pin(path);
            if (packageRoot && !inside(packageRoot, await realpath(path)))
              throw new Error(
                `Forge TanStack Start: stylesheet import is outside its package: ${name}`,
              );
            child.send({ id, path, suffix, bytes: Buffer.from(bytes).toString("base64") });
          } catch (error) {
            failure ??= error;
            child.send({ id: message.id, error: true });
          }
        })();
      },
    });
    const [code, output] = await Promise.all([
      build.exited,
      new Response(build.stdout).text(),
      new Response(build.stderr).text(),
    ]);
    if (failure) throw failure;
    if (code !== 0) throw new Error(`Forge TanStack Start: could not build stylesheet ${file}`);
    const outputs: { name: string; bytes: string }[] = JSON.parse(output);
    const css = outputs.find((output) => output.name.endsWith(".css"));
    if (!css) throw new Error(`Forge TanStack Start: could not build stylesheet ${file}`);
    for (const output of outputs) add(output.name, Buffer.from(output.bytes, "base64"));
    return `${prefix}${css.name}`;
  };

  function plugin(browser: boolean, watched?: Set<string>): BunPlugin {
    const checkedSources = new Map<string, string>();
    const checkedBytes = new Map<string, Uint8Array<ArrayBuffer>>();
    const check = async (file: string, query: string, requestedFile = file) => {
      const [canonicalRoot, canonical] = await Promise.all([realpath(root), realpath(file)]);
      const packageMatch = /^(.*[/\\]node_modules[/\\](?:@[^/\\]+[/\\])?[^/\\]+)(?:[/\\]|$)/.exec(
        file,
      );
      const dependency = !!packageMatch;
      const packageRoot = packageMatch && (await realpath(packageMatch[1]!));
      if (packageRoot && !inside(packageRoot, canonical)) {
        throw new Error(`Forge TanStack Start: asset import is outside its package: ${file}`);
      }
      if (!dependency && !inside(canonicalRoot, canonical)) {
        throw new Error(`Forge TanStack Start: asset import is outside the app: ${file}`);
      }
      const local = relative(canonicalRoot, canonical).replaceAll("\\", "/");
      const requested = relative(resolve(root), resolve(requestedFile)).replaceAll("\\", "/");
      const packageLocal = packageRoot && relative(packageRoot, canonical).replaceAll("\\", "/");
      const packageRequested =
        packageMatch && relative(packageMatch[1]!, requestedFile).replaceAll("\\", "/");
      const hidden = (path: string) => path.split("/").some((segment) => segment.startsWith("."));
      if (
        dependency
          ? hidden(packageLocal!) || hidden(packageRequested!)
          : hidden(local) || hidden(requested)
      ) {
        throw new Error(`Forge TanStack Start: hidden files cannot be imported: ${local}`);
      }
      // Anything but `?raw` publishes the file, even when only server code imports it.
      const serverOnly = (path: string) =>
        isServerModule(path.replace(/[^/]*server\.browser\.[cm]?[jt]sx?$/i, "browser.js"));
      if (
        (browser || query !== "raw") &&
        (dependency
          ? basename(packageMatch![1]!) === "server-only" ||
            serverOnly(packageLocal!) ||
            serverOnly(packageRequested!)
          : isServerModule(local) || isServerModule(requested))
      ) {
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
      return canonical;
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
          const requested = specifier!.startsWith(".")
            ? resolve(args.resolveDir || dirname(args.importer), specifier!)
            : resolved.path;
          await check(resolved.path, query, requested);
          return {
            path: resolved.path,
            namespace: `forge-start-${query || "url"}`,
          };
        });
        builder.onLoad({ filter: /.*/, namespace: "forge-start-raw" }, async ({ path }) => ({
          contents: `export default ${JSON.stringify(
            checkedSources.get(path) ?? (await Bun.file(path).text()),
          )};`,
          loader: "js",
        }));
        builder.onLoad({ filter: /.*/, namespace: "forge-start-url" }, async ({ path }) => {
          const url = /\.css$/i.test(path)
            ? await stylesheet(path, check)
            : emit(path, checkedBytes.get(path) ?? (await Bun.file(path).bytes()));
          return {
            contents: `export default ${JSON.stringify(url)};`,
            loader: "js",
          };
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
