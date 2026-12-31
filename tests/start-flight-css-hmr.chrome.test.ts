import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { BrowserReload } from "../src/dev/browser-reload.ts";
import { ForgeDevServer } from "../src/dev/server.ts";
import { startFlightStylesheetUpdate } from "../src/dev/start-flight-css.ts";

const chrome = [
  Bun.which("chrome"),
  Bun.which("google-chrome"),
  Bun.which("chromium"),
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((path) => path && existsSync(path));

type Observation = {
  visit: number;
  draft: string;
  color: string;
  padding: string;
  background: string;
  border: string;
  stylesheets: [string, string];
  sameNode: boolean;
  probeCount: number;
  stagedLoaded: number;
};

const page = `<!doctype html>
<title>Flight CSS HMR</title>
<link rel="stylesheet" href="PREFIXapp.css">
<link rel="stylesheet" href="PREFIXextra.css">
<body>
  <div class="probe"><span>CSS probe</span></div>
  <input aria-label="Draft">
  <script>
    const visit = Number(sessionStorage.getItem('visits') ?? 0) + 1;
    sessionStorage.setItem('visits', visit);
    const input = document.querySelector('input');
    if (visit === 1) input.value = 'unsaved draft';
    const probe = document.querySelector('.probe');
    let previous;
    function report() {
      const style = getComputedStyle(probe);
      const links = [...document.querySelectorAll('link[rel=stylesheet]')];
      const body = JSON.stringify({
        visit, draft: input.value, color: style.color, background: style.backgroundColor,
        padding: getComputedStyle(probe.firstElementChild).paddingLeft, border: style.borderLeftWidth,
        sameNode: document.querySelector('.probe') === probe && document.querySelector('input') === input,
        probeCount: document.querySelectorAll('.probe').length,
        stagedLoaded: links.filter(link => link.media === 'not all' && link.sheet).length,
        stylesheets: links
          .filter(link => link.media !== 'not all').map(link => new URL(link.href).pathname),
      });
      if (body !== previous) {
        previous = body;
        void fetch('/observation', { method: 'POST', body });
      }
    }
    addEventListener('load', () => {
      report();
      setInterval(report, 25);
    });
  </script>
</body>`;

test.skipIf(!chrome)(
  "Chrome applies Flight CSS outputs atomically without replacing app nodes",
  async () => {
    const root = await mkdtemp(join(tmpdir(), "forge-flight-css-chrome-"));
    const source = join(root, "source");
    const watched = join(root, "watched");
    const browserReload = new BrowserReload();
    const published = new Map<string, string>();
    const observations: Observation[] = [];
    let delayed: { path: string; ready: Promise<void>; requested: boolean } | undefined;
    let release: (() => void) | undefined;
    let failOnce: string | undefined;

    async function build(color: string, padding: number, shared: string, border: number) {
      await Bun.write(
        join(source, "app.css"),
        `
      @import "./shared.css";
      .probe { --tone: ${color}; color: var(--tone); background-color: var(--shared);
        & > span { padding-left: ${padding}px; }
      }
    `,
      );
      await Bun.write(join(source, "shared.css"), `:root { --shared: ${shared}; }`);
      await Bun.write(join(source, "extra.css"), `.probe { border-left: ${border}px solid; }`);
      const bundled = await Bun.build({
        entrypoints: [join(source, "app.css"), join(source, "extra.css")],
        naming: "[name].[ext]",
        target: "browser",
      });
      const id = crypto.randomUUID().replaceAll("-", "");
      const directory = join(root, id);
      const flightDevPrefix = `/_forge/start/dev-${id}/`;
      const publicDir = join(directory, "public", flightDevPrefix.slice(1));
      await Bun.write(join(directory, "server.mjs"), "export default {};");
      for (const output of bundled.outputs) {
        const name = basename(output.path);
        const file = join(publicDir, name);
        await Bun.write(file, output);
      }
      return { directory, flightDevPrefix, publicDir };
    }

    let current: Awaited<ReturnType<typeof build>>;
    function activate(generation: typeof current) {
      for (const name of ["app.css", "extra.css"]) {
        published.set(generation.flightDevPrefix + name, join(generation.publicDir, name));
      }
      current = generation;
    }

    const dev = new ForgeDevServer({
      config: { server: { port: 0 } },
      root: watched,
      browserReload,
      async fetch(request) {
        const { pathname } = new URL(request.url);
        if (delayed && pathname === delayed.path) {
          delayed.requested = true;
          await delayed.ready;
        }
        if (pathname === failOnce) {
          failOnce = undefined;
          return new Response(null, { status: 404 });
        }
        if (pathname === "/observation" && request.method === "POST") {
          observations.push((await request.json()) as Observation);
          return new Response(null, { status: 204 });
        }
        if (pathname === "/") {
          return browserReload.injectResponse(
            new Response(page.replaceAll("PREFIX", current.flightDevPrefix), {
              headers: { "content-type": "text/html" },
            }),
            browserReload.snapshot().version,
          );
        }
        const file = published.get(pathname);
        return file ? new Response(Bun.file(file)) : new Response(null, { status: 404 });
      },
    });

    async function waitFor(label: string, ready: () => boolean) {
      const deadline = Date.now() + 6000;
      while (!ready()) {
        if (Date.now() >= deadline) {
          throw new Error(`Chrome did not reach ${label}: ${JSON.stringify(observations)}`);
        }
        await Bun.sleep(25);
      }
    }

    async function publish(next: typeof current, sourceFile: string) {
      const stylesheet = await startFlightStylesheetUpdate([sourceFile], current, next);
      activate(next);
      const payload = { type: "update" as const, stylesheet };
      browserReload.record(payload);
      dev.hmr.broadcast(payload);
      return stylesheet;
    }

    let browser: ReturnType<typeof Bun.spawn> | undefined;
    try {
      await mkdir(watched);
      const initial = await build("red", 2, "white", 1);
      activate(initial);
      const { url } = await dev.start();
      if (!chrome) throw new Error("Chrome is required for this test");
      browser = Bun.spawn(
        [
          chrome,
          ...(process.platform === "linux" ? ["--no-sandbox", "--disable-dev-shm-usage"] : []),
          "--headless=new",
          "--disable-gpu",
          "--no-first-run",
          `--user-data-dir=${join(root, "profile")}`,
          url.href,
        ],
        { stdout: "ignore", stderr: "ignore" },
      );

      const extra = initial.flightDevPrefix + "extra.css";
      const expected: Observation = {
        visit: 1,
        draft: "unsaved draft",
        color: "rgb(255, 0, 0)",
        padding: "2px",
        background: "rgb(255, 255, 255)",
        border: "1px",
        stylesheets: [initial.flightDevPrefix + "app.css", extra],
        sameNode: true,
        probeCount: 1,
        stagedLoaded: 0,
      };
      await waitFor(
        "initial page and WebSocket",
        () => observations.length > 0 && dev.hmr.clientCount() === 1,
      );
      expect(observations.at(-1)).toEqual(expected);

      const edits = [
        {
          next: await build("blue", 2, "white", 1),
          file: "app.css",
          style: { color: "rgb(0, 0, 255)" },
        },
        { next: await build("blue", 8, "white", 1), file: "app.css", style: { padding: "8px" } },
        {
          next: await build("blue", 8, "lime", 1),
          file: "shared.css",
          style: { background: "rgb(0, 255, 0)" },
        },
      ];
      for (const { next, file, style } of edits) {
        const href = next.flightDevPrefix + "app.css";
        expect(await publish(next, file)).toEqual({ from: expected.stylesheets[0], to: href });
        Object.assign(expected, style, { stylesheets: [href, extra] });
        await waitFor(file + " replacement", () => observations.at(-1)?.stylesheets[0] === href);
        expect(observations.at(-1)).toEqual(expected);
      }

      const multiple = await build("blue", 12, "lime", 4);
      const hrefs: Observation["stylesheets"] = [
        multiple.flightDevPrefix + "app.css",
        multiple.flightDevPrefix + "extra.css",
      ];
      delayed = {
        path: hrefs[1],
        ready: new Promise<void>((resolve) => {
          release = resolve;
        }),
        requested: false,
      };
      expect(await publish(multiple, "shared.css")).toHaveProperty("replacements");
      await waitFor(
        "first response with second replacement pending",
        () => delayed?.requested === true && observations.at(-1)?.stagedLoaded === 1,
      );
      expect(observations.at(-1)).toEqual({ ...expected, stagedLoaded: 1 });
      release?.();
      await waitFor("both replacements", () => observations.at(-1)?.stylesheets[1] === hrefs[1]);
      expect(observations.at(-1)).toEqual({
        ...expected,
        padding: "12px",
        border: "4px",
        stylesheets: hrefs,
      });

      const failure = await build("red", 20, "white", 6);
      failOnce = failure.flightDevPrefix + "extra.css";
      delayed = {
        path: failOnce,
        ready: new Promise<void>((resolve) => {
          release = resolve;
        }),
        requested: false,
      };
      const beforeFailure = observations.at(-1)!;
      expect(await publish(failure, "app.css")).toHaveProperty("replacements");
      await waitFor(
        "one response before the 404",
        () => delayed?.requested === true && observations.at(-1)?.stagedLoaded === 1,
      );
      expect(observations.at(-1)).toEqual({ ...beforeFailure, stagedLoaded: 1 });
      release?.();
      await waitFor("hard reload after the 404", () => observations.at(-1)?.visit === 2);
      expect(observations.at(-1)).toMatchObject({ visit: 2, padding: "20px", border: "6px" });
      for (const href of hrefs) expect((await fetch(new URL(href, url))).ok).toBe(true);

      const executable = await build("blue", 20, "white", 6);
      expect(await publish(executable, "app.tsx")).toBeUndefined();
      await waitFor("hard reload after a non-CSS change", () => observations.at(-1)?.visit === 3);
      expect(observations.at(-1)?.color).toBe("rgb(0, 0, 255)");
    } finally {
      release?.();
      browser?.kill("SIGKILL");
      await browser?.exited;
      await dev.stop(true);
      await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  },
  30_000,
);

for (const flight of [false, true])
  test.skipIf(!chrome)(
    `Chrome preserves real ${flight ? "Flight" : "Start"} state through two CSS outputs`,
    async () => {
      const example = flight ? "tanstack-flight-proof" : "tanstack-start";
      const root = await mkdtemp(resolve(import.meta.dir, `../examples/${example}/.css-hmr-`));
      const repo = resolve(import.meta.dir, "..");
      const plugin = pathToFileURL(join(repo, "src/plugins/tanstack-start.ts")).href;
      const shell = join(root, flight ? "shell.css" : "src/shell.css");
      const route = join(root, "src/reports.css");
      let server: ReturnType<typeof Bun.spawn<"ignore", "pipe", "inherit">> | undefined;
      let socket: WebSocket | undefined;
      const deadline = AbortSignal.timeout(25_000);
      const stop = () => server?.kill("SIGKILL");
      deadline.addEventListener("abort", stop);
      try {
        if (flight)
          await symlink(resolve(root, "../node_modules"), join(root, "node_modules"), "junction");
        const reports = `import { useEffect, useState } from "react";
export function Reports() {
  const [count, setCount] = useState(0);
  useEffect(() => { document.body.dataset.ready = "true"; }, []);
  return <button className="probe" onClick={() => setCount(count + 1)}>{count}</button>;
}`;
        const tanstackStart = flight
          ? { flight: { entry: "src/provider.tsx" } }
          : {
              routeStylesheets: { "/reports": "src/reports.css" },
            };
        await Promise.all(
          Object.entries({
            "package.json": flight
              ? await Bun.file(resolve(root, "../package.json")).text()
              : '{"type":"module"}',
            "forge.config.ts": `import { tanstackStartPlugin } from ${JSON.stringify(plugin)};
export default { plugins: [tanstackStartPlugin], server: { port: 0 },
  tanstackStart: ${JSON.stringify(tanstackStart)} };`,
            ...(flight
              ? {
                  "src/router.tsx": `import { createRootRoute, createRoute, createRouter, HeadContent, Link, Outlet, Scripts } from "@tanstack/react-router";
import { Suspense } from "react";
import { loadFlight } from "forge-start:flight";
const root = createRootRoute({ component: () => <html><head><HeadContent/></head><body>
<Link to="/">Home</Link><Link to="/reports">Reports</Link><Outlet/><Scripts/></body></html> });
const home = createRoute({ getParentRoute: () => root, path: "/", component: () => <h1>Home</h1> });
const route = createRoute({ getParentRoute: () => root, path: "/reports", staleTime: Infinity,
  loader: ({ abortController }) => loadFlight(abortController.signal),
  component: () => <Suspense fallback={null}>{route.useLoaderData()}</Suspense> });
export const getRouter = () => createRouter({ routeTree: root.addChildren([home, route]) });`,
                  "src/provider.tsx": `import { renderServerComponent } from "@tanstack/react-start/rsc";
import { Reports } from "./counter";
import { Theme } from "../theme";
export const renderFlight = () => renderServerComponent(<><Reports/><Theme/></>);`,
                  "src/counter.tsx": `"use client";
import "./reports.css";
${reports}`,
                  "theme.tsx": `"use client";
import "./shell.css";
export const Theme = () => <span />;`,
                  "shell.css": ".probe { padding-left: 2px; }",
                }
              : {
                  "src/router.ts": `import { createRouter } from "@tanstack/react-router";
import { routeTree } from "virtual:tanstack-route-tree";
export const getRouter = () => createRouter({ routeTree });`,
                  "src/routes/__root.tsx": `import { createRootRoute, HeadContent, Link, Outlet, Scripts } from "@tanstack/react-router";
import "../shell.css";
    export const Route = createRootRoute({ component: () => <html><head><HeadContent/></head><body>
<Link to="/">Home</Link><Link to="/reports">Reports</Link><Outlet/><Scripts/></body></html> });`,
                  "src/routes/index.tsx": `import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/")({ component: () => <h1>Home</h1> });`,
                  "src/routes/reports.tsx": `import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/reports")({});`,
                  "src/routes/reports.lazy.tsx": `import { createLazyFileRoute } from "@tanstack/react-router";
    ${reports}
export const Route = createLazyFileRoute("/reports")({ component: Reports });`,
                  "src/shell.css": ".probe { color: red; padding-left: 2px; }",
                }),
            "src/reports.css": ".probe { color: blue; border-left: 1px solid; }",
          }).map(([file, source]) => Bun.write(join(root, file), source)),
        );
        server = Bun.spawn([process.execPath, "--no-install", join(repo, "bin/forge.ts"), "dev"], {
          cwd: root,
          stdin: "ignore",
          stdout: "pipe",
          stderr: "inherit",
        });
        let output = "";
        let url: URL | undefined;
        const reader = server.stdout.getReader();
        try {
          while (!url) {
            const { value, done } = await reader.read();
            if (done) throw new Error(`Start dev exited before listening: ${output}`);
            output += new TextDecoder().decode(value);
            const listening = /listening at (http:\/\/\S+)/.exec(output)?.[1];
            if (listening) url = new URL(listening);
          }
        } finally {
          reader.releaseLock();
        }
        const endpoint = new URL("/_hmr", url);
        endpoint.protocol = "ws:";
        const connection = (socket = new WebSocket(endpoint));
        const next = <Kind extends "open" | "message">(type: Kind) =>
          new Promise<WebSocketEventMap[Kind]>((done, reject) => {
            if (deadline.aborted) return reject(deadline.reason);
            const abort = () => reject(deadline.reason);
            deadline.addEventListener("abort", abort, { once: true });
            connection.addEventListener(
              type,
              (event) => {
                deadline.removeEventListener("abort", abort);
                done(event);
              },
              { once: true, signal: deadline },
            );
          });
        await next("open");
        const edit = async (write: () => Promise<unknown>) => {
          const event = next("message");
          await write();
          return JSON.parse((await event).data);
        };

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
        const waitFor = (expression: string) =>
          view.evaluate(`new Promise((resolve, reject) => {
      const start = performance.now();
      function check() {
        const probe = document.querySelector('.probe');
        const style = probe && getComputedStyle(probe);
        if (${expression}) return resolve(true);
        if (performance.now() - start > 5000) return reject(new Error('Start CSS condition timed out'));
        requestAnimationFrame(check);
      }
      check();
    })`);
        const sheets = () =>
          view.evaluate<string[]>(
            `Array.from(document.querySelectorAll('link[rel=stylesheet]'), link => link.href)`,
          );
        await view.navigate(new URL("/reports", url).href);
        await waitFor(`document.body.dataset.ready && style?.color === 'rgb(0, 0, 255)'`);
        await view.click(".probe");
        await waitFor(`probe?.textContent === '1'`);
        await view.evaluate(`(globalThis.originalProbe = document.querySelector('.probe'), true)`);
        const previous = await sheets();
        expect(previous).toHaveLength(2);

        const updated = await edit(() =>
          Promise.all([
            Bun.write(
              shell,
              flight
                ? ".probe { padding-left: 7px; }"
                : ".probe { color: orange; padding-left: 7px; }",
            ),
            Bun.write(route, ".probe { color: green; border-left: 4px solid; }"),
          ]),
        );
        expect(updated.type).toBe("update");
        expect(updated.stylesheet).toBeDefined();
        await waitFor(
          `style?.color === 'rgb(0, 128, 0)' && style.paddingLeft === '7px' && style.borderLeftWidth === '4px'`,
        );
        expect(
          await view.evaluate(`document.querySelector('.probe') === globalThis.originalProbe &&
      document.querySelectorAll('.probe').length === 1 && globalThis.originalProbe.textContent === '1'`),
        ).toBe(true);
        const published = await sheets();
        expect(published).toHaveLength(2);
        expect(published.every((href) => !previous.includes(href))).toBe(true);
        for (const href of previous) expect((await fetch(href)).ok).toBe(true);

        const rejected = await edit(() => Bun.write(route, ".probe { color green; }"));
        expect(rejected.type).toBe("error");
        expect(await sheets()).toEqual(published);
        await waitFor(
          `probe === globalThis.originalProbe && probe.textContent === '1' && style.color === 'rgb(0, 128, 0)'`,
        );
        await view.click('a[href="/"]');
        await waitFor(
          `location.pathname === '/' && document.querySelector('h1')?.textContent === 'Home'`,
        );
        await view.click('a[href="/reports"]');
        await waitFor(
          `location.pathname === '/reports' && style?.color === 'rgb(0, 128, 0)' && style.paddingLeft === '7px'`,
        );
        expect(await sheets()).toEqual(published);
      } finally {
        deadline.removeEventListener("abort", stop);
        socket?.close();
        stop();
        await server?.exited;
        await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      }
    },
    30_000,
  );
