import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

async function browserNavigation<T>(
  step: string,
  navigation: Promise<T>,
  milliseconds = 4_000,
): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      navigation,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error(`Chrome timed out: ${step}`)), milliseconds);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

test("Chrome uses Forge dev for deep links, reloads, and client navigation", async () => {
  const server = Bun.spawn(
    [process.execPath, "--no-install", join(import.meta.dir, "../../../bin/forge.ts"), "dev"],
    {
      cwd: import.meta.dir,
      stdout: "pipe",
      stderr: "inherit",
    },
  );
  const output = server.stdout.getReader();
  try {
    let url: string | undefined;
    await browserNavigation(
      "start Forge",
      (async () => {
        const { value } = await output.read();
        url = new TextDecoder().decode(value).match(/http:\/\/\S+/)?.[0];
      })(),
    );
    if (!url) throw new Error("Forge did not report a listening URL");
    await using browser = new Bun.WebView({ backend: "chrome" });
    async function expectRoute(pathname: string, heading: string) {
      const deadline = Date.now() + 3_000;
      let actual: unknown;
      do {
        actual = await browser.evaluate(
          '[location.pathname, document.querySelector("h1")?.textContent]',
        );
        if (Bun.deepEquals(actual, [pathname, heading])) break;
        await Bun.sleep(25);
      } while (Date.now() < deadline);
      expect(actual).toEqual([pathname, heading]);
    }

    await browserNavigation("open deep link", browser.navigate(new URL("/posts/first", url).href));
    await expectRoute("/posts/first", "First post");
    await browserNavigation("reload deep link", browser.reload());
    await expectRoute("/posts/first", "First post");
    await browser.evaluate('document.documentElement.dataset.conformanceSession = "router"');

    await browser.click('a[href="/posts/missing"]');
    await expectRoute("/posts/missing", "Post not found");
    const history = (await browser.cdp("Page.getNavigationHistory")) as {
      currentIndex: number;
      entries: { id: number }[];
    };
    const previous = history.entries[history.currentIndex - 1];
    expect(previous).toBeDefined();
    await browser.cdp("Page.navigateToHistoryEntry", { entryId: previous!.id });
    await expectRoute("/posts/first", "First post");
    await browser.click('a[href="/"]');
    await expectRoute("/", "TanStack Router + Forge");
    await browser.click('a[href="/posts/first"]');
    await expectRoute("/posts/first", "First post");
    await browser.click('a[href="/"]');
    await expectRoute("/", "TanStack Router + Forge");

    await browser.click('a[href="/reports"]');
    await expectRoute("/reports", "Dashboard reports");
    expect(await browser.evaluate("document.documentElement.dataset.conformanceSession")).toBe(
      "router",
    );
  } finally {
    server.kill();
    await output.cancel();
    await server.exited;
  }
}, 20_000);

test.each(["project", "external"] as const)(
  "Chrome watches a %s physical mount and virtual route configuration",
  async (location) => {
    const fixture = await mkdtemp(join(import.meta.dir, ".forge-watch-"));
    const root = join(fixture, "app");
    const mounted = join(location === "project" ? root : fixture, "mounted");
    const replacement = join(location === "project" ? root : fixture, "replacement");
    const virtualConfig = join(root, "virtual-routes.ts");
    const route = (path: string, heading: string) => `
      import { createFileRoute } from "@tanstack/react-router";
      export const Route = createFileRoute(${JSON.stringify(path)})({
        component: () => <h1>${heading}</h1>,
      });
    `;
    const configure = (prefix: string, directory = "mounted") =>
      Bun.write(
        virtualConfig,
        `
      export const routes = { type: "root", file: "__root.tsx", children: [
        { type: "physical", pathPrefix: ${JSON.stringify(prefix)}, directory: ${JSON.stringify(`${location === "project" ? "../.." : "../../.."}/${directory}`)} },
      ] };
    `,
      );
    await mkdir(mounted, { recursive: true });
    await mkdir(replacement, { recursive: true });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(
      join(root, "forge.config.ts"),
      `
      import { tanstackRouterPlugin } from ${JSON.stringify(pathToFileURL(join(import.meta.dir, "../../../src/plugins/tanstack-router.ts")).href)};
      export default { server: { html: "index.html", port: 0 }, plugins: [tanstackRouterPlugin] };
    `,
    );
    await Bun.write(join(root, "tsr.config.json"), '{"virtualRouteConfig":"./virtual-routes.ts"}');
    await configure("/docs");
    await Bun.write(
      join(root, "src/routes/__root.tsx"),
      `
      import { createRootRoute, Outlet } from "@tanstack/react-router";
      export const Route = createRootRoute({ component: () => <Outlet />, notFoundComponent: () => <h1>Not found</h1> });
    `,
    );
    await Bun.write(
      join(root, "src/main.tsx"),
      `
      import React from "react";
      import { createRoot } from "react-dom/client";
      import { createRouter, RouterProvider } from "@tanstack/react-router";
      import { routeTree } from "virtual:tanstack-route-tree";
      createRoot(document.getElementById("app")!).render(<RouterProvider router={createRouter({ routeTree })} />);
    `,
    );
    await Bun.write(
      join(root, "index.html"),
      '<div id="app"></div><script type="module" src="/src/main.tsx"></script>',
    );
    const hello = join(mounted, "hello.tsx");
    const added = join(mounted, "new.tsx");
    await Bun.write(hello, route("/docs/hello", "Hello initial"));

    const server = Bun.spawn(
      [process.execPath, "--no-install", join(import.meta.dir, "../../../bin/forge.ts"), "dev"],
      {
        cwd: root,
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    const output = server.stdout.getReader();
    const errors = new Response(server.stderr).text();
    try {
      let url: string | undefined;
      await browserNavigation(
        "start fixture",
        Promise.race([
          (async () => {
            let text = "";
            for (;;) {
              const { value, done } = await output.read();
              if (done) {
                const code = await server.exited;
                throw new Error(`Forge exited ${code}: ${await errors}`);
              }
              text += new TextDecoder().decode(value);
              url = text.match(/http:\/\/\S+/)?.[0];
              if (url) return;
            }
          })(),
          server.exited.then(async (code) => {
            throw new Error(`Forge exited ${code}: ${await errors}`);
          }),
        ]),
        20_000,
      );
      if (!url) throw new Error("Forge did not report a listening URL");
      await using browser = new Bun.WebView({ backend: "chrome" });
      const heading = async (expected: string) => {
        const deadline = Date.now() + 8_000;
        let actual: unknown;
        do {
          actual = await browserNavigation(
            "read mounted heading",
            browser.evaluate('document.querySelector("h1")?.textContent'),
            1_000,
          ).catch(() => undefined);
          if (actual === expected) return;
          await Bun.sleep(50);
        } while (Date.now() < deadline);
        expect(actual).toBe(expected);
      };
      const version = () =>
        browserNavigation(
          "read reload version",
          browser.evaluate('document.querySelector("script[src*=browser-reload]")?.src'),
          1_000,
        ).catch(() => undefined);
      const changed = async (previous: unknown) => {
        const deadline = Date.now() + 8_000;
        let actual: unknown;
        do {
          actual = await version();
          if (actual && actual !== previous) return;
          await Bun.sleep(50);
        } while (Date.now() < deadline);
        expect(actual).not.toBe(previous);
      };
      await browserNavigation(
        "open mounted route",
        browser.navigate(new URL("/docs/hello", url).href),
      );
      await heading("Hello initial");
      await Bun.sleep(250);

      await Bun.write(hello, route("/docs/hello", "Hello edited"));
      await heading("Hello edited");

      let previous = await version();
      await Bun.write(added, route("/docs/new", "New route"));
      await changed(previous);
      await browserNavigation("open added route", browser.navigate(new URL("/docs/new", url).href));
      await heading("New route");

      await configure("/guide");
      await heading("Not found");
      await browserNavigation(
        "open reconfigured route",
        browser.navigate(new URL("/guide/new", url).href),
      );
      await heading("New route");

      previous = await version();
      await rm(added);
      await changed(previous);
      await heading("Not found");

      const replacementRoute = join(replacement, "next.tsx");
      previous = await version();
      await Bun.write(replacementRoute, route("/other/next", "Replacement initial"));
      if (location === "project") await changed(previous);
      previous = await version();
      await configure("/other", "replacement");
      await changed(previous);
      await browserNavigation(
        "open replacement mount",
        browser.navigate(new URL("/other/next", url).href),
      );
      await heading("Replacement initial");

      await Bun.write(replacementRoute, route("/other/next", "Replacement edited"));
      await heading("Replacement edited");

      previous = await version();
      await rm(replacementRoute);
      await changed(previous);
      await heading("Not found");

      if (location === "external") {
        previous = await version();
        await Bun.write(hello, route("/guide/hello", "Unwatched"));
        await Bun.write(join(fixture, "unrelated.ts"), "export {};");
        await Bun.sleep(500);
        expect(await version()).toBe(previous);
      }
    } finally {
      server.kill();
      await output.cancel();
      await server.exited;
      await rm(fixture, { recursive: true, force: true });
    }
  },
  60_000,
);
