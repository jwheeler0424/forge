import type { ForgePlugin } from "../core/plugin-types.ts";

export const tanstackRouterPlugin: ForgePlugin = {
  name: "tanstack-router",
  async detect({ root }) {
    const packageJson = (await Bun.file(`${root}/package.json`)
      .json()
      .catch(() => ({}))) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const deps = { ...packageJson.dependencies, ...packageJson.devDependencies };
    return (
      Boolean(deps["@tanstack/react-router"]) ||
      (await Bun.file(`${root}/tsr.config.ts`).exists()) ||
      (await Bun.file(`${root}/tsr.config.js`).exists()) ||
      (await Bun.file(`${root}/tsr.config.json`).exists())
    );
  },
  boundaries() {
    return {
      clientOnly: ["use client", "*.client.*"],
      serverOnly: ["use server", "*.server.*"],
      restartOnChange: ["tsr.config.*"],
      hotSwapSafe: ["src/routes/**", "routeTree.gen.ts"],
    };
  },
  onResolve(args) {
    if (args.id === "virtual:tanstack-route-tree") return { id: "\0virtual:tanstack-route-tree" };
    return null;
  },
  onLoad(args) {
    if (args.id === "\0virtual:tanstack-route-tree") {
      return {
        code: "export const forgePlugin = 'tanstack-router';\nexport const forgeRoutes = [];\n",
      };
    }
    return null;
  },
};
