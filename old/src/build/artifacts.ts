export interface ArtifactResult {
  kind: "bundle" | "aot" | "declaration";
  path: string;
}

export async function emitBundle(entrypoint: string, outdir: string): Promise<ArtifactResult[]> {
  const result = await Bun.build({ entrypoints: [entrypoint], outdir, target: "bun", dts: true });
  return result.outputs.map((output) => ({
    kind: output.kind === "declaration" ? "declaration" : "bundle",
    path: output.path,
  }));
}

export async function emitAot(entrypoint: string, outfile: string): Promise<ArtifactResult> {
  const process = Bun.spawn(
    ["bun", "build", entrypoint, "--compile", "--aot", "--outfile", outfile],
    {
      stdout: "inherit",
      stderr: "inherit",
    },
  );
  const exitCode = await process.exited;
  if (exitCode !== 0) throw new Error(`AOT build failed with exit code ${exitCode}`);
  return { kind: "aot", path: outfile };
}
