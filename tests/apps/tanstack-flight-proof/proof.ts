import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { createTanStackFlightModules } from "../../../src/plugins/tanstack-flight-modules";

const root = import.meta.dir;
const boundary = {
  id: "counter",
  source: join(root, "counter.tsx"),
  exports: ["Counter", "default"],
  artifact: "counter.mjs",
};
const modules = createTanStackFlightModules({ root, boundaries: [boundary] });

export async function startProof() {
  const node = Bun.which("node");
  if (!node) throw new Error("Node is required for the RSC and SSR graphs");
  const directory = await mkdtemp(join(tmpdir(), "forge-tanstack-flight-"));
  const processes = new Set<Bun.Subprocess>();
  try {
    const assets = new Map<string, Bun.BuildArtifact>();
    for (const graph of ["browser", "ssr", "rsc"] as const) {
      const build = await Bun.build({
        root,
        outdir: join(directory, graph),
        entrypoints: [join(root, `${graph}.tsx`), ...(graph === "rsc" ? [] : [boundary.source])],
        target: graph === "browser" ? "browser" : "node",
        format: "esm",
        splitting: graph !== "rsc",
        loader: { ".css": "empty" },
        naming: { entry: "[name].mjs", chunk: "[name]-[hash].mjs" },
        conditions: graph === "rsc" ? ["react-server"] : [],
        define: { "process.env.NODE_ENV": '"production"' },
        plugins: [modules.plugin(graph)],
      });
      if (!build.success) throw new AggregateError(build.logs, `Unable to build ${graph}`);
      if (
        graph !== "rsc" &&
        !build.outputs.some(
          (output) => output.kind === "entry-point" && basename(output.path) === boundary.artifact,
        )
      ) {
        throw new Error(`Missing ${graph} manifest artifact: ${boundary.artifact}`);
      }
      if (graph === "browser")
        for (const output of build.outputs) assets.set(`/assets/${basename(output.path)}`, output);
    }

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

    const requests = new Map<string, number>();
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        const path = new URL(request.url).pathname;
        requests.set(path, (requests.get(path) ?? 0) + 1);
        const asset = assets.get(path);
        if (asset) return new Response(asset, { headers: { "content-type": "text/javascript" } });
        if (path === "/favicon.ico") return new Response(null, { status: 204 });
        if (!["/", "/flight", "/unknown", "/import-map"].includes(path))
          return new Response(null, { status: 404 });
        const encoder = run("rsc", undefined, [path]);
        if (path !== "/")
          return new Response(encoder.stdout, { headers: { "content-type": "text/x-component" } });
        const renderer = run("ssr", encoder.stdout);
        const [html, encoded, rendered] = await Promise.all([
          new Response(renderer.stdout).text(),
          encoder.exited,
          renderer.exited,
        ]);
        if (encoded !== 0 || rendered !== 0)
          return new Response(`Flight/SSR failed (${encoded}/${rendered})`, { status: 500 });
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
