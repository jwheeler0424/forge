import type { TopologyConfig } from "../config/types.ts";

export class TopologyCompiler {
  constructor(private readonly root: string) {}

  async emit(topology: TopologyConfig): Promise<void> {
    const outdir = `${this.root}/dist`;

    if (topology.mode === "monolith") {
      const routes = Object.entries(topology.services)
        .map(
          ([name, service]) =>
            `  "${name}": { workspace: ${JSON.stringify(service.workspace)}, entry: ${JSON.stringify(service.entry)} },`,
        )
        .join("\n");
      await Bun.write(
        `${outdir}/monolith.ts`,
        `const services = {\n${routes}\n};\n\nBun.serve({\n  port: 3000,\n  fetch(request) {\n    const pathname = new URL(request.url).pathname;\n    for (const [name, service] of Object.entries(services)) {\n      if (pathname === "/" + name || pathname.startsWith("/" + name + "/")) {\n        return Response.json({ service: name, entry: service.entry, pathname });\n      }\n    }\n    return new Response("Not Found", { status: 404 });\n  },\n});\n`,
      );
    } else {
      for (const [name, service] of Object.entries(topology.services)) {
        await Bun.write(
          `${outdir}/${name}/entry.ts`,
          `import entry from ${JSON.stringify(`${this.root}/${service.entry}`)};\n\nexport const service = ${JSON.stringify(name)};\nexport const entry = ${JSON.stringify(service.entry)};\nexport const transport = ${JSON.stringify(service.transport ?? "in-process")};\n\nBun.serve({ port: ${service.port ?? 3000}, fetch: entry });\n`,
        );
      }

      await Bun.write(`${outdir}/topology.manifest.json`, JSON.stringify(topology, null, 2));
    }
  }
}
