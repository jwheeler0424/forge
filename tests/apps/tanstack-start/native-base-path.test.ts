import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { validateForgeConfig } from "../../../src/config/schema.ts";
import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build.ts";
import { resolveStartBasePaths } from "../../../src/plugins/tanstack-start-env-vars.ts";
import { prerenderStartPaths } from "../../../src/plugins/tanstack-start-prerender.ts";

const suffix = process.platform === "win32" ? ".exe" : "";
const rustCompiler = join(
  import.meta.dir,
  "../../../crates/forge-start-compiler/target/debug",
  `forge-start-compiler${suffix}`,
);
const chrome = [
  Bun.which("chrome"),
  Bun.which("google-chrome"),
  Bun.which("chromium"),
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((path) => path && existsSync(path));

const files = {
  "package.json": '{"type":"module","dependencies":{"@tanstack/react-start":"*"}}',
  "public/robots.txt": "User-agent: *",
  "src/logo.svg": '<svg xmlns="http://www.w3.org/2000/svg"/>',
  "src/greet.ts": `
    import { createServerFn } from "@tanstack/react-start";
    export const greet = createServerFn({ method: "GET" }).handler(() => "from-server");
  `,
  "src/router.ts":
    'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
  "src/routes/__root.tsx":
    'import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <html><head/><body><Outlet/><Scripts/></body></html> });',
  "src/routes/index.tsx": `
    import { createFileRoute, Link } from "@tanstack/react-router";
    import { useEffect, useState } from "react";
    import logo from "../logo.svg";
    import { greet } from "../greet";
    export const Route = createFileRoute("/")({ component: Page });
    function Page() {
      const [message, setMessage] = useState("idle");
      useEffect(() => { document.body.dataset.ready = "yes"; }, []);
      return <main>
        <img src={logo} alt="logo" />
        <p id="base">{import.meta.env.BASE_URL}</p>
        <Link id="next" to="/other">next</Link>
        <button id="call" onClick={async () => setMessage(await greet())}>{message}</button>
      </main>;
    }
  `,
  "src/routes/other.tsx": `
    import { createFileRoute } from "@tanstack/react-router";
    export const Route = createFileRoute("/other")({ component: () => <p id="other">other page</p> });
  `,
};

async function withApp(run: (root: string) => Promise<void>) {
  const root = await mkdtemp(join(import.meta.dir, ".native-base-path-"));
  try {
    for (const [file, contents] of Object.entries(files))
      await Bun.write(join(root, file), contents);
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}

test("derives upstream base paths and rejects unsafe values", () => {
  expect(resolveStartBasePaths()).toEqual({
    publicBase: "/",
    routerBasepath: "/",
    serverFnBase: "/_serverFn/",
  });
  expect(resolveStartBasePaths("app")).toEqual({
    publicBase: "/app/",
    routerBasepath: "app",
    serverFnBase: "/app/_serverFn/",
  });
  expect(resolveStartBasePaths("/_ui/", "/")).toMatchObject({
    publicBase: "/_ui/",
    serverFnBase: "/_serverFn/",
  });
  for (const value of ["https://cdn.example/", "//host/x", "/a/../b", '/"x'])
    expect(() => resolveStartBasePaths(value)).toThrow("must be a URL path");
  expect(() => validateForgeConfig({ tanstackStart: { router: { basepath: 1 } } })).toThrow();
});

test("serves SSR, assets, public files and server functions under the base", async () => {
  await withApp(async (root) => {
    const { serverEntry, clientUrl } = await buildTanStackStart({
      root,
      outdir: "dist",
      base: "/app/",
      rustCompiler,
    });
    expect(clientUrl).toStartWith("/app/_forge/start/");
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const get = (path: string) => handler.fetch(new Request(new URL(path, "http://localhost")));
    const page = await get("/app/");
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('id="base">/app/');
    expect(html).toContain('href="/app/other"');
    const logo = html.match(/src="(\/app\/_forge\/start\/asset-[\w-]+\.svg)"/)![1]!;
    expect((await get(logo)).status).toBe(200);
    expect((await get(clientUrl)).status).toBe(200);
    expect(await (await get("/app/robots.txt")).text()).toBe("User-agent: *");
    expect((await get("/app/_forge/start/missing.js")).status).toBe(404);

    if (!chrome) return;
    const requests: string[] = [];
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(request) {
        requests.push(new URL(request.url).pathname);
        return handler.fetch(request);
      },
    });
    try {
      await using view = new Bun.WebView({
        backend:
          process.platform === "linux"
            ? {
                type: "chrome",
                path: "/usr/bin/chromium",
                argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
                url: false,
              }
            : { type: "chrome", url: false },
      });
      const until = async (expression: string) => {
        const deadline = Date.now() + 10_000;
        while (!(await view.evaluate(expression))) {
          if (Date.now() > deadline) throw new Error(`Timed out waiting for ${expression}`);
          await Bun.sleep(50);
        }
      };
      await view.navigate(new URL("/app/", server.url).href);
      await until('document.body?.dataset.ready === "yes"');
      await view.evaluate('document.getElementById("call").click()');
      await until('document.getElementById("call")?.textContent === "from-server"');
      expect(requests.some((path) => path.startsWith("/app/_serverFn/"))).toBe(true);
      await view.evaluate('(window.sameDocument = true, document.getElementById("next").click())');
      await until('!!document.getElementById("other")');
      expect(await view.evaluate("location.pathname")).toBe("/app/other");
      expect(await view.evaluate("window.sameDocument")).toBe(true);
    } finally {
      await server.stop(true);
    }
  });
}, 90_000);

test("applies router.basepath without moving assets", async () => {
  await withApp(async (root) => {
    const { serverEntry, clientUrl } = await buildTanStackStart({
      root,
      outdir: "dist",
      basepath: "/shop",
      rustCompiler,
    });
    expect(clientUrl).toStartWith("/_forge/start/");
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const page = await handler.fetch(new Request("http://localhost/shop/other"));
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("other page");
    await prerenderStartPaths({
      outdir: join(root, "dist"),
      handler,
      paths: ["/other"],
      basepath: "/shop",
    });
    expect(await Bun.file(join(root, "dist/public/other/index.html")).text()).toContain(
      "other page",
    );
  });
}, 90_000);

test("rejects a base path combined with Flight", async () => {
  await withApp(async (root) => {
    await expect(
      buildTanStackStart({
        root,
        outdir: "dist",
        base: "/app/",
        flight: { entry: "src/flight.tsx" },
      }),
    ).rejects.toThrow("Flight does not support a base path");
  });
});
