import type { BoundaryDeclaration, ForgePlugin } from "../core/plugin-types.ts";
import { FrameworkRegistry, type FrameworkDescriptor } from "./registry.ts";
import { detectFrameworks } from "./detection.ts";

const configSignals: Record<string, readonly string[]> = {
  vite: ["vite.config.ts", "vite.config.js", "vite.config.mjs"],
  "tanstack-router": ["tsr.config.ts", "src/routes"],
  "tanstack-start": ["app.config.ts", "src/routes"],
  "react-router": ["react-router.config.ts", "app/routes"],
  waku: ["waku.config.ts", "src/pages"],
  nextjs: ["next.config.ts", "next.config.js", "app", "pages"],
  vue: ["vite.config.ts", "src/App.vue"],
  nuxt: ["nuxt.config.ts", "pages"],
  svelte: ["vite.config.ts", "src/App.svelte"],
  sveltekit: ["svelte.config.js", "src/routes"],
  solid: ["vite.config.ts", "src/App.tsx"],
  "solid-start": ["app.config.ts", "src/routes"],
  astro: ["astro.config.ts", "src/pages"],
  remix: ["remix.config.js", "app/routes"],
  angular: ["angular.json", "src/app"],
  qwik: ["vite.config.ts", "src/routes"],
  "qwik-city": ["vite.config.ts", "src/routes"],
  preact: ["vite.config.ts", "src/app.tsx"],
  lit: ["vite.config.ts", "src/my-element.ts"],
};

export function createFrameworkPlugin(descriptor: FrameworkDescriptor): ForgePlugin {
  const boundaries = (): BoundaryDeclaration => ({
    clientOnly: ["use client", "*.client.*"],
    serverOnly: descriptor.rsc
      ? ["use server", "*.server.*", "server-only"]
      : ["*.server.*", "server-only"],
    restartOnChange: ["*.config.*", "middleware.*", "src/server/**", "app/server/**"],
    hotSwapSafe: ["src/routes/**", "app/**", "pages/**", "src/pages/**", "src/components/**"],
  });

  const virtualId = `\0virtual:forge-${descriptor.name}`;

  return {
    name: descriptor.name,
    async detect({ root }) {
      if ((await detectFrameworks(root)).includes(descriptor.name)) return true;
      for (const signal of configSignals[descriptor.name] ?? []) {
        if (await Bun.file(`${root}/${signal}`).exists()) return true;
      }
      return false;
    },
    boundaries,
    onResolve(args) {
      if (args.id === `virtual:${descriptor.name}`) return { id: virtualId };
      return null;
    },
    onLoad(args) {
      if (args.id === virtualId) {
        return {
          code: `export const forgeFramework = ${JSON.stringify(descriptor.name)};\nexport const forgeRouting = ${JSON.stringify(descriptor.routing)};\nexport const forgeRoutes = [];\n`,
        };
      }
      return null;
    },
  };
}

export function createFrameworkPlugins(): ForgePlugin[] {
  const registry = new FrameworkRegistry();
  return registry
    .names()
    .map((name) => registry.get(name))
    .filter((descriptor): descriptor is FrameworkDescriptor => descriptor !== undefined)
    .map(createFrameworkPlugin);
}
