import { FrameworkRegistry } from "./registry.ts";

const dependencySignals: Record<string, readonly string[]> = {
  vite: ["vite"],
  "tanstack-router": ["@tanstack/react-router", "@tanstack/vue-router", "@tanstack/solid-router"],
  "tanstack-start": ["@tanstack/react-start", "@tanstack/vue-start", "@tanstack/solid-start"],
  "react-router": ["react-router", "react-router-dom", "@react-router/dev"],
  waku: ["waku"],
  nextjs: ["next"],
  vue: ["vue", "@vitejs/plugin-vue"],
  nuxt: ["nuxt"],
  svelte: ["svelte", "@sveltejs/vite-plugin-svelte"],
  sveltekit: ["@sveltejs/kit"],
  solid: ["solid-js", "vite-plugin-solid"],
  "solid-start": ["@solidjs/start"],
  astro: ["astro"],
  remix: ["@remix-run/react", "@remix-run/dev"],
  angular: ["@angular/core", "@angular/cli"],
  qwik: ["@builder.io/qwik"],
  "qwik-city": ["@builder.io/qwik-city"],
  preact: ["preact", "@preact/preset-vite"],
  lit: ["lit"],
};

export async function detectFrameworks(root: string): Promise<string[]> {
  const registry = new FrameworkRegistry();
  const packageJson = (await Bun.file(`${root}/package.json`)
    .json()
    .catch(() => ({}))) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const dependencies = { ...packageJson.dependencies, ...packageJson.devDependencies };

  return registry
    .names()
    .filter((name) =>
      (dependencySignals[name] ?? []).some((signal) => Boolean(dependencies[signal])),
    );
}
