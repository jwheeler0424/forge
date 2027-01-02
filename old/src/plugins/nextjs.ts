import type { ForgePlugin } from "../core/plugin-types.ts";

export const nextjsPlugin: ForgePlugin = {
  name: "nextjs",
  async detect({ root }) {
    const packageJson = (await Bun.file(`${root}/package.json`)
      .json()
      .catch(() => ({}))) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const deps = { ...packageJson.dependencies, ...packageJson.devDependencies };
    if (deps.next) return true;
    for (const name of ["next.config.ts", "next.config.js", "next.config.mjs", "next.config.cjs"]) {
      if (await Bun.file(`${root}/${name}`).exists()) return true;
    }
    return (await Bun.file(`${root}/app`).exists()) || (await Bun.file(`${root}/pages`).exists());
  },
  boundaries() {
    return {
      clientOnly: ["use client", "*.client.*"],
      serverOnly: ["use server", "*.server.*"],
      restartOnChange: ["next.config.*", "middleware.*", "app/**/route.*", "pages/api/**"],
      hotSwapSafe: ["app/**/page.*", "app/**/loading.*", "app/**/error.*", "pages/**"],
    };
  },
  onResolve(args) {
    if (args.id === "virtual:nextjs-app-router") return { id: "\0virtual:nextjs-app-router" };
    return null;
  },
  onLoad(args) {
    if (args.id === "\0virtual:nextjs-app-router") {
      return { code: "export const forgePlugin = 'nextjs';\nexport const forgeRoutes = [];\n" };
    }
    return null;
  },
};
