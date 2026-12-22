import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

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
      const body = JSON.stringify({
        visit, draft: input.value, color: style.color, background: style.backgroundColor,
        padding: getComputedStyle(probe.firstElementChild).paddingLeft, border: style.borderLeftWidth,
        stylesheets: [...document.querySelectorAll('link[rel=stylesheet]')]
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
  "Chrome applies Flight CSS semantics in place and reloads for multiple outputs",
  async () => {
    const root = await mkdtemp(join(tmpdir(), "forge-flight-css-chrome-"));
    const source = join(root, "source");
    const watched = join(root, "watched");
    const browserReload = new BrowserReload();
    const published = new Map<string, string>();
    const observations: Observation[] = [];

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
      expect(await publish(multiple, "shared.css")).toBeUndefined();
      await waitFor("navigation after multi-output update", () => observations.at(-1)?.visit === 2);
      expect(observations.at(-1)).toEqual({
        ...expected,
        visit: 2,
        draft: "",
        padding: "12px",
        border: "4px",
        stylesheets: [multiple.flightDevPrefix + "app.css", multiple.flightDevPrefix + "extra.css"],
      });
    } finally {
      browser?.kill();
      await browser?.exited;
      await dev.stop(true);
      await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  },
  30_000,
);
