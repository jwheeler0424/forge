import type { TopologyConfig } from "../config/types.ts";
import { relative, resolve } from "node:path";

const fetchAdapter = `function serviceFetch(service, name) {
  if (typeof service === "function") return service;
  if (typeof service?.fetch === "function") return service.fetch.bind(service);
  throw new TypeError("Service " + name + " must default-export a Fetch handler");
}`;

export class TopologyCompiler {
  constructor(private readonly root: string) {}

  async emit(topology: TopologyConfig): Promise<void> {
    const outdir = `${this.root}/dist`;
    const services = Object.entries(topology.services);
    const importPath = (from: string, entry: string) =>
      JSON.stringify(`./${relative(from, resolve(this.root, entry)).replaceAll("\\", "/")}`);

    if (topology.mode === "monolith") {
      const imports = services
        .map(
          ([, service], index) =>
            `import service${index} from ${importPath(outdir, service.entry)};`,
        )
        .join("\n");
      const routes = services
        .map(
          ([name], index) =>
            `  [${JSON.stringify(`/${name}`)}, serviceFetch(service${index}, ${JSON.stringify(name)})],`,
        )
        .join("\n");
      await Bun.write(
        `${outdir}/monolith.ts`,
        `${imports}\n\n${fetchAdapter}\n\nconst routes = [\n${routes}\n];\n\nexport default {\n  fetch(request) {\n    const pathname = new URL(request.url).pathname;\n    for (const [prefix, fetch] of routes) {\n      if (pathname === prefix || pathname.startsWith(prefix + "/")) return fetch(request);\n    }\n    return new Response("Not Found", { status: 404 });\n  },\n};\n`,
      );
    } else {
      for (const [name, service] of services) {
        await Bun.write(
          `${outdir}/${name}/entry.ts`,
          `import handler from ${importPath(`${outdir}/${name}`, service.entry)};\n\n${fetchAdapter}\n\nexport const service = ${JSON.stringify(name)};\nexport const entry = ${JSON.stringify(service.entry)};\nexport const transport = ${JSON.stringify(service.transport ?? "in-process")};\n\nexport default { port: ${service.port ?? 3000}, fetch: serviceFetch(handler, service) };\n`,
        );
      }

      await Bun.write(`${outdir}/topology.manifest.json`, JSON.stringify(topology, null, 2));
    }
  }
}
