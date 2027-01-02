import { rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, test } from "bun:test";

import { RscPrimitive } from "../src/plugins/rsc.ts";
import { convertViteConfig } from "../src/migration/vite.ts";
import { convertTurboJson } from "../src/migration/turborepo.ts";
import { FrameworkRouteManifest } from "../src/plugins/route-manifest.ts";

describe("Step 0.5.0 framework and migration depth", () => {
  test("converts Vite config concepts into Forge-native config", () => {
    const forge = convertViteConfig({
      server: { host: "127.0.0.1", port: 5173, https: true },
      plugins: [{ name: "vite-react" }],
      build: { outDir: "build", sourcemap: true },
    });

    expect(forge.server).toEqual({ host: "127.0.0.1", port: 5173, http2: false, tls: undefined });
    expect(forge.plugins).toEqual([{ name: "vite-react" }]);
  });

  test("converts Turborepo pipeline into Forge tasks", () => {
    const forge = convertTurboJson({
      pipeline: {
        build: { dependsOn: ["^build"], outputs: ["dist/**"] },
        dev: { cache: false, persistent: true },
      },
    });

    expect(forge.tasks?.build).toEqual({
      dependsOn: ["^build"],
      outputs: ["dist/**"],
      cache: true,
    });
    expect(forge.tasks?.dev).toEqual({ cache: false, persistent: true });
  });

  test("streams RSC records and detects directive boundaries", async () => {
    const rsc = new RscPrimitive();
    const stream = rsc.streamFlight({ type: "component", id: "Page" });
    let text = "";
    for await (const chunk of stream) text += chunk;

    expect(text).toContain("Page");
    expect(rsc.verifyDirective("page.tsx", '"use client"')).toBe("client");
    expect(rsc.verifyDirective("action.ts", '"use server"')).toBe("server");
  });

  test("generates route manifests for framework route directories", async () => {
    const root = join(tmpdir(), `forge-routes-${crypto.randomUUID()}`);
    await Bun.write(`${root}/app/routes.tsx`, `export default () => null`);
    await Bun.write(`${root}/app/users/[id].tsx`, `export default () => null`);

    const manifest = new FrameworkRouteManifest(root);
    const routes = await manifest.generate("app", [".tsx"]);

    expect(routes).toContain("/routes");
    expect(routes).toContain("/users/:id");
    expect(manifest.virtualEntry("react-router", routes)).toContain("forgeRoutes");

    await rm(root, { recursive: true, force: true });
  });
});
