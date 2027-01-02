import { resolve } from "node:path";

export const TOPOLOGY_OUTPUT = "dist/topology";

export interface TopologyManifest {
  version: 1;
  protocol: "http";
  services: { name: string; entry: string; port: number }[];
}

export interface RunTopologyOptions {
  services?: readonly string[];
  signal?: AbortSignal;
}

export function topologyServiceEntry(name: string): string {
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(name) || /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(name)) {
    throw new Error(`Invalid production service name: ${name}`);
  }
  return `${name}/server.js`;
}

async function loadManifest(outdir: string): Promise<TopologyManifest> {
  try {
    const manifest = (await Bun.file(resolve(outdir, "manifest.json")).json()) as TopologyManifest;
    if (
      manifest.version !== 1 ||
      manifest.protocol !== "http" ||
      !Array.isArray(manifest.services) ||
      manifest.services.length === 0
    ) {
      throw new Error("Expected a version 1 local HTTP manifest with at least one service");
    }
    const names = new Set<string>();
    const ports = new Set<number>();
    for (const service of manifest.services) {
      if (
        typeof service?.name !== "string" ||
        service.entry !== topologyServiceEntry(service.name) ||
        !Number.isInteger(service.port) ||
        service.port < 1 ||
        service.port > 65535 ||
        names.has(service.name.toLowerCase()) ||
        ports.has(service.port)
      ) {
        throw new Error("Invalid or duplicate service in manifest");
      }
      names.add(service.name.toLowerCase());
      ports.add(service.port);
    }
    return manifest;
  } catch (error) {
    throw new Error(
      `Cannot load production topology manifest in ${outdir}; build the topology first`,
      { cause: error },
    );
  }
}

export async function runTopology(root: string, options: RunTopologyOptions = {}): Promise<void> {
  const { signal } = options;
  if (signal?.aborted) return;
  const outdir = resolve(root, TOPOLOGY_OUTPUT);
  const manifest = await loadManifest(outdir);
  const names = new Set(options.services);
  for (const name of names) {
    if (!manifest.services.some((service) => service.name === name)) {
      throw new Error(`Unknown production service: ${name}`);
    }
  }
  const selected = manifest.services.filter(
    (service) => names.size === 0 || names.has(service.name),
  );
  for (const service of selected) {
    if (!(await Bun.file(resolve(outdir, service.entry)).exists())) {
      throw new Error(
        `Missing production bundle for service ${service.name}; build the topology again`,
      );
    }
  }
  if (signal?.aborted) return;

  let stop!: () => void;
  const stopped = new Promise<void>((done) => {
    stop = done;
  });
  const children: { name: string; process: ReturnType<typeof Bun.spawn> }[] = [];
  signal?.addEventListener("abort", stop, { once: true });
  try {
    for (const { name, entry } of selected) {
      const child = Bun.spawn([process.execPath, resolve(outdir, entry)], {
        cwd: resolve(root),
        stdin: "ignore",
        stdout: "inherit",
        stderr: "inherit",
      });
      children.push({ name, process: child });
    }
    await Promise.race([
      stopped,
      ...children.map(({ name, process: child }) =>
        child.exited.then((code) => {
          throw new Error(
            `Production service ${name} exited unexpectedly (${child.signalCode ?? code})`,
          );
        }),
      ),
    ]);
  } finally {
    signal?.removeEventListener("abort", stop);
    const terminate = (signal: "SIGTERM" | "SIGKILL") => {
      for (const { process: child } of children) {
        if (child.exitCode === null && child.signalCode === null) child.kill(signal);
      }
    };
    terminate(process.platform === "win32" ? "SIGKILL" : "SIGTERM");
    const deadline = setTimeout(() => terminate("SIGKILL"), 1000);
    try {
      await Promise.allSettled(children.map(({ process: child }) => child.exited));
    } finally {
      clearTimeout(deadline);
    }
  }
}
