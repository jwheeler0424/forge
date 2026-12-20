import type { ForgePlugin } from "../core/plugin-types.ts";

export const tanstackStartPlugin: ForgePlugin = {
  name: "tanstack-start",
  async detect({ root }) {
    const packageJson = (await Bun.file(`${root}/package.json`)
      .json()
      .catch(() => ({}))) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const deps = { ...packageJson.dependencies, ...packageJson.devDependencies };
    return (
      Boolean(deps["@tanstack/react-start"]) ||
      (await Bun.file(`${root}/app.config.ts`).exists()) ||
      (await Bun.file(`${root}/app.config.js`).exists())
    );
  },
  boundaries() {
    return {
      clientOnly: ["use client", "*.client.*"],
      serverOnly: ["use server", "*.server.*", "createServerFn"],
      restartOnChange: ["app.config.*", "src/db/**", "src/server/**"],
      hotSwapSafe: ["src/routes/**", "app/**"],
    };
  },
  onResolve(args) {
    if (args.id === "virtual:tanstack-start-entry") return { id: "\0virtual:tanstack-start-entry" };
    return null;
  },
  onLoad(args) {
    if (args.id === "\0virtual:tanstack-start-entry") {
      return {
        code: "export const forgePlugin = 'tanstack-start';\nexport const forgeRoutes = [];\n",
      };
    }
    return null;
  },
};
