import type { TopologyConfig } from "../../config/types.ts";

export class StandaloneDeployAdapter {
  constructor(private readonly root: string) {}

  async emit(topology: TopologyConfig): Promise<string[]> {
    const outputs: string[] = [];
    for (const [name, service] of Object.entries(topology.services)) {
      if (service.artifact === "bundle" || topology.artifact === "bundle") continue;
      const outfile = `${this.root}/dist/${name}/${name}`;
      const process = Bun.spawn(
        [
          "bun",
          "build",
          `${this.root}/${service.entry}`,
          "--compile",
          "--aot",
          "--outfile",
          outfile,
        ],
        {
          stdout: "inherit",
          stderr: "inherit",
        },
      );
      const exitCode = await process.exited;
      if (exitCode !== 0)
        throw new Error(`AOT build failed for ${name} with exit code ${exitCode}`);
      outputs.push(outfile);
    }
    return outputs;
  }
}
