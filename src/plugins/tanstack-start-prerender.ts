import { lstat, mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const windowsDeviceName = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i;
const redirectStatuses = new Set([301, 302, 303, 307, 308]);

function pathSegments(path: string) {
  if (path === "/") return [];
  const segments = path.slice(1).replace(/\/$/, "").split("/");
  if (
    !path.startsWith("/") ||
    segments.some(
      (segment) =>
        !segment ||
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

async function checkOutput(
  outdir: string,
  segments: string[],
  createDirectories: boolean,
) {
  if (!(await outputStat(outdir))?.isDirectory()) {
    throw new Error(
      `Start prerender output root must be an existing directory: ${outdir}`,
    );
  }
  let directory = outdir;
  for (const segment of ["public", ...segments]) {
    directory = join(directory, segment);
    const stat = await outputStat(directory);
    if (stat && !stat.isDirectory()) {
      throw new Error(
        `Start prerender output directory is blocked: ${directory}`,
      );
    }
    if (!stat && createDirectories) await mkdir(directory);
  }
  const file = join(directory, "index.html");
  if (await outputStat(file))
    throw new Error(`Start prerender output already exists: ${file}`);
  return file;
}

export async function prerenderStartPaths({
  outdir,
  handler,
  paths,
}: {
  outdir: string;
  handler: { fetch(request: Request): Response | Promise<Response> };
  paths: readonly string[];
}): Promise<void> {
  const root = resolve(outdir);
  const outputFiles = new Set<string>();
  const pages = paths.map((path) => {
    const segments = pathSegments(path);
    const file = [...segments, "index.html"].join("/").toLowerCase();
    if (outputFiles.has(file))
      throw new Error(`Start prerender output collision for ${path}`);
    outputFiles.add(file);
    return { path, segments };
  });

  for (const { path, segments } of pages) {
    let parent = "";
    for (const segment of segments) {
      parent += segment.toLowerCase();
      if (outputFiles.has(parent))
        throw new Error(`Start prerender output collision for ${path}`);
      parent += "/";
    }
    await checkOutput(root, segments, false);
  }

  for (const { path, segments } of pages) {
    const request = new Request(new URL(path, "http://localhost"), {
      headers: { accept: "text/html" },
      redirect: "manual",
    });
    const response = await handler.fetch(request);
    const mime = response.headers
      .get("content-type")
      ?.split(";", 1)[0]
      ?.trim()
      .toLowerCase();
    const refusal =
      redirectStatuses.has(response.status) || response.redirected
        ? `redirect (${response.status})`
        : response.status !== 200
          ? `HTTP ${response.status}`
          : mime !== "text/html"
            ? "expected text/html"
            : undefined;
    if (refusal) {
      void response.body?.cancel().catch(() => {});
      throw new Error(`Cannot prerender Start path ${path}: ${refusal}`);
    }

    const body = await response.arrayBuffer();
    const file = await checkOutput(root, segments, true);
    try {
      await writeFile(file, new Uint8Array(body), { flag: "wx" });
    } catch (error) {
      throw new Error(`Cannot write Start prerender output: ${file}`, {
        cause: error,
      });
    }
  }
}
