import { lstat, mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const windowsDeviceName = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i;
const redirectStatuses = new Set([301, 302, 303, 307, 308]);
const maxResponseBytes = 8 * 1024 * 1024;
const maxResponseChunks = 16_384;
const maxCollectedLinks = 10_000;
const requestTimeoutMs = 30_000;

type StartHandler = {
  fetch(request: Request): Response | Promise<Response>;
  prerender?(request: Request): Response | Promise<Response>;
};

async function readBody(
  response: Response,
  path: string,
  signal: AbortSignal,
): Promise<ArrayBuffer> {
  if (!response.body) return new ArrayBuffer(0);
  const reader = response.body.getReader();
  let body = new Uint8Array(0);
  let size = 0;
  let chunks = 0;
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (signal.aborted) throw signal.reason;
      if (done) break;
      if (++chunks > maxResponseChunks)
        throw new Error(
          `Cannot prerender Start path ${path}: response chunks exceeds ${maxResponseChunks}`,
        );
      const nextSize = size + value.byteLength;
      if (nextSize > maxResponseBytes)
        throw new Error(
          `Cannot prerender Start path ${path}: response body exceeds ${maxResponseBytes} bytes`,
        );
      if (nextSize > body.byteLength) {
        const expanded = new Uint8Array(
          Math.min(maxResponseBytes, Math.max(nextSize, body.byteLength * 2)),
        );
        expanded.set(body);
        body = expanded;
      }
      body.set(value, size);
      size = nextSize;
    }
    return body.slice(0, size).buffer;
  } catch (error) {
    cancel();
    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

async function requestPage(
  handler: StartHandler,
  requestPath: string,
  path: string,
): Promise<{ response: Response; body: ArrayBuffer | undefined }> {
  const controller = new AbortController();
  const request = new Request(new URL(requestPath, "http://localhost"), {
    headers: { accept: "text/html" },
    redirect: "manual",
    signal: controller.signal,
  });
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error(`Cannot prerender Start path ${path}: request timed out`);
      reject(error);
      controller.abort(error);
    }, requestTimeoutMs);
  });
  const operation = (async () => {
    const response = await (handler.prerender
      ? handler.prerender(request)
      : handler.fetch(request));
    if (controller.signal.aborted) {
      void response.body?.cancel().catch(() => {});
      throw controller.signal.reason;
    }
    const mime = response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
    let body: ArrayBuffer | undefined;
    if (response.status === 200 && !response.redirected && mime === "text/html") {
      body = await readBody(response, path, controller.signal);
    } else {
      void response.body?.cancel().catch(() => {});
      controller.abort(new Error(`Cannot prerender Start path ${path}: response discarded`));
    }
    return { response, body };
  })();
  try {
    return await Promise.race([operation, timeout]);
  } catch (error) {
    controller.abort(error);
    throw error;
  } finally {
    clearTimeout(timer!);
  }
}

function pathSegments(path: string) {
  if (path === "/") return [];
  const segments = path.slice(1).replace(/\/$/, "").split("/");
  if (
    !path.startsWith("/") ||
    segments.some(
      (segment) =>
        !segment ||
        segment === "." ||
        segment === ".." ||
        /[^A-Za-z0-9._-]/.test(segment) ||
        segment.endsWith(".") ||
        windowsDeviceName.test(segment),
    )
  ) {
    throw new Error(`Invalid Start prerender path: ${JSON.stringify(path)}`);
  }
  return segments;
}

async function outputStat(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw new Error(`Cannot inspect Start prerender output: ${path}`, {
      cause: error,
    });
  }
}

async function checkOutput(outdir: string, segments: string[], createDirectories: boolean) {
  if (!(await outputStat(outdir))?.isDirectory()) {
    throw new Error(`Start prerender output root must be an existing directory: ${outdir}`);
  }
  let directory = outdir;
  for (const segment of ["public", ...segments]) {
    directory = join(directory, segment);
    const stat = await outputStat(directory);
    if (stat && !stat.isDirectory()) {
      throw new Error(`Start prerender output directory is blocked: ${directory}`);
    }
    if (!stat && createDirectories) await mkdir(directory);
  }
  const file = join(directory, "index.html");
  if (await outputStat(file)) throw new Error(`Start prerender output already exists: ${file}`);
  return file;
}

function safeHref(href: string): boolean {
  const rawPath = href.split(/[?#]/, 1)[0] ?? "";
  return !!href && !/\\|%(?:2e|2f|5c)|\/\.{1,2}(?:\/|$)/i.test(rawPath);
}

function internalPath(href: string, base: URL): string | undefined {
  if (!safeHref(href)) return undefined;
  try {
    const url = new URL(href, base);
    if (url.origin !== "http://localhost" || url.username || url.password) return undefined;
    pathSegments(url.pathname);
    return url.pathname;
  } catch {
    return undefined;
  }
}

function decodeHref(value: string): string | undefined {
  let unknown = false;
  const named: Record<string, string> = {
    amp: "&",
    apos: "'",
    colon: ":",
    gt: ">",
    hyphen: "-",
    lowbar: "_",
    lt: "<",
    num: "#",
    period: ".",
    quest: "?",
    quot: '"',
    sol: "/",
  };
  const decoded = value.replace(
    /&(#(?:x[0-9a-f]+|[0-9]+);?|[a-z][a-z0-9]*;)/gi,
    (match, entity: string) => {
      if (entity.startsWith("#")) {
        const number = entity.slice(1).replace(/;$/, "");
        const codepoint =
          number[0]?.toLowerCase() === "x"
            ? Number.parseInt(number.slice(1), 16)
            : Number.parseInt(number, 10);
        if (codepoint > 0 && codepoint <= 0x10ffff && !(codepoint >= 0xd800 && codepoint <= 0xdfff))
          return String.fromCodePoint(codepoint);
      } else {
        const name = entity.slice(0, -1);
        if (Object.hasOwn(named, name)) return named[name]!;
      }
      unknown = true;
      return match;
    },
  );
  return unknown ? undefined : decoded;
}

async function crawlPaths(body: ArrayBuffer, path: string): Promise<string[]> {
  const paths = new Set<string>();
  const documentUrl = new URL(path, "http://localhost");
  const hrefs: string[] = [];
  let baseHref: string | undefined;
  const response = new HTMLRewriter()
    .on("base[href]", {
      element(element) {
        if (baseHref === undefined) baseHref = element.getAttribute("href") ?? "";
      },
    })
    .on("a[href]", {
      element(element) {
        const attribute = element.getAttribute("href");
        const href = attribute && decodeHref(attribute)?.trim();
        if (href) {
          if (hrefs.length >= maxCollectedLinks)
            throw new Error(`Start prerender collected links exceeds ${maxCollectedLinks}`);
          hrefs.push(href);
        }
      },
    })
    .transform(new Response(body));
  await response.arrayBuffer();
  let base = documentUrl;
  if (baseHref !== undefined) {
    const href = decodeHref(baseHref)?.trim();
    if (href === undefined) {
      base = new URL("http://invalid.invalid");
    } else if (href) {
      try {
        base = safeHref(href) ? new URL(href, documentUrl) : new URL("http://invalid.invalid");
      } catch {
        base = new URL("http://invalid.invalid");
      }
    }
  }
  for (const href of hrefs) {
    const discovered = internalPath(href, base);
    if (discovered && !/\.css$/i.test(discovered)) paths.add(discovered);
  }
  return [...paths].sort();
}

export async function prerenderStartPaths({
  outdir,
  handler,
  paths,
  crawlLinks = false,
  maxPages = 1000,
  maxRedirects = 5,
  basepath,
}: {
  outdir: string;
  handler: StartHandler;
  paths: readonly string[];
  crawlLinks?: boolean;
  maxPages?: number;
  maxRedirects?: number;
  /** Router basepath: requests and discovered links use it; output paths omit it. */
  basepath?: string;
}): Promise<void> {
  const prefix = basepath?.replace(/^\/|\/$/g, "") ? `/${basepath.replace(/^\/|\/$/g, "")}` : "";
  const underBase = (path: string) => !prefix || path === prefix || path.startsWith(`${prefix}/`);
  const withBase = (path: string) => (underBase(path) && prefix ? path : prefix + path);
  const withoutBase = (path: string) => path.slice(prefix.length) || "/";
  if (!Number.isSafeInteger(maxPages) || maxPages < 1)
    throw new Error("Start prerender maxPages must be a positive safe integer");
  if (!Number.isSafeInteger(maxRedirects) || maxRedirects < 0)
    throw new Error("Start prerender maxRedirects must be a non-negative safe integer");
  if (paths.length > maxPages) throw new Error(`Start prerender maxPages exceeded: ${maxPages}`);
  const root = resolve(outdir);
  const outputFiles = new Map<string, string>();
  const pages = paths.map((path) => {
    const segments = pathSegments(path);
    const file = [...segments, "index.html"].join("/").toLowerCase();
    if (outputFiles.has(file)) throw new Error(`Start prerender output collision for ${path}`);
    outputFiles.set(file, path.replace(/\/$/, "") || "/");
    return { path, segments };
  });

  for (const { path, segments } of pages) {
    let parent = "";
    for (const segment of segments) {
      parent += segment.toLowerCase();
      if (outputFiles.has(parent)) throw new Error(`Start prerender output collision for ${path}`);
      parent += "/";
    }
    await checkOutput(root, segments, false);
  }

  for (let index = 0; index < pages.length; index++) {
    const { path, segments } = pages[index]!;
    let requestPath = withBase(path);
    const redirects = new Set([path.replace(/\/$/, "") || "/"]);
    let response: Response;
    let body: ArrayBuffer | undefined;
    for (let count = 0; ; count++) {
      ({ response, body } = await requestPage(handler, requestPath, path));
      if (!crawlLinks || !redirectStatuses.has(response.status)) break;
      const location = response.headers.get("location")?.trim();
      const target = location && internalPath(location, new URL(requestPath, "http://localhost"));
      const canonical = target?.replace(/\/$/, "") || "/";
      if (!target || /\.css$/i.test(target) || count >= maxRedirects || redirects.has(canonical))
        throw new Error(`Cannot prerender Start path ${path}: invalid or excessive redirect`);
      redirects.add(canonical);
      requestPath = target;
    }
    const mime = response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
    const refusal =
      redirectStatuses.has(response.status) || response.redirected
        ? `redirect (${response.status})`
        : response.status !== 200
          ? `HTTP ${response.status}`
          : mime !== "text/html"
            ? "expected text/html"
            : undefined;
    if (refusal) {
      throw new Error(`Cannot prerender Start path ${path}: ${refusal}`);
    }

    if (crawlLinks) {
      for (const link of await crawlPaths(body!, requestPath)) {
        if (!underBase(link)) continue;
        const discovered = withoutBase(link);
        const discoveredSegments = pathSegments(discovered);
        const output = [...discoveredSegments, "index.html"].join("/").toLowerCase();
        const canonical = discovered.replace(/\/$/, "") || "/";
        const existing = outputFiles.get(output);
        if (existing === canonical) continue;
        if (
          existing ||
          [...outputFiles.keys()].some(
            (file) => file.startsWith(`${output}/`) || output.startsWith(`${file}/`),
          )
        )
          throw new Error(`Start prerender output collision for ${discovered}`);
        if (pages.length >= maxPages)
          throw new Error(`Start prerender maxPages exceeded: ${maxPages}`);
        await checkOutput(root, discoveredSegments, false);
        outputFiles.set(output, canonical);
        pages.push({ path: discovered, segments: discoveredSegments });
      }
    }
    const file = await checkOutput(root, segments, true);
    try {
      await writeFile(file, new Uint8Array(body!), { flag: "wx" });
    } catch (error) {
      throw new Error(`Cannot write Start prerender output: ${file}`, {
        cause: error,
      });
    }
  }
}
