import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

const root = import.meta.dir;
const token = "forge:counter";
const counterArtifact = "counter.mjs";
const browserManifest = { [token]: `/assets/${counterArtifact}` };

function flightModules(graph: "browser" | "ssr" | "rsc"): Bun.BunPlugin {
  const codecs = {
    browser: [
      "virtual:tanstack-rsc-browser-decode",
      "react-server-dom-parcel/client.browser",
      "createFromReadableStream, createFromFetch",
    ],
    ssr: [
      "virtual:tanstack-rsc-ssr-decode",
      "react-server-dom-parcel/client.node",
      "createFromReadableStream",
    ],
    rsc: [
      "virtual:tanstack-rsc-runtime",
      "react-server-dom-parcel/server.node",
      "renderToReadableStream",
    ],
  };
  return {
    name: `forge-flight-${graph}`,
    setup(builder) {
      const [codecId, codec, exports] = codecs[graph];
      if (graph === "rsc") {
        builder.onResolve({ filter: /^\.\/counter\.tsx$/ }, () => ({
          path: "counter",
          namespace: "flight-proof",
        }));
      }
      builder.onResolve(
        {
          filter:
            /^virtual:(?:forge-flight-manifest|tanstack-rsc-(?:runtime|browser-decode|ssr-decode))$/,
        },
        ({ path }) => ({
          path,
          namespace: "flight-proof",
        }),
      );
      builder.onLoad({ filter: /.*/, namespace: "flight-proof" }, ({ path }) => {
        if (path === codecId)
          return {
            contents: `export { ${exports} } from ${JSON.stringify(codec)};`,
            resolveDir: root,
          };
        if (path === "counter" && graph === "rsc") {
          return {
            resolveDir: root,
            contents: `import { createClientReference } from "react-server-dom-parcel/server.node";
              const token = ${JSON.stringify(token)};
              export const Counter = createClientReference(token, "Counter", [token]);
              export default createClientReference(token, "default", [token]);`,
          };
        }
        if (path === "virtual:forge-flight-manifest" && graph !== "rsc") {
          return {
            contents:
              graph === "browser"
                ? `export default ${JSON.stringify(browserManifest)};`
                : `export default { ${JSON.stringify(token)}: new URL(${JSON.stringify(`./${counterArtifact}`)}, import.meta.url).href };`,
          };
        }
        throw new Error(`Unexpected ${path} import in the ${graph} graph`);
      });
    },
  };
}

async function buildGraph(graph: "browser" | "ssr" | "rsc", directory: string) {
  return Bun.build({
    root,
    entrypoints: [
      join(root, `${graph}.tsx`),
      ...(graph === "rsc" ? [] : [join(root, "counter.tsx")]),
    ],
    outdir: join(directory, graph),
    target: graph === "browser" ? "browser" : "node",
    conditions: graph === "rsc" ? ["react-server"] : [],
    format: "esm",
    splitting: graph !== "rsc",
    naming: { entry: "[name].mjs", chunk: "[name]-[hash].mjs" },
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [flightModules(graph)],
  });
}

export async function startProof(port = 0) {
  const node = Bun.which("node") ?? undefined;
  if (!node) throw new Error("Node is required for the Flight and SSR graphs");
  const directory = await mkdtemp(join(tmpdir(), "forge-flight-proof-"));
  const processes = new Set<Bun.Subprocess>();
  try {
    const browser = await buildGraph("browser", directory);
    const ssr = await buildGraph("ssr", directory);
    await buildGraph("rsc", directory);
    for (const graph of [browser, ssr]) {
      if (!graph.outputs.some((output) => basename(output.path) === counterArtifact)) {
        throw new Error(`Missing Flight manifest entry artifact: ${counterArtifact}`);
      }
    }
    const assets = new Map(
      browser.outputs.map((output) => [`/assets/${basename(output.path)}`, output]),
    );
    const requests = new Map<string, number>();

    function run(graph: "rsc" | "ssr", input?: ReadableStream<Uint8Array>, args: string[] = []) {
      const child = Bun.spawn([node!, join(directory, graph, `${graph}.mjs`), ...args], {
        stdin: input ?? "ignore",
        stdout: "pipe",
        stderr: "inherit",
      });
      processes.add(child);
      void child.exited.then(() => processes.delete(child));
      return child;
    }

    const server = Bun.serve({
      hostname: "127.0.0.1",
      port,
      async fetch(request) {
        const path = new URL(request.url).pathname;
        requests.set(path, (requests.get(path) ?? 0) + 1);
        const asset = assets.get(path);
        if (asset) return new Response(asset, { headers: { "content-type": "text/javascript" } });
        if (path === "/favicon.ico") return new Response(null, { status: 204 });
        if (path !== "/" && path !== "/flight" && path !== "/unknown") {
          return new Response(null, { status: 404 });
        }

        const encoder = run("rsc", undefined, path === "/unknown" ? ["unknown"] : []);
        if (path !== "/") {
          return new Response(encoder.stdout, { headers: { "content-type": "text/x-component" } });
        }
        const renderer = run("ssr", encoder.stdout);
        const [html, encoded, rendered] = await Promise.all([
          new Response(renderer.stdout).text(),
          encoder.exited,
          renderer.exited,
        ]);
        if (encoded !== 0 || rendered !== 0) {
          return new Response(`Flight/SSR process failed (${encoded}/${rendered})`, {
            status: 500,
          });
        }
        return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
      },
    });

    return {
      url: server.url,
      requests,
      async stop() {
        await server.stop(true);
        const active = [...processes];
        for (const child of active) child.kill();
        await Promise.all(active.map((child) => child.exited));
        await rm(directory, { recursive: true, force: true });
      },
    };
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}
