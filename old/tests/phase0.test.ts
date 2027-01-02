import { describe, expect, test } from "bun:test";

import { FORGE_VERSION } from "../src/index.ts";

describe("Phase 0 package contract", () => {
  test("exports the package version", () => {
    expect(FORGE_VERSION).toBe("0.7.0");
  });

  test("package exposes the forge binary and GitHub repository", async () => {
    const packageJson = await Bun.file("./package.json").json();
    expect(packageJson.bin.forge).toBe("./bin/forge.ts");
    expect(packageJson.repository.url).toContain("github.com/jwheeler0424/forge");
    expect(packageJson.engines.bun).toBe(">=1.5.0");
  });
});
