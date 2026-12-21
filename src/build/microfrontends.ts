import { resolve } from "node:path";

import type { ForgePluginHost } from "../core/plugin-host.ts";
import { buildProject } from "./bundler.ts";

export interface MicrofrontendMount {
  prefix: string;
  root: string;
  entry: string;
  pluginHost?: ForgePluginHost;
}

export interface MicrofrontendArtifact {
  readonly prefix: string;
  readonly html: Blob;
  readonly assets: ReadonlyMap<string, Blob>;
}

const assetSegment = "_forge-assets";
const artifactOrigin = "https://forge.invalid";

function normalizePrefix(prefix: string): string {
  if (prefix === "/") return prefix;
  const normalized = prefix.replace(/\/$/, "");
  if (
    !normalized.startsWith("/") ||
    normalized
      .slice(1)
      .split("/")
      .some(
        (segment) =>
          !/^[a-z\d._~-]+$/i.test(segment) ||
          segment === "." ||
          segment === ".." ||
          segment === assetSegment,
      )
  ) {
    throw new Error(`Invalid microfrontend mount prefix: ${prefix}`);
  }
  return normalized;
}

function outputPath(path: string): string {
  const segments = path.replaceAll("\\", "/").replace(/^\.\//, "").split("/");
  if (
    segments.some(
      (segment) => !segment || segment === "." || segment === ".." || segment.includes(":"),
    )
  ) {
    throw new Error(`Invalid microfrontend artifact path: ${path}`);
  }
  return `/${segments.map(encodeURIComponent).join("/")}`;
}

async function buildMount(
  mount: MicrofrontendMount,
  prefix: string,
): Promise<MicrofrontendArtifact> {
  const root = resolve(mount.root);
  const entry = resolve(root, mount.entry);
  const result = await buildProject({
    entrypoints: [entry],
    outdir: resolve(root, "dist"),
    target: "browser",
    splitting: true,
    write: false,
    root,
    pluginHost: mount.pluginHost,
  }).catch((cause: unknown) => {
    throw new Error(`Microfrontend build failed for ${prefix}: ${entry}`, { cause });
  });
  if (!result.success) {
    throw new AggregateError(result.logs, `Microfrontend build failed for ${prefix}: ${entry}`);
  }
  const [page, ...otherPages] = result.outputs.filter((output) =>
    output.type.startsWith("text/html"),
  );
  if (!page || otherPages.length) {
    throw new Error(`Microfrontend ${prefix} must emit exactly one HTML document: ${entry}`);
  }

  const assetBase = `${prefix === "/" ? "" : prefix}/${assetSegment}`;
  const assets = new Map<string, Blob>();
  for (const output of result.outputs) {
    if (output !== page) assets.set(`${assetBase}${outputPath(output.path)}`, output);
  }

  const pageURL = new URL(outputPath(page.path), artifactOrigin);
  const rewriter = new HTMLRewriter();
  for (const [selector, attribute] of [
    ["[src]", "src"],
    ["link[href]", "href"],
    ["video[poster]", "poster"],
  ] as const) {
    rewriter.on(selector, {
      element(element) {
        const reference = element.getAttribute(attribute)?.trim();
        if (
          !reference ||
          /^(?:[a-z][a-z\d+.-]*:|\/\/|[?#])/i.test(reference) ||
          reference.includes("\\")
        )
          return;
        const url = new URL(reference, pageURL);
        const mounted = `${assetBase}${url.pathname}`;
        if (url.origin === pageURL.origin && assets.has(mounted)) {
          element.setAttribute(attribute, `${mounted}${url.search}${url.hash}`);
        }
      },
    });
  }
  const html = await rewriter.transform(new Response(page)).blob();
  return { prefix, html, assets };
}

export async function buildMicrofrontends(
  mounts: readonly MicrofrontendMount[],
): Promise<readonly MicrofrontendArtifact[]> {
  const prefixes = new Set<string>();
  const builds = mounts.map((mount) => {
    const prefix = normalizePrefix(mount.prefix);
    if (prefixes.has(prefix)) throw new Error(`Duplicate microfrontend mount prefix: ${prefix}`);
    prefixes.add(prefix);
    return { mount, prefix };
  });
  const artifacts: MicrofrontendArtifact[] = [];
  for (const { mount, prefix } of builds) artifacts.push(await buildMount(mount, prefix));
  return artifacts;
}

export function createMicrofrontendFetch(
  artifacts: readonly MicrofrontendArtifact[],
): (request: Request) => Response {
  const routes = new Map<string, Blob>();
  for (const { prefix, html, assets } of artifacts) {
    routes.set(prefix, html);
    if (prefix !== "/") routes.set(`${prefix}/`, html);
    for (const [path, asset] of assets) routes.set(path, asset);
  }

  return (request) => {
    const artifact = routes.get(new URL(request.url).pathname);
    if (!artifact) return new Response("Not Found", { status: 404 });
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    return new Response(request.method === "HEAD" ? null : artifact, {
      headers: {
        "content-type": artifact.type || "application/octet-stream",
        "content-length": String(artifact.size),
        "x-content-type-options": "nosniff",
      },
    });
  };
}
