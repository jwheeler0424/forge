import { dirname, isAbsolute, join } from "node:path";

import type { ForgePlugin } from "../core/plugin-types.ts";

export { buildTanStackStart } from "./tanstack-start-build.ts";

const virtualEntry = "virtual:tanstack-start-entry";
const resolvedEntry = `\0${virtualEntry}`;
const routesDirectory = "src/routes/";
const routeFiles = new Bun.Glob(`${routesDirectory}**/*.{ts,tsx,js,jsx}`);

async function findPackageRoot(importer: string): Promise<string | undefined> {
  let directory = dirname(importer);
  for (;;) {
    if (await Bun.file(join(directory, "package.json")).exists()) return directory;
    const parent = dirname(directory);
    if (parent === directory) return undefined;
    directory = parent;
  }
}

async function scanRoutes(root: string): Promise<string[]> {
  const routes = new Set<string>();
  for await (const file of routeFiles.scan({ cwd: root, onlyFiles: true })) {
    const relative = file.replaceAll("\\", "/").slice(routesDirectory.length);
    const stem = relative.replace(/\.[jt]sx?$/, "");
    if (
      /\.(?:d|lazy|loader|component|errorComponent|pendingComponent|notFoundComponent)$/.test(stem)
    ) {
      continue;
    }

    const segments = stem.split(/[/.]/);
    if (segments.at(-1) === "index" || segments.at(-1) === "route") segments.pop();
    if (
      !segments.every(
        (segment) => /^(?:[\da-zA-Z][\w-]*|\$[\w-]*)$/.test(segment) && !segment.endsWith("_"),
      )
    ) {
      continue;
    }

    routes.add(`/${segments.join("/")}`);
  }
  return [...routes].sort();
}

export const tanstackStartPlugin: ForgePlugin = {
  name: "tanstack-start",
  async detect({ root }) {
    const packageJson = (await Bun.file(`${root}/package.json`)
      .json()
      .catch(() => ({}))) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      optionalDependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
    };
    const deps = {
      ...packageJson.dependencies,
      ...packageJson.devDependencies,
      ...packageJson.optionalDependencies,
      ...packageJson.peerDependencies,
    };
    return (
      Boolean(deps["@tanstack/react-start"]) ||
      Boolean(deps["@tanstack/vue-start"]) ||
      Boolean(deps["@tanstack/solid-start"]) ||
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
  async onResolve({ id, importer }) {
    if (id !== virtualEntry) return null;
    const root = importer && isAbsolute(importer) ? await findPackageRoot(importer) : undefined;
    return { id: root ? `${resolvedEntry}:${encodeURIComponent(root)}` : resolvedEntry };
  },
  async onLoad({ id }) {
    const prefix = `${resolvedEntry}:`;
    if (id !== resolvedEntry && !id.startsWith(prefix)) return null;
    const routes =
      id === resolvedEntry ? [] : await scanRoutes(decodeURIComponent(id.slice(prefix.length)));
    return {
      code: `export const forgePlugin = 'tanstack-start';\nexport const forgeRoutes = ${JSON.stringify(routes)};\n`,
    };
  },
};
