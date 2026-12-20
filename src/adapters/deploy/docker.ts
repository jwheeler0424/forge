import type { TopologyConfig } from "../../config/types.ts";

export class DockerDeployAdapter {
  constructor(private readonly root: string) {}

  async emit(topology: TopologyConfig): Promise<Record<string, string>> {
    const services: Record<string, string> = {};
    for (const [name, service] of Object.entries(topology.services)) {
      services[name] =
        `    build:\n      context: .\n      dockerfile: Dockerfile\n    ports:\n      - "${service.port ?? 3000}:${service.port ?? 3000}"\n    healthcheck:\n      test: ["CMD", "bun", "-e", "fetch('http://127.0.0.1:${service.port ?? 3000}/').then(r => r.ok).catch(() => false)"]\n      interval: 10s\n      timeout: 3s\n      retries: 5`;
    }

    const compose = `services:\n${Object.entries(services)
      .map(([name, body]) => `  ${name}:\n${body}`)
      .join("\n")}\n`;
    const dockerfile = `FROM oven/bun:1.5\nWORKDIR /app\nCOPY . .\nRUN bun install --frozen-lockfile\nCMD [\"bun\", \"run\", \"start\"]\n`;

    await Bun.write(`${this.root}/Dockerfile`, dockerfile);
    await Bun.write(`${this.root}/compose.yaml`, compose);
    return { Dockerfile: dockerfile, "compose.yaml": compose };
  }
}
