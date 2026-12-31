import { rm } from "node:fs/promises";

import { afterEach, describe, expect, test } from "bun:test";

import { parseConfigFile } from "../src/config/parsers.ts";
import { loadForgeConfig } from "../src/config/loader.ts";
import { mergeForgeConfigs } from "../src/config/merger.ts";
import { validateForgeConfig } from "../src/config/schema.ts";
import type { TanStackStartFlightConfig } from "../src/config/types.ts";
import { buildTanStackStart } from "../src/plugins/tanstack-start-build.ts";

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = `/tmp/forge-${prefix}-${crypto.randomUUID()}`;
  await Bun.write(`${dir}/.keep`, "");
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

describe("Phase 1 config", () => {
  test("parses jsonc and toml with Bun-native zero-dependency APIs", async () => {
    const dir = await makeTempDir("formats");
    const jsoncPath = `${dir}/forge.jsonc`;
    const tomlPath = `${dir}/forge.toml`;

    await Bun.write(
      jsoncPath,
      `{\n  // comment\n  "mode": "development",\n  "port": 3000, // trailing comma\n}`,
    );
    await Bun.write(tomlPath, `[server]\nhost = "127.0.0.1"\nport = 4000\nhttp2 = true\n`);

    expect(await parseConfigFile(jsoncPath)).toEqual({ mode: "development", port: 3000 });
    expect(await parseConfigFile(tomlPath)).toEqual({
      server: { host: "127.0.0.1", port: 4000, http2: true },
    });
  });

  test("parses ts, mts, js, mjs, and json formats", async () => {
    const dir = await makeTempDir("all-formats");

    await Bun.write(
      `${dir}/forge.ts`,
      `export default { mode: "development", server: { port: 3001 } };`,
    );
    await Bun.write(
      `${dir}/forge.mts`,
      `export default { mode: "production", server: { port: 3002 } };`,
    );
    await Bun.write(
      `${dir}/forge.js`,
      `export default { mode: "development", server: { port: 3003 } };`,
    );
    await Bun.write(
      `${dir}/forge.mjs`,
      `export default { mode: "production", server: { port: 3004 } };`,
    );
    await Bun.write(
      `${dir}/forge.json`,
      JSON.stringify({ mode: "development", server: { port: 3005 } }),
    );

    expect((await parseConfigFile(`${dir}/forge.ts`)).server?.port).toBe(3001);
    expect((await parseConfigFile(`${dir}/forge.mts`)).server?.port).toBe(3002);
    expect((await parseConfigFile(`${dir}/forge.js`)).server?.port).toBe(3003);
    expect((await parseConfigFile(`${dir}/forge.mjs`)).server?.port).toBe(3004);
    expect((await parseConfigFile(`${dir}/forge.json`)).server?.port).toBe(3005);
  });

  test("deep merges objects and merges arrays deterministically", () => {
    const merged = mergeForgeConfigs(
      {
        envPrefix: ["PUBLIC_"],
        hotSwap: { inferFromGraph: true, forceRestart: ["config/**"] },
        tasks: { build: { dependsOn: ["^build"], cache: true } },
      },
      {
        envPrefix: ["FORGE_"],
        hotSwap: { forceRestart: ["db/**"], forceHotSwap: ["routes/**"] },
        tasks: { build: { dependsOn: ["^check"], outputs: ["dist/**"] } },
      },
    );

    expect(merged.envPrefix).toEqual(["PUBLIC_", "FORGE_"]);
    expect(merged.hotSwap).toEqual({
      inferFromGraph: true,
      forceRestart: ["config/**", "db/**"],
      forceHotSwap: ["routes/**"],
    });
    expect(merged.tasks?.build).toEqual({
      dependsOn: ["^build", "^check"],
      cache: true,
      outputs: ["dist/**"],
    });
  });

  test("discovers .config/forge.json below the repository root", async () => {
    const dir = await makeTempDir("dot-config");
    await Bun.write(
      `${dir}/.config/forge.json`,
      JSON.stringify({ mode: "production", server: { port: 3100 } }),
    );

    const loaded = await loadForgeConfig({ root: dir });
    expect(loaded.mode).toBe("production");
    expect(loaded.server?.port).toBe(3100);
  });

  test("root beats dot-config beats workspace config", async () => {
    const dir = await makeTempDir("precedence");
    await Bun.write(`${dir}/package.json`, JSON.stringify({ workspaces: ["apps/*"] }));
    await Bun.write(`${dir}/apps/app/.keep`, "");
    await Bun.write(
      `${dir}/forge.config.json`,
      JSON.stringify({ mode: "production", server: { port: 3000 } }),
    );
    await Bun.write(
      `${dir}/.config/forge.json`,
      JSON.stringify({ mode: "development", server: { port: 3001 } }),
    );
    await Bun.write(
      `${dir}/apps/app/forge.config.json`,
      JSON.stringify({ mode: "development", server: { port: 3002 } }),
    );

    const loaded = await loadForgeConfig({ root: dir });
    expect(loaded.mode).toBe("production");
    expect(loaded.server?.port).toBe(3000);
  });

  test("loads root, dot-config, workspace override, and explicit config precedence", async () => {
    const dir = await makeTempDir("loader");
    await Bun.write(`${dir}/package.json`, JSON.stringify({ workspaces: ["apps/*"] }));
    await Bun.write(`${dir}/apps/app/.keep`, "");
    await Bun.write(
      `${dir}/apps/app/forge.config.json`,
      JSON.stringify({ mode: "production", server: { port: 4001 } }),
    );
    await Bun.write(
      `${dir}/.config/forge.json`,
      JSON.stringify({ mode: "development", server: { port: 3001 } }),
    );

    const loaded = await loadForgeConfig({ root: dir });
    expect(loaded.mode).toBe("development");
    expect(loaded.server?.port).toBe(3001);

    await Bun.write(
      `${dir}/explicit.json`,
      JSON.stringify({ mode: "production", server: { port: 5555 } }),
    );
    const explicit = await loadForgeConfig({ root: dir, configPath: `${dir}/explicit.json` });
    expect(explicit.server?.port).toBe(5555);
  });

  test("layered config can explicitly reset Flight streaming to buffered", async () => {
    const dir = await makeTempDir("flight-streaming-precedence");
    await Bun.write(`${dir}/package.json`, JSON.stringify({ workspaces: ["apps/*"] }));
    await Bun.write(
      `${dir}/apps/app/forge.config.json`,
      JSON.stringify({ tanstackStart: { flight: { entry: "app.tsx", streaming: "upstream" } } }),
    );
    await Bun.write(
      `${dir}/forge.config.json`,
      JSON.stringify({ tanstackStart: { flight: { entry: "app.tsx" } } }),
    );

    expect((await loadForgeConfig({ root: dir })).tanstackStart?.flight?.streaming).toBe(
      "upstream",
    );

    await Bun.write(
      `${dir}/forge.config.json`,
      JSON.stringify({ tanstackStart: { flight: { entry: "app.tsx", streaming: "buffered" } } }),
    );
    expect((await loadForgeConfig({ root: dir })).tanstackStart?.flight?.streaming).toBe(
      "buffered",
    );

    await Bun.write(
      `${dir}/explicit.json`,
      JSON.stringify({ tanstackStart: { flight: { entry: "app.tsx", streaming: "upstream" } } }),
    );
    expect(
      (await loadForgeConfig({ root: dir, configPath: `${dir}/explicit.json` })).tanstackStart
        ?.flight?.streaming,
    ).toBe("upstream");
  });

  test("validates Flight streaming options and preserves omission", async () => {
    const entry = "app.tsx";
    expect(
      validateForgeConfig({ tanstackStart: { flight: { entry } } }).tanstackStart?.flight,
    ).toEqual({
      entry,
    });
    for (const streaming of ["upstream", "buffered", "ordered"] as const) {
      expect(
        validateForgeConfig({ tanstackStart: { flight: { entry, streaming } } }).tanstackStart
          ?.flight?.streaming,
      ).toBe(streaming);
    }
    expect(
      validateForgeConfig({
        tanstackStart: {
          flight: {
            entry,
            streaming: "ordered",
            resources: { timeoutMs: 30_000, maxResponseBytes: 1024 * 1024 },
          },
        },
      }).tanstackStart?.flight?.resources,
    ).toEqual({ timeoutMs: 30_000, maxResponseBytes: 1024 * 1024 });
    for (const resources of [{ timeoutMs: 0 }, { maxResponseBytes: -1 }, { unknown: 1 }]) {
      expect(() =>
        validateForgeConfig({
          tanstackStart: { flight: { entry, streaming: "ordered", resources } },
        }),
      ).toThrow(/tanstackStart\.flight\.resources/);
    }
    for (const streaming of [null, false, true, "", "UPSTREAM", 1, {}]) {
      expect(() =>
        validateForgeConfig({ tanstackStart: { flight: { entry, streaming } } }),
      ).toThrow('tanstackStart.flight.streaming: expected "upstream", "buffered", or "ordered"');
      await expect(
        buildTanStackStart({
          root: ".",
          outdir: "dist",
          flight: { entry, streaming } as unknown as TanStackStartFlightConfig,
        }),
      ).rejects.toThrow('flight.streaming must be "upstream", "buffered", or "ordered"');
    }
  });

  test("reports malformed and invalid configuration keys clearly", async () => {
    const dir = await makeTempDir("errors");
    const malformed = `${dir}/forge.json`;
    await Bun.write(malformed, `{ "mode": }`);

    await expect(parseConfigFile(malformed)).rejects.toThrow(/forge\.json.*Unexpected/i);

    expect(() => validateForgeConfig({ mode: "wat" }, `${dir}/forge.json`)).toThrow(
      /forge\.json.*mode.*development.*production/i,
    );
  });

  test("validates Start prerender path configuration", () => {
    for (const prerenderPaths of [[], ["/", "/posts/first"]] as const) {
      expect(validateForgeConfig({ tanstackStart: { prerenderPaths } }).tanstackStart).toEqual({
        prerenderPaths,
      });
    }
    expect(() => validateForgeConfig({ tanstackStart: { prerenderPaths: "/" } })).toThrow(
      "tanstackStart.prerenderPaths: expected an array",
    );
    for (const path of ["", "posts/first", 42]) {
      expect(() => validateForgeConfig({ tanstackStart: { prerenderPaths: ["/", path] } })).toThrow(
        "tanstackStart.prerenderPaths.1: expected a root-relative document path",
      );
    }
  });
});
