export interface TypeScriptBridge {
  available: boolean;
  kind: "typescript-7" | "bun-check";
  check(args?: string[]): Promise<number>;
}

export async function createTypeScriptBridge(): Promise<TypeScriptBridge> {
  try {
    const syncModule = "typescript" + "/sync";
    const astModule = "typescript" + "/ast";
    await import(syncModule);
    await import(astModule);

    return {
      available: true,
      kind: "typescript-7",
      async check(args = []) {
        const process = Bun.spawn(["bun", "--check", ...args], {
          stdout: "inherit",
          stderr: "inherit",
        });
        return process.exited;
      },
    };
  } catch {
    return {
      available: false,
      kind: "bun-check",
      async check(args = []) {
        const process = Bun.spawn(["bun", "--check", ...args], {
          stdout: "inherit",
          stderr: "inherit",
        });
        return process.exited;
      },
    };
  }
}
