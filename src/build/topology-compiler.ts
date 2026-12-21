import type { TopologyConfig } from "../config/types.ts";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { relative, resolve } from "node:path";
import { buildProject } from "./bundler.ts";
import type { ForgePluginHost } from "../core/plugin-host.ts";
import {
  TOPOLOGY_OUTPUT,
  topologyServiceEntry,
  type TopologyManifest,
} from "./topology-runtime.ts";

const fetchAdapter = `function serviceFetch(service, name) {
  if (typeof service === "function") return service;
  if (typeof service?.fetch === "function") return service.fetch.bind(service);
  throw new TypeError("Service " + name + " must default-export a Fetch handler");
}`;

export class TopologyCompiler {
  constructor(private readonly root: string) {}

  async build(topology: TopologyConfig, pluginHost?: ForgePluginHost): Promise<TopologyManifest> {
    if (topology.mode !== "microservices") {
      throw new Error("Production service bundles require microservices mode");
    }
    const services = Object.entries(topology.services);
    if (services.length === 0) throw new Error("No microservices configured");

    const names = new Set<string>();
    const ports = new Set<number>();
    for (const [name, service] of services) {
      topologyServiceEntry(name);
      if (names.has(name.toLowerCase())) throw new Error(`Duplicate service name: ${name}`);
      names.add(name.toLowerCase());
      const artifact = service.artifact ?? topology.artifact;
      if (artifact !== "bundle") {
        throw new Error(`Service ${name}: unsupported production artifact ${artifact}; use bundle`);
      }
      if (service.transport !== undefined && service.transport !== "in-process") {
        throw new Error(
          `Service ${name}: unsupported production transport ${service.transport}; only local Fetch HTTP is supported`,
        );
      }
      if (service.port !== undefined) {
        if (!Number.isInteger(service.port) || service.port < 1 || service.port > 65535) {
          throw new Error(`Service ${name}: invalid port ${service.port}`);
        }
        if (ports.has(service.port))
          throw new Error(`Service ${name}: duplicate port ${service.port}`);
        ports.add(service.port);
      }
    }

    let nextPort = 3000;
    const manifest: TopologyManifest = {
      version: 1,
      protocol: "http",
      services: services.map(([name, service]) => {
        if (service.port !== undefined)
          return { name, entry: topologyServiceEntry(name), port: service.port };
        while (ports.has(nextPort)) nextPort++;
        if (nextPort > 65535) throw new Error(`Service ${name}: no default port available`);
        return { name, entry: topologyServiceEntry(name), port: nextPort++ };
      }),
    };

    const outdir = resolve(this.root, TOPOLOGY_OUTPUT);
    await mkdir(outdir, { recursive: true });
    const staging = await mkdtemp(resolve(outdir, ".build-"));
    try {
      const bundles = [];
      for (const service of manifest.services) {
        const entry = resolve(this.root, topology.services[service.name]!.entry);
        const importPath = `./${relative(staging, entry).replaceAll("\\", "/")}`;
        const wrapper = resolve(staging, "server.ts");
        await Bun.write(
          wrapper,
          `import handler from ${JSON.stringify(importPath)};

${fetchAdapter}

const server = Bun.serve({ hostname: "127.0.0.1", port: ${service.port}, fetch: serviceFetch(handler, ${JSON.stringify(service.name)}) });
console.log(${JSON.stringify(`${service.name} listening at `)} + server.url);
`,
        );
        const result = await buildProject({
          entrypoints: [wrapper],
          outdir: staging,
          target: "bun",
          write: false,
          root: this.root,
          pluginHost,
        });
        const [bundle] = result.outputs;
        if (!result.success || !bundle) {
          throw new Error(`Failed to bundle service ${service.name}: ${result.logs.join("\n")}`);
        }
        if (result.outputs.length !== 1) {
          throw new Error(`Service ${service.name}: production builds must emit a single bundle`);
        }
        bundles.push({ entry: service.entry, bundle });
      }

      const manifestPath = resolve(outdir, "manifest.json");
      await rm(manifestPath, { force: true });
      for (const { entry, bundle } of bundles) await Bun.write(resolve(outdir, entry), bundle);
      await Bun.write(manifestPath, JSON.stringify(manifest, null, 2));
      return manifest;
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  }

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
