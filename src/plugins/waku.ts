import type { ForgePlugin } from "../core/plugin-types.ts";

export const wakuPlugin: ForgePlugin = {
  name: "waku",
  async detect({ root }) {
    const packageJson = (await Bun.file(`${root}/package.json`)
      .json()
      .catch(() => ({}))) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const deps = { ...packageJson.dependencies, ...packageJson.devDependencies };
    return (
      Boolean(deps.waku) ||
      (await Bun.file(`${root}/waku.config.ts`).exists()) ||
      (await Bun.file(`${root}/waku.config.js`).exists())
    );
  },
  boundaries() {
    return {
      clientOnly: ["use client", "*.client.*"],
      serverOnly: ["use server", "*.server.*"],
      restartOnChange: ["waku.config.*", "src/server/**"],
      hotSwapSafe: ["src/pages/**", "src/components/**"],
    };
  },
  onResolve(args) {
    if (args.id === "virtual:waku-entry") return { id: "\0virtual:waku-entry" };
    return null;
  },
  onLoad(args) {
    if (args.id === "\0virtual:waku-entry") {
      return { code: "export const forgePlugin = 'waku';\nexport const forgeRoutes = [];\n" };
    }
    return null;
  },
};
