import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build.ts";

test("collects target-specific native compiler inputs without publishing them", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-analysis-"));
  try {
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(join(root, "src/router.ts"), "export const getRouter = () => ({});");
    await Bun.write(
      join(root, "src/client.tsx"),
      `import type { OnlyType } from "./types";
       export { marker } from "./shared";
       console.log(<div onClick={() => import("./lazy") as OnlyType} />);`,
    );
    await Bun.write(
      join(root, "src/server.ts"),
      'import { marker } from "./shared"; export default { fetch: () => new Response(marker) };',
    );
    await Bun.write(join(root, "src/lazy.ts"), 'export const lazy = "lazy";');
    await Bun.write(join(root, "src/types.ts"), "export type OnlyType = Promise<unknown>;");
    await Bun.write(join(root, "src/shared.ts"), 'export const marker: string = "shared";');

    const result = await buildTanStackStart({ root, outdir: "dist", analyzeServerFunctions: true });
    const shared = { file: "src/shared.ts", imports: [], exports: ["marker"] };
    expect(result.serverFunctionInputs).toEqual({
      browser: [
        {
          file: "src/client.tsx",
          imports: [
            { path: "./shared", kind: "import-statement" },
            { path: "./lazy", kind: "dynamic-import" },
          ],
          exports: ["marker"],
        },
        { file: "src/lazy.ts", imports: [], exports: ["lazy"] },
        shared,
      ],
      server: [
        {
          file: "src/server.ts",
          imports: [{ path: "./shared", kind: "import-statement" }],
          exports: ["default"],
        },
        shared,
      ],
    });
    expect(await Bun.file(result.clientEntry).text()).not.toContain("serverFunctionInputs");
    expect(await Bun.file(result.serverEntry).text()).not.toContain("serverFunctionInputs");

    const ordinary = await buildTanStackStart({ root, outdir: "ordinary" });
    expect(ordinary.serverFunctionInputs).toBeUndefined();
    expect(await Bun.file(ordinary.clientEntry).text()).toBe(
      await Bun.file(result.clientEntry).text(),
    );
    expect(await Bun.file(ordinary.serverEntry).text()).toBe(
      await Bun.file(result.serverEntry).text(),
    );
    const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
    expect(await (await handler.fetch(new Request("http://localhost/"))).text()).toBe("shared");

    await Bun.write(join(root, "src/client.tsx"), 'console.log("second build");');
    const next = await buildTanStackStart({ root, outdir: "next", analyzeServerFunctions: true });
    const previousInputs = result.serverFunctionInputs;
    if (!previousInputs) throw new Error("Expected Start module inventory");
    expect(next.serverFunctionInputs).toEqual({
      browser: [{ file: "src/client.tsx", imports: [], exports: [] }],
      server: previousInputs.server,
    });

    await Bun.write(
      join(root, "src/shared.ts"),
      'import { createServerFn } from "@tanstack/react-start"; export const marker = createServerFn().handler(() => "private");',
    );
    await expect(
      buildTanStackStart({ root, outdir: "rejected", analyzeServerFunctions: true }),
    ).rejects.toThrow("unsupported server or environment transform");
    expect(await Bun.file(join(root, "rejected/server.mjs")).exists()).toBe(false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects an explicitly selected missing Rust compiler before writing artifacts", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-test-"));
  try {
    await expect(
      buildTanStackStart({ root, outdir: "dist", rustCompiler: "missing-compiler" }),
    ).rejects.toThrow("Could not start the Forge Rust compiler");
    expect(await Bun.file(join(root, "dist/server.mjs")).exists()).toBe(false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
