import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build.ts";
import { loadPublicEnv } from "../../../src/plugins/tanstack-start-env-vars.ts";

const files = {
  "package.json": '{"type":"module"}',
  ".env": "VITE_BASE=base\nVITE_MODE_VALUE=base\nSECRET_TOKEN=secret-marker-env\n",
  ".env.local": "VITE_LOCAL=local\n",
  ".env.production": "VITE_MODE_VALUE=production\nVITE_EXPANDED=${VITE_BASE}-expanded\n",
  ".env.development": "VITE_MODE_VALUE=development\n",
  ".env.production.local": "SECRET_LOCAL=secret-marker-local\n",
  "src/router.ts":
    'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
  "src/routes/__root.tsx":
    'import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <html><head/><body><Outlet/><Scripts/></body></html> });',
  "src/routes/index.tsx": `
    import { createFileRoute } from "@tanstack/react-router";
    export const Route = createFileRoute("/")({ component: Page });
    function Page() {
      const { VITE_LOCAL, SECRET_TOKEN } = import.meta.env;
      return <pre id="env">{[
        import.meta.env.MODE, import.meta.env.DEV, import.meta.env.PROD, import.meta.env.SSR,
        import.meta.env.BASE_URL, import.meta.env.VITE_BASE, import.meta.env["VITE_MODE_VALUE"],
        VITE_LOCAL, import.meta.env.VITE_EXPANDED, import.meta.env.VITE_PROCESS,
        String(SECRET_TOKEN), String(import.meta.env.SECRET_LOCAL), JSON.stringify(import.meta.env),
      ].join("|")}</pre>;
    }
  `,
};

async function withApp(run: (root: string) => Promise<void>) {
  const root = await mkdtemp(join(import.meta.dir, ".native-env-vars-"));
  const previous = process.env.VITE_PROCESS;
  process.env.VITE_PROCESS = "from-process";
  try {
    for (const [file, contents] of Object.entries(files))
      await Bun.write(join(root, file), contents);
    await run(root);
  } finally {
    if (previous === undefined) delete process.env.VITE_PROCESS;
    else process.env.VITE_PROCESS = previous;
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}

test.each([
  [false, "production", "production", "base-expanded"],
  [true, "development", "development", ""],
])(
  "exposes only public import.meta.env values (dev: %p)",
  async (dev, mode, modeValue, expanded) => {
    await withApp(async (root) => {
      const { serverEntry, clientEntry } = await buildTanStackStart({ root, outdir: "dist", dev });
      const { default: handler } = await import(pathToFileURL(serverEntry).href);
      const html = await (await handler.fetch(new Request("http://localhost/"))).text();
      const values = html.match(/<pre id="env">(.*?)<\/pre>/s)![1]!.split("|");
      expect(values.slice(0, 12)).toEqual([
        mode,
        String(dev),
        String(!dev),
        "true",
        "/",
        "base",
        modeValue,
        "local",
        expanded,
        "from-process",
        "undefined",
        "undefined",
      ]);

      let browser = "";
      for await (const file of new Bun.Glob("**/*.js").scan(join(root, "dist/public")))
        browser += await Bun.file(join(root, "dist/public", file)).text();
      expect(browser).toContain("from-process");
      expect(browser).toContain(`MODE: "${mode}"`);
      expect(browser).toContain(`SSR: false`);
      expect(browser).not.toContain("secret-marker");
      expect(browser).not.toContain("SECRET_LOCAL:");
      expect(await Bun.file(serverEntry).text()).not.toContain("secret-marker");
      expect(clientEntry).toContain("client-");
    });
  },
  60_000,
);

test("ignores values Bun preloaded for a different mode", async () => {
  await withApp(async (root) => {
    const previous = process.env.VITE_MODE_VALUE;
    try {
      process.env.VITE_MODE_VALUE = "development";
      expect((await loadPublicEnv(root, "production")).env.VITE_MODE_VALUE).toBe("production");
      process.env.VITE_MODE_VALUE = "exported";
      expect((await loadPublicEnv(root, "production")).env.VITE_MODE_VALUE).toBe("exported");
    } finally {
      if (previous === undefined) delete process.env.VITE_MODE_VALUE;
      else process.env.VITE_MODE_VALUE = previous;
    }
  });
});
