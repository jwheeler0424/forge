import { rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, test } from "bun:test";

import { mainAsync } from "../bin/forge.ts";
import { BenchmarkRecorder } from "../src/benchmarks/recorder.ts";

describe("Step 0.6.0 hardening and migration", () => {
  test("records cold/warm benchmark medians", () => {
    const benchmark = new BenchmarkRecorder();
    benchmark.record("cold", 100);
    benchmark.record("cold", 200);
    benchmark.record("warm", 20);
    benchmark.record("warm", 40);

    expect(benchmark.median("cold")).toBe(150);
    expect(benchmark.median("warm")).toBe(30);
  });

  test("converts a Turborepo turbo.json through the CLI", async () => {
    const root = join(tmpdir(), `forge-migrate-${crypto.randomUUID()}`);
    await Bun.write(
      `${root}/turbo.json`,
      JSON.stringify({
        pipeline: {
          build: { dependsOn: ["^build"], outputs: ["dist/**"] },
        },
      }),
    );

    const before = process.cwd();
    process.chdir(root);
    try {
      expect(
        await mainAsync(["migrate", "--from", "turborepo", "--output", "forge.config.json"]),
      ).toBe(0);
    } finally {
      process.chdir(before);
    }

    const converted = await Bun.file(`${root}/forge.config.json`).json();
    expect(converted.tasks.build.dependsOn).toEqual(["^build"]);

    await rm(root, { recursive: true, force: true });
  });

  test("package metadata identifies 0.6.0 and remains dependency-free at runtime", async () => {
    const packageJson = await Bun.file("./package.json").json();
    expect(packageJson.name).toBe("@designersimage/forge");
    expect(packageJson.version).toBe("0.6.0");
    expect(packageJson.dependencies).toBeUndefined();
  });
});
