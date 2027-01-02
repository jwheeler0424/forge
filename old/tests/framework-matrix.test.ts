import { describe, expect, test } from "bun:test";

import { FrameworkRegistry } from "../src/frameworks/registry.ts";
import { RscPrimitive } from "../src/plugins/rsc.ts";
import { createFrameworkPlugins } from "../src/frameworks/plugins.ts";
import { detectFrameworks } from "../src/frameworks/detection.ts";
import { ResourceBudget } from "../src/performance/resource-budget.ts";
import { FrameworkRouteManifest } from "../src/plugins/route-manifest.ts";
import { mainAsync } from "../bin/forge.ts";

describe("Framework parity matrix", () => {
  test("registers major framework integrations", () => {
    const registry = new FrameworkRegistry();
    for (const name of [
      "vite",
      "tanstack-router",
      "tanstack-start",
      "react-router",
      "waku",
      "nextjs",
      "vue",
      "nuxt",
      "svelte",
      "sveltekit",
      "solid",
      "solid-start",
      "astro",
      "remix",
      "angular",
      "qwik",
      "qwik-city",
      "preact",
      "lit",
    ]) {
      expect(registry.has(name), `${name} should be registered`).toBe(true);
    }
  });

  test("creates framework plugins for every registered framework", () => {
    const plugins = createFrameworkPlugins();
    expect(plugins.length).toBeGreaterThanOrEqual(19);
  });

  test("fixture-only examples fail startup instead of reporting false framework support", async () => {
    for (const name of [
      "vite-react",
      "react-router",
      "waku",
      "nextjs",
      "vue",
      "nuxt",
      "svelte",
      "sveltekit",
      "solid",
      "solid-start",
      "astro",
      "remix",
      "angular",
      "qwik",
      "qwik-city",
      "preact",
      "lit",
    ]) {
      const config = `./tests/apps/${name}/forge.config.ts`;
      expect(await Bun.file(config).exists(), name).toBe(true);
      const errors: string[] = [];
      const originalError = console.error;
      console.error = (message) => errors.push(String(message));
      try {
        expect(await mainAsync(["dev", "--config", config]), name).toBe(1);
      } finally {
        console.error = originalError;
      }
      expect(errors.join("\n"), name).toContain("No application entry for forge dev");
    }

    expect(await Bun.file("./tests/apps/nextjs/app/page.tsx").exists()).toBe(true);
    expect(await Bun.file("./tests/apps/nextjs/app/server-actions.ts").exists()).toBe(true);
    expect(await Bun.file("./tests/apps/nextjs/app/api/hello/route.ts").exists()).toBe(true);
  });

  test("the TanStack Router app opts into explicit real-runtime conformance", async () => {
    const root = "./tests/apps/tanstack-router";
    const manifest = await Bun.file(`${root}/package.json`).json();
    expect(manifest.scripts["test:conformance"]).toBe(
      "bun --no-install test ./conformance.spec.ts",
    );
    expect(await Bun.file(`${root}/conformance.spec.ts`).exists()).toBe(true);
    expect(await Bun.file(`${root}/index.html`).exists()).toBe(true);
  });

  test("detects dependencies in a framework package manifest", async () => {
    expect(await detectFrameworks("./tests/apps/nextjs")).toContain("nextjs");
  });

  test("Next.js RSC example contains Server and Client boundaries", async () => {
    const page = await Bun.file("./tests/apps/nextjs/app/page.tsx").text();
    const action = await Bun.file("./tests/apps/nextjs/app/server-actions.ts").text();
    const client = await Bun.file("./tests/apps/nextjs/components/counter.tsx").text();
    const rsc = new RscPrimitive();

    expect(rsc.verifyDirective("app/page.tsx", page)).toBe("shared");
    expect(rsc.verifyDirective("app/server-actions.ts", action)).toBe("server");
    expect(rsc.verifyDirective("components/counter.tsx", client)).toBe("client");
  });

  test("route manifests stay within a bounded heap budget", async () => {
    const root = process.cwd();
    const manifest = new FrameworkRouteManifest(root);
    const budget = new ResourceBudget();
    const before = budget.snapshot();

    const routes = Array.from({ length: 10_000 }, (_, index) => `/route-${index}`);
    const entry = manifest.virtualEntry("framework-matrix", routes);
    expect(entry.length).toBeGreaterThan(100_000);

    budget.assertHeapGrowthBelow(before, 64 * 1024 * 1024);
  });

  test("RSC AST checker rejects client imports of server modules", () => {
    const rsc = new RscPrimitive();
    expect(
      rsc.inspectSource(
        "app/page.tsx",
        'import { db } from "./db.server";\nexport default function Page(){ return null }',
      ),
    ).toContain('"use server"');
  });

  test("RSC directive and Server Action IDs are extracted", () => {
    const rsc = new RscPrimitive();
    expect(rsc.verifyDirective("page.tsx", '"use server"\nexport async function save() {}')).toBe(
      "server",
    );
    expect(
      rsc.verifyDirective(
        "page.tsx",
        '"use client"\nexport default function Page(){ return null }',
      ),
    ).toBe("client");
    expect(
      rsc.extractServerActions(
        '"use server"\nexport async function save() {}\nexport async function remove() {}',
      ),
    ).toEqual(["save", "remove"]);

    const analysis = rsc.analyzeSource(
      "app/page.tsx",
      '"use client";\nimport { db } from "./db.server";\nexport default function Page(){ return null }',
    );
    expect(analysis.boundary).toBe("client");
    expect(analysis.serverImports).toEqual(["./db.server"]);
  });
});
