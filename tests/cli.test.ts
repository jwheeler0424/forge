import { join } from "node:path";
import { tmpdir } from "node:os";

import { describe, expect, test } from "bun:test";

import { main, mainAsync } from "../bin/forge.ts";

describe("Forge CLI", () => {
  test("prints the version", () => {
    expect(main(["--version"])).toBe(0);
  });

  test("rejects unknown commands", () => {
    expect(main(["unknown-command"])).toBe(1);
  });

  test("graph command dispatches rather than showing a placeholder", async () => {
    const output: unknown[] = [];
    const original = console.log;
    console.log = (...values: unknown[]) => output.push(...values);
    try {
      expect(await mainAsync(["graph"])).toBe(0);
    } finally {
      console.log = original;
    }
    expect(output.join(" ")).not.toContain("not implemented");
  });

  test("runs workspace task names through the task runner", async () => {
    const dir = join(tmpdir(), `forge-run-${crypto.randomUUID()}`);
    await Bun.write(`${dir}/package.json`, JSON.stringify({ workspaces: ["packages/*"] }));
    await Bun.write(
      `${dir}/forge.json`,
      JSON.stringify({
        mode: "production",
        tasks: { build: { dependsOn: ["^build"], cache: true } },
      }),
    );
    await Bun.write(
      `${dir}/packages/a/package.json`,
      JSON.stringify({ name: "a", scripts: { build: 'bun -e \'Bun.write("a.txt", "built")\'' } }),
    );
    await Bun.write(
      `${dir}/packages/b/package.json`,
      JSON.stringify({
        name: "b",
        scripts: { build: 'bun -e \'Bun.write("b.txt", "built")\'' },
        dependencies: { a: "*" },
      }),
    );

    expect(await mainAsync(["run", "build", "--config", `${dir}/forge.json`])).toBe(0);
  });

  test("loads an explicit --config file", async () => {
    const dir = join(tmpdir(), `forge-cli-${crypto.randomUUID()}`);
    await Bun.write(`${dir}/entry.ts`, `export default { server: true };`);
    const path = `${dir}/forge.json`;
    await Bun.write(
      path,
      JSON.stringify({
        mode: "production",
        server: { port: 4321 },
        topology: {
          mode: "monolith",
          artifact: "bundle",
          services: {
            app: { workspace: ".", entry: "entry.ts", transport: "in-process", artifact: "bundle" },
          },
        },
      }),
    );

    expect(await mainAsync(["build", "--config", path])).toBe(0);
  });
});
