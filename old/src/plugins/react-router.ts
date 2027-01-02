import type { ForgePlugin } from "../core/plugin-types.ts";

export const reactRouterPlugin: ForgePlugin = {
  name: "react-router",
  async detect({ root }) {
    const packageJson = (await Bun.file(`${root}/package.json`)
      .json()
      .catch(() => ({}))) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const deps = { ...packageJson.dependencies, ...packageJson.devDependencies };
    return (
      Boolean(deps["@react-router/dev"] || deps["react-router"] || deps["react-router-dom"]) ||
      (await Bun.file(`${root}/react-router.config.ts`).exists()) ||
      (await Bun.file(`${root}/react-router.config.js`).exists())
    );
  },
  boundaries() {
    return {
      clientOnly: ["use client", "*.client.*"],
      serverOnly: ["use server", "*.server.*"],
      restartOnChange: ["react-router.config.*", "app/server/**"],
      hotSwapSafe: ["app/routes/**", "app/components/**"],
    };
  },
  onResolve(args) {
    if (args.id === "virtual:react-router-routes") return { id: "\0virtual:react-router-routes" };
    return null;
  },
  onLoad(args) {
    if (args.id === "\0virtual:react-router-routes") {
      return {
        code: "export const forgePlugin = 'react-router';\nexport const forgeRoutes = [];\n",
      };
    }
    return null;
  },
};
