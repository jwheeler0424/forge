import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, symlink } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build.ts";

const rustCompiler = join(
  import.meta.dir,
  "../../../crates/forge-start-compiler/target/debug",
  `forge-start-compiler${process.platform === "win32" ? ".exe" : ""}`,
);

test.each(["installed", "linked workspace"])(
  "React Start discovers %s actions through Bun exports and invokes them in Chrome",
  async (layout) => {
    const directory = await mkdtemp(join(import.meta.dir, ".native-package-actions-"));
    const linked = layout === "linked workspace";
    const root = linked ? join(directory, "apps/web") : directory;
    let server: ReturnType<typeof Bun.serve> | undefined;
    let view: Bun.WebView | undefined;
    try {
      const publicPackage = "node_modules/@forge-fixture/public-actions";
      const packageRoot = "node_modules/@forge-fixture/action-provider";
      const packageFile = `${packageRoot}/src/greet.functions.ts`;
      const ssrFile = `${publicPackage}/src/ssr.functions.ts`;
      const appFile = "src/app.functions.ts";
      const fixtures = {
        "package.json": JSON.stringify({
          name: "forge-fixture-web",
          type: "module",
          dependencies: { "@tanstack/react-start": "1.170.1" },
        }),
        "src/router.ts": `
        import { createRouter } from "@tanstack/react-router";
        import { routeTree } from "virtual:tanstack-route-tree";
        export const getRouter = () => createRouter({ routeTree });
      `,
        "src/routes/__root.tsx": `
        import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router";
        export const Route = createRootRoute({ component: () => <html><head/><body><Outlet/><Scripts/></body></html> });
      `,
        "src/routes/index.tsx": `
        import { useEffect, useState } from "react";
        import { createFileRoute } from "@tanstack/react-router";
        import { selected, target } from "@forge-fixture/public-actions/public";
        import { appAction } from "../app.functions";
        ${linked ? 'import { greet as direct } from "../../../../packages/action-provider/src/greet.functions";' : ""}
        export const Route = createFileRoute("/")({
          loader: async () => [await appAction(), await selected(), await target()${linked ? ", await direct()" : ""}],
          component: Page,
        });
        function Page() {
          const [ready, setReady] = useState(false);
          const [result, setResult] = useState("waiting");
          useEffect(() => setReady(true), []);
          return <><p>{Route.useLoaderData().join(" ")}</p><button disabled={!ready} onClick={async () => setResult(await selected())}>Call</button><output>{result}</output></>;
        }
      `,
        [appFile]: `
        import { createServerFn } from "@tanstack/react-start";
        export const appAction = createServerFn().handler(() => "app-result");
      `,
        [`${publicPackage}/package.json`]: JSON.stringify({
          name: "@forge-fixture/public-actions",
          type: "module",
          exports: {
            "./public": { browser: "./src/browser.ts", default: "./src/public.ts" },
          },
        }),
        [`${publicPackage}/src/browser.ts`]: `
        export * from "./shared";
        export const target = () => "forge-fixture-browser-export";
      `,
        [`${publicPackage}/src/public.ts`]: `
        export * from "./shared";
        export { target } from "./ssr.functions";
      `,
        [`${publicPackage}/src/shared.ts`]: `
        export { intermediate as selected } from "@forge-fixture/action-provider/aliases";
      `,
        [ssrFile]: `
        import { createServerFn } from "@tanstack/react-start";
        export const target = createServerFn().handler(() => "forge-fixture-ssr-export");
      `,
        [`${packageRoot}/package.json`]: JSON.stringify({
          name: "@forge-fixture/action-provider",
          type: "module",
          exports: { "./aliases": "./src/aliases.ts" },
        }),
        [`${packageRoot}/src/aliases.ts`]:
          'export { greet as intermediate } from "./greet.functions";',
        [packageFile]: `
        import { createServerFn } from "@tanstack/react-start";
        import { packageGreeting } from "./greeting.server";
        export const greet = createServerFn().handler(() => packageGreeting());
      `,
        [`${packageRoot}/src/greeting.server.ts`]: `
        export const packageGreeting = () => "package-result";
      `,
        [`${packageRoot}/src/unused.functions.ts`]: `
        import { createServerFn } from "@tanstack/react-start";
        export const unused = createServerFn().handler(() => "unreachable-package-provider");
      `,
      };
      const member = join(directory, "packages/action-provider");
      await Promise.all(
        Object.entries(fixtures).map(([file, source]) =>
          Bun.write(
            linked && file.startsWith(`${packageRoot}/`)
              ? join(member, file.slice(packageRoot.length + 1))
              : join(root, file),
            source,
          ),
        ),
      );
      if (linked) {
        await Bun.write(
          join(directory, "package.json"),
          JSON.stringify({ workspaces: ["apps/*", "packages/*"] }),
        );
        await mkdir(join(root, "node_modules/@forge-fixture"), { recursive: true });
        await symlink(member, join(root, packageRoot), "junction");
      }

      const result = await buildTanStackStart({ root, outdir: "dist", rustCompiler });
      const packageId = Buffer.from(packageFile).toString("base64url");
      const appId = Buffer.from(appFile).toString("base64url");
      const ssrId = Buffer.from(ssrFile).toString("base64url");
      const serverSource = await Bun.file(result.serverEntry).text();
      expect(serverSource).toContain(packageId);
      expect(serverSource).toContain(ssrId);
      expect(serverSource).toContain("package-result");
      expect(serverSource).not.toContain("unreachable-package-provider");
      const publicRoot = join(root, "dist/public");
      const assets = await Array.fromAsync(
        new Bun.Glob("**/*").scan({ cwd: publicRoot, onlyFiles: true }),
      );
      const browser = Buffer.concat(
        await Promise.all(assets.map((file) => Bun.file(join(publicRoot, file)).bytes())),
      );
      for (const id of [packageId, appId]) expect(browser.includes(Buffer.from(id))).toBe(true);
      expect(browser.includes(Buffer.from("forge-fixture-browser-export"))).toBe(true);
      for (const privateText of [
        ssrId,
        "forge-fixture-ssr-export",
        "package-result",
        "app-result",
        "greeting.server",
        "unreachable-package-provider",
      ]) {
        expect(browser.includes(Buffer.from(privateText))).toBe(false);
      }

      const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
      const requests: string[] = [];
      server = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        fetch(request) {
          const path = new URL(request.url).pathname;
          if (path.startsWith("/_serverFn/")) requests.push(path);
          return handler.fetch(request);
        },
      });
      const response = await fetch(server.url);
      expect(response.status).toBe(200);
      expect(await response.text()).toContain(
        linked
          ? "app-result package-result forge-fixture-ssr-export package-result"
          : "app-result package-result forge-fixture-ssr-export",
      );
      expect(requests).toEqual([]);

      view = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
      await view.navigate(server.url.href);
      await view.evaluate(`new Promise((resolve, reject) => {
      const timeout = setTimeout(() => { observer.disconnect(); reject(new Error("hydration timed out")); }, 5000);
      const check = () => {
        if (document.querySelector("button:enabled")) { clearTimeout(timeout); observer.disconnect(); resolve(true); }
      };
      const observer = new MutationObserver(check);
      observer.observe(document, { subtree: true, attributes: true });
      check();
    })`);
      await view.click("button");
      expect(
        await view.evaluate(`new Promise((resolve, reject) => {
      const timeout = setTimeout(() => { observer.disconnect(); reject(new Error("action timed out")); }, 5000);
      const check = () => {
        const result = document.querySelector("output").textContent;
        if (result !== "waiting") { clearTimeout(timeout); observer.disconnect(); resolve(result); }
      };
      const observer = new MutationObserver(check);
      observer.observe(document, { subtree: true, childList: true, characterData: true });
      check();
    })`),
      ).toBe("package-result");
      expect(requests).toEqual([`/_serverFn/${packageId}`]);
    } finally {
      view?.close();
      await server?.stop(true);
      await rm(directory, { recursive: true, force: true });
    }
  },
  20_000,
);
