import { expect, test } from "bun:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const css = (color: string) => `@layer route { .probe { color: ${color}; } }`;

test.each([false, true])(
  "ordinary Start swaps parsed CSS in Chrome (owned: %s)",
  async (owned) => {
    const root = await mkdtemp(join(import.meta.dir, ".ordinary-start-css-"));
    const plugin = pathToFileURL(join(import.meta.dir, "../../../src/plugins/tanstack-start.ts"));
    const stylesheet = owned ? "src/routes/reports.css" : "src/app.css";
    try {
      await Promise.all([
        symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
        Bun.write(join(root, "package.json"), '{"type":"module"}'),
        Bun.write(
          join(root, "forge.config.ts"),
          `
        import { tanstackStartPlugin } from ${JSON.stringify(plugin.href)};
        export default { plugins: [tanstackStartPlugin], server: { port: 0 },
          ${owned ? `tanstackStart: { routeStylesheets: { "/reports": "${stylesheet}" } },` : ""}
        };`,
        ),
        Bun.write(
          join(root, "src/router.tsx"),
          `
        import { createRouter } from "@tanstack/react-router";
        import { routeTree } from "virtual:tanstack-route-tree";
        export function getRouter() { return createRouter({ routeTree }); }`,
        ),
        Bun.write(
          join(root, "src/routes/__root.tsx"),
          `
        import { createRootRoute, HeadContent, Link, Outlet, Scripts } from "@tanstack/react-router";
        ${owned ? "" : 'import "../app.css";'}
        export const Route = createRootRoute({ component: () => <html><head><HeadContent /></head>
          <body><Link to="/">Home</Link><Link to="/reports">Reports</Link><Outlet /><Scripts /></body></html> });`,
        ),
        Bun.write(
          join(root, "src/routes/index.tsx"),
          `
        import { createFileRoute } from "@tanstack/react-router";
        export const Route = createFileRoute("/")({ component: () => <h1>Home page</h1> });`,
        ),
        Bun.write(
          join(root, "src/routes/reports.tsx"),
          `
        import { createFileRoute } from "@tanstack/react-router";
        export const Route = createFileRoute("/reports")({});`,
        ),
        Bun.write(
          join(root, "src/routes/reports.lazy.tsx"),
          `
        import { createLazyFileRoute } from "@tanstack/react-router";
        import { useEffect, useState } from "react";
        ${owned ? "" : 'import styles from "../schema.module.css";'}
        function Counter() {
          const [count, setCount] = useState(0);
          const [ready, setReady] = useState(false);
          useEffect(() => setReady(true), []);
          return <button className={${owned ? '"probe"' : '"probe " + styles.extra'}} disabled={!ready} onClick={() => setCount(count + 1)}>Count: {count}</button>;
        }
        export const Route = createLazyFileRoute("/reports")({ component: Counter });`,
        ),
        Bun.write(join(root, stylesheet), css("rgb(10, 20, 30)")),
        ...(!owned
          ? [Bun.write(join(root, "src/schema.module.css"), ".extra { margin: 3px; }")]
          : []),
      ]);
      const child = Bun.spawn(
        [process.execPath, "--no-install", join(import.meta.dir, "../../../bin/forge.ts"), "dev"],
        {
          cwd: root,
          stdout: "pipe",
          stderr: "inherit",
        },
      );
      const deadline = AbortSignal.timeout(35_000);
      const terminate = () => child.kill("SIGKILL");
      deadline.addEventListener("abort", terminate);
      try {
        let output = "";
        let url: URL | undefined;
        const reader = child.stdout.getReader();
        try {
          while (!url) {
            const { value, done } = await reader.read();
            if (done) throw new Error(`Start dev exited before listening: ${output}`);
            output += Buffer.from(value).toString();
            const match = /Forge dev server listening at (http:\/\/\S+)\s/.exec(output);
            if (match) url = new URL(match[1]!);
          }
        } finally {
          reader.releaseLock();
        }
        await using view = new Bun.WebView({ backend: process.platform === "linux" ? { type: "chrome", path: "/usr/bin/chromium", argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"], url: false } : { type: "chrome", url: false } });
        const socket = new URL("/_hmr", url);
        socket.protocol = "ws:";
        const hmr = new WebSocket(socket);
        const event = (type: "open" | "message") =>
          new Promise<Event>((resolve, reject) => {
            const signal = AbortSignal.timeout(7_000);
            signal.addEventListener("abort", () => reject(signal.reason));
            hmr.addEventListener(type, resolve, { once: true, signal });
          });
        try {
          await event("open");
          const change = async (source: string, file = stylesheet) => {
            const message = event("message");
            await Bun.write(join(root, file), source);
            return JSON.parse(((await message) as MessageEvent).data);
          };
          const reports = new URL("/reports", url).href;
          const color = () =>
            view.evaluate('getComputedStyle(document.querySelector(".probe")).color');
          const count = () => view.evaluate('document.querySelector(".probe")?.textContent');
          const document = () => view.evaluate("performance.timeOrigin");
          const scripts = async () => {
            const html = await (await fetch(reports)).text();
            return new Set(
              [...html.matchAll(/\/_forge\/start\/[\w-]+\.js/g)].map(([path]) => path),
            );
          };
          const oldScripts = await scripts();
          expect(oldScripts.size).toBeGreaterThan(0);
          await view.navigate(reports);
          await expect.poll(color).toBe("rgb(10, 20, 30)");
          await expect
            .poll(() => view.evaluate('document.querySelector(".probe")?.disabled'))
            .toBe(false);
          await view.click(".probe");
          await expect.poll(count).toBe("Count: 1");
          const before = await document();
          const changed = await change(css("rgb(40, 50, 60)"));
          expect(changed).toMatchObject({
            type: "update",
            stylesheet: { from: expect.any(String), to: expect.any(String) },
          });
          await expect.poll(color).toBe("rgb(40, 50, 60)");
          expect(await count()).toBe("Count: 1");
          expect(await document()).toBe(before);

          const rejected = await change(".probe { color red; background: blue }");
          expect(rejected).toMatchObject({
            type: "error",
            message: expect.stringContaining("Unexpected token"),
          });
          await view.click(".probe");
          await expect.poll(count).toBe("Count: 2");
          expect(await document()).toBe(before);
          expect(await color()).toBe("rgb(40, 50, 60)");

          await view.click('a[href="/"]');
          await expect
            .poll(() => view.evaluate('document.querySelector("h1")?.textContent'))
            .toBe("Home page");
          await view.click('a[href="/reports"]');
          await expect.poll(color).toBe("rgb(40, 50, 60)");
          expect(
            await view.evaluate(`performance.getEntriesByType("resource")
          .filter(entry => new URL(entry.name).pathname.startsWith("/_forge/start/") && entry.responseStatus >= 400)
          .map(entry => entry.name)`),
          ).toEqual([]);
          await view.navigate(reports);
          await expect.poll(color).toBe("rgb(40, 50, 60)");
          const currentScripts = await scripts();
          if (owned) expect([...oldScripts].some((path) => !currentScripts.has(path))).toBe(true);
          for (const href of [
            ...oldScripts,
            ...currentScripts,
            changed.stylesheet.from,
            changed.stylesheet.to,
          ])
            expect((await fetch(new URL(href, url))).status).toBe(200);

          if (!owned) {
            await change(css("rgb(40, 50, 60)"));
            await view.navigate(reports);
            expect(
              await view.evaluate('getComputedStyle(document.querySelector(".probe")).marginTop'),
            ).toBe("3px");
            const beforeFallback = await document();
            const fallback = await change(".renamed { margin: 3px; }", "src/schema.module.css");
            expect(fallback.type).toBe("update");
            expect(fallback.stylesheet).toBeUndefined();
            await expect.poll(document).not.toBe(beforeFallback);
            await expect
              .poll(() =>
                view.evaluate('getComputedStyle(document.querySelector(".probe")).marginTop'),
              )
              .toBe("0px");
          }
        } finally {
          hmr.close();
        }
      } finally {
        deadline.removeEventListener("abort", terminate);
        terminate();
        await child.exited;
      }
    } finally {
      await rm(root, { recursive: true, force: true, maxRetries: 3 });
    }
  },
  40_000,
);
