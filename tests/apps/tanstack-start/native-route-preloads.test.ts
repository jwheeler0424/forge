import { expect, test } from "bun:test";
import { cp, mkdtemp, readdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build.ts";
import { startRouteCssClient } from "../../../src/plugins/tanstack-start-route-css-client.ts";

test("Chrome preserves shared-before-exclusive cascade after a stylesheet retry", async () => {
  const generated = startRouteCssClient(new Map([["/route", ["/shared.css", "/exclusive.css"]]]));
  const loader = generated.slice(
    generated.indexOf("    const routes ="),
    generated.indexOf("    function MatchedStyles"),
  );
  let sharedRequests = 0;
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      switch (new URL(request.url).pathname) {
        case "/loader.js":
          return new Response(`${loader}\nglobalThis.loadRouteCss = load;`, {
            headers: { "content-type": "text/javascript" },
          });
        case "/shared.css":
          return ++sharedRequests === 1
            ? new Response("missing", {
                status: 404,
                headers: {
                  "content-type": "text/plain",
                  "x-content-type-options": "nosniff",
                  "cache-control": "no-store",
                },
              })
            : new Response(".proof { color: red }", {
                headers: { "content-type": "text/css", "cache-control": "no-store" },
              });
        case "/exclusive.css":
          return new Response(".proof { color: blue }", {
            headers: { "content-type": "text/css" },
          });
        default:
          return new Response('<p class="proof">Route</p>', {
            headers: { "content-type": "text/html" },
          });
      }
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
    await view.navigate(`http://localhost:${server.port}`);
    const result = await view.evaluate(`(async () => {
      await import('/loader.js');
      const first = await Promise.allSettled([loadRouteCss('/shared.css'), loadRouteCss('/exclusive.css')]);
      await loadRouteCss('/shared.css');
      for (const link of document.querySelectorAll('link')) link.media = '';
      return { statuses: first.map(result => result.status), order: [...document.querySelectorAll('link')].map(link => new URL(link.href).pathname), color: getComputedStyle(document.querySelector('.proof')).color };
    })()`);
    expect(result).toEqual({
      statuses: ["rejected", "fulfilled"],
      order: ["/shared.css", "/exclusive.css"],
      color: "rgb(0, 0, 255)",
    });
    expect(sharedRequests).toBe(2);
  } finally {
    server.stop(true);
  }
}, 10000);

test("retries a previously failed SSR route stylesheet without hanging", async () => {
  const generated = startRouteCssClient(new Map([["/route", ["/route.css"]]]));
  const loader = generated.slice(
    generated.indexOf("    const routes ="),
    generated.indexOf("    function MatchedStyles"),
  );
  let requests = 0;
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      switch (new URL(request.url).pathname) {
        case "/loader.js":
          return new Response(`${loader}\nglobalThis.loadRouteCss = load;`, {
            headers: { "content-type": "text/javascript" },
          });
        case "/route.css":
          return ++requests === 1
            ? new Response("missing", {
                status: 404,
                headers: {
                  "content-type": "text/plain",
                  "x-content-type-options": "nosniff",
                  "cache-control": "no-store",
                },
              })
            : new Response(".proof { color: red }", {
                headers: { "content-type": "text/css", "cache-control": "no-store" },
              });
        default:
          return new Response(
            '<link rel="stylesheet" href="/route.css"><p class="proof">Route</p>',
            { headers: { "content-type": "text/html" } },
          );
      }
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
    await view.navigate(`http://localhost:${server.port}`);
    await view.evaluate(
      `new Promise(resolve => document.readyState === 'complete' ? resolve() : addEventListener('load', resolve, { once: true }))`,
    );
    const result = await view.evaluate(`(async () => {
      await import('/loader.js');
      return Promise.race([Promise.resolve(globalThis.loadRouteCss('/route.css')).then(() => 'loaded', error => error.message), new Promise(resolve => setTimeout(() => resolve('timed out'), 1500))]);
    })()`);
    expect(result).toBe("loaded");
    expect(requests).toBeGreaterThanOrEqual(2);
    expect(
      await view.evaluate(
        "[...document.querySelectorAll('link')].some(link => link.sheet && link.media === 'not all')",
      ),
    ).toBe(true);
  } finally {
    server.stop(true);
  }
}, 10000);

test("settles when a legacy SSR stylesheet was already blocked by CSP", async () => {
  const generated = startRouteCssClient(new Map([["/route", ["/route.css"]]]));
  const loader = generated.slice(
    generated.indexOf("    const routes ="),
    generated.indexOf("    function MatchedStyles"),
  );
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      switch (new URL(request.url).pathname) {
        case "/loader.js":
          return new Response(`${loader}\nglobalThis.loadRouteCss = load;`, {
            headers: { "content-type": "text/javascript" },
          });
        case "/route.css":
          return new Response(".proof { color: red }", { headers: { "content-type": "text/css" } });
        default:
          return new Response(
            '<link rel="stylesheet" href="/route.css" nonce="wrong-nonce"><p class="proof">Route</p>',
            {
              headers: {
                "content-type": "text/html",
                "content-security-policy": "default-src 'self'; style-src 'nonce-route-nonce'",
              },
            },
          );
      }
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
    await view.navigate(`http://localhost:${server.port}`);
    await view.evaluate("globalThis.originalStylesheet = document.querySelector('link')");
    const result = await view.evaluate(`(async () => {
      await import('/loader.js');
      return Promise.race([Promise.resolve(globalThis.loadRouteCss('/route.css')).then(() => 'unexpected success', error => error.message), new Promise(resolve => setTimeout(() => resolve('timed out'), 1500))]);
    })()`);
    expect(result).toContain("Start stylesheet failed: /route.css");
    expect(await view.evaluate("document.querySelectorAll('link').length")).toBe(1);
    expect(
      await view.evaluate("document.querySelector('link') === globalThis.originalStylesheet"),
    ).toBe(true);
  } finally {
    server.stop(true);
  }
}, 10000);

test("keeps the original legacy SSR stylesheet when its replacement fails", async () => {
  const generated = startRouteCssClient(new Map([["/route", ["/route.css"]]]));
  const loader = generated.slice(
    generated.indexOf("    const routes ="),
    generated.indexOf("    function MatchedStyles"),
  );
  let requests = 0;
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      switch (new URL(request.url).pathname) {
        case "/loader.js":
          return new Response(`${loader}\nglobalThis.loadRouteCss = load;`, {
            headers: { "content-type": "text/javascript" },
          });
        case "/route.css":
          return ++requests === 1
            ? new Response(".proof { color: red }", {
                headers: { "content-type": "text/css", "cache-control": "no-store" },
              })
            : new Response("missing", {
                status: 404,
                headers: {
                  "content-type": "text/plain",
                  "x-content-type-options": "nosniff",
                  "cache-control": "no-store",
                },
              });
        default:
          return new Response(
            '<link rel="stylesheet" href="/route.css" nonce="route-nonce" crossorigin="anonymous" referrerpolicy="no-referrer"><p class="proof">Route</p>',
            {
              headers: {
                "content-type": "text/html",
                "content-security-policy": "default-src 'self'; style-src 'nonce-route-nonce'",
              },
            },
          );
      }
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
    await view.navigate(`http://localhost:${server.port}`);
    await view.evaluate("globalThis.originalStylesheet = document.querySelector('link')");
    const result = await view.evaluate(`(async () => {
      await import('/loader.js');
      try { await globalThis.loadRouteCss('/route.css'); return 'unexpected success'; } catch (error) { return error.message; }
    })()`);
    expect(result).toContain("Start stylesheet failed: /route.css");
    expect(requests).toBe(2);
    expect(
      await view.evaluate("document.querySelector('link') === globalThis.originalStylesheet"),
    ).toBe(true);
    expect(
      await view.evaluate(
        "[document.querySelector('link').nonce, document.querySelector('link').crossOrigin, document.querySelector('link').referrerPolicy, getComputedStyle(document.querySelector('.proof')).color]",
      ),
    ).toEqual(["route-nonce", "anonymous", "no-referrer", "rgb(255, 0, 0)"]);
  } finally {
    server.stop(true);
  }
}, 10000);

test("deploys verified direct-import route CSS through Start", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-lazy-css-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
    await rm(join(root, "src/server.ts"));
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    const rootRoute = join(root, "src/routes/__root.tsx");
    await Bun.write(
      rootRoute,
      `import "./shell.css";\n${(await Bun.file(rootRoute).text())
        .replace("createRootRoute,", "createRootRoute, Link,")
        .replace("<body>", '<body><Link to="/alpha">Alpha</Link><Link to="/beta">Beta</Link>')}`,
    );
    const home = join(root, "src/routes/index.tsx");
    await Bun.write(home, (await Bun.file(home).text()).replace(/^import .*home\.css.*$/m, ""));
    await Bun.write(
      join(root, "src/routes/shell.css"),
      ".forge-proof{--shell-proof:yes;color:green}",
    );
    await Bun.write(
      join(root, "src/routes/shared.css"),
      ".forge-proof{--shared-proof:yes;color:purple}",
    );
    for (const [id, color] of [
      ["alpha", "red"],
      ["beta", "blue"],
    ]) {
      await Bun.write(
        join(root, `src/routes/${id}.css`),
        `.forge-proof{--${id}-proof:yes;color:${color}}`,
      );
      await Bun.write(
        join(root, `src/routes/${id}.tsx`),
        `import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/${id}")({});`,
      );
      await Bun.write(
        join(root, `src/routes/${id}.lazy.tsx`),
        `import { createLazyFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import "./shared.css";
import "./${id}.css";
function Page() {
  useEffect(() => { document.body.dataset.hydrated = 'true'; }, []);
  return <h1 className="forge-proof">${id}</h1>;
}
export const Route = createLazyFileRoute("/${id}")({ component: Page });`,
      );
    }
    const forge = resolve(import.meta.dir, "../../../bin/forge.ts");
    const plugin = pathToFileURL(
      resolve(import.meta.dir, "../../../src/plugins/tanstack-start.ts"),
    ).href;
    await Bun.write(
      join(root, "forge.config.ts"),
      `import { tanstackStartPlugin } from ${JSON.stringify(plugin)};
export default { plugins: [tanstackStartPlugin], tanstackStart: { lazyRouteCss: true } };`,
    );
    const build = Bun.spawnSync([process.execPath, forge, "build"], { cwd: root });
    if (build.exitCode !== 0) throw new Error(build.stderr.toString());
    const serverEntry = join(root, "dist/server.mjs");
    const files = async (outdir: string) => {
      const directory = join(root, outdir, "public/_forge/start");
      return Promise.all(
        (await readdir(directory))
          .filter((file) => file.endsWith(".css"))
          .sort()
          .map(async (file) => [file, await Bun.file(join(directory, file)).text()] as const),
      );
    };
    const published = await files("dist");
    const css = published.map(([, text]) => text);
    expect(css).toHaveLength(4);
    for (const marker of ["shell", "shared", "alpha", "beta"]) {
      expect(css.join("\n").split(`--${marker}-proof`).length - 1).toBe(1);
    }
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const requests: string[] = [];
    let noncePolicy = false;
    const server = Bun.serve({
      port: 0,
      async fetch(request) {
        requests.push(new URL(request.url).pathname);
        const response = await handler.fetch(request);
        if (!noncePolicy || !response.headers.get("content-type")?.includes("text/html"))
          return response;
        const headers = new Headers(response.headers);
        headers.set(
          "content-security-policy",
          "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'nonce-route-nonce'",
        );
        headers.delete("content-length");
        return new Response(
          (await response.text()).replaceAll(
            '<link rel="stylesheet"',
            '<link nonce="route-nonce" rel="stylesheet"',
          ),
          { status: response.status, headers },
        );
      },
    });
    try {
      const origin = `http://localhost:${server.port}`;
      const html = await (await fetch(`${origin}/alpha`)).text();
      const urls = (markup: string) =>
        [...markup.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map(
          (match) => match[1],
        );
      const sheet = (marker: string) =>
        `/_forge/start/${published.find(([, text]) => text.includes(`--${marker}-proof`))?.[0]}`;
      expect(html).toContain('class="forge-proof">alpha</h1>');
      expect(urls(html)).toEqual([sheet("shell"), sheet("shared"), sheet("alpha")]);
      expect(urls(await (await fetch(origin)).text())).toEqual([sheet("shell")]);
      expect(urls(await (await fetch(`${origin}/beta`)).text())).toEqual([
        sheet("shell"),
        sheet("shared"),
        sheet("beta"),
      ]);
      for (const [file] of published) {
        const asset = await fetch(`${origin}/_forge/start/${file}`, { redirect: "error" });
        expect(asset.status).toBe(200);
        expect(asset.headers.get("content-type")).toBe("text/css; charset=utf-8");
        expect(new Uint8Array(await asset.arrayBuffer())).toEqual(
          await Bun.file(join(root, "dist/public/_forge/start", file)).bytes(),
        );
      }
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
      const styled = (id: string, color: string) =>
        view.evaluate(`new Promise((resolve, reject) => {
        const start = performance.now();
        function check() {
          const heading = document.querySelector('h1.forge-proof');
          const style = heading && getComputedStyle(heading);
          if (heading?.textContent === ${JSON.stringify(id)} && style.color === ${JSON.stringify(color)} &&
              !style.getPropertyValue(${JSON.stringify(id === "alpha" ? "--beta-proof" : "--alpha-proof")})) return resolve(true);
          if (performance.now() - start > 4000) return reject(new Error('Route stylesheet did not settle'));
          requestAnimationFrame(check);
        }
        check();
      })`);
      const hydrated = () =>
        view.evaluate(`new Promise((resolve, reject) => {
        const timeout = setTimeout(() => { clearInterval(timer); reject(new Error('Start did not hydrate')); }, 4000);
        const timer = setInterval(() => {
          if (document.querySelector('[data-hydrated="true"]')) { clearTimeout(timeout); clearInterval(timer); resolve(true); }
        }, 20);
      })`);
      await view.navigate(`${origin}/alpha`);
      expect(await styled("alpha", "rgb(255, 0, 0)")).toBe(true);
      await hydrated();
      await view.click('a[href="/beta"]');
      expect(await styled("beta", "rgb(0, 0, 255)")).toBe(true);
      requests.length = 0;
      await view.navigate(origin);
      await hydrated();
      expect(await view.evaluate("document.querySelectorAll('link[rel=stylesheet]').length")).toBe(
        1,
      );
      const timeOrigin = await view.evaluate("performance.timeOrigin");
      await view.click('a[href="/alpha"]');
      expect(await styled("alpha", "rgb(255, 0, 0)")).toBe(true);
      await view.click('a[href="/beta"]');
      expect(await styled("beta", "rgb(0, 0, 255)")).toBe(true);
      await view.evaluate("history.back()");
      expect(await styled("alpha", "rgb(255, 0, 0)")).toBe(true);
      expect(await view.evaluate("performance.timeOrigin")).toBe(timeOrigin);
      expect(
        await view.evaluate(`[...document.querySelectorAll('link[rel="stylesheet"]')]
        .filter(link => link.media !== 'not all').map(link => link.getAttribute('href'))`),
      ).toEqual([sheet("shell"), sheet("shared"), sheet("alpha")]);
      expect(
        requests.filter((path) => path === "/" || path === "/alpha" || path === "/beta"),
      ).toEqual(["/"]);
      noncePolicy = true;
      await using nonceView = new Bun.WebView({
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
      await nonceView.navigate(origin);
      await nonceView.evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 5000;
        function check() { if (document.querySelector('[data-hydrated="true"]')) return resolve(true); if (performance.now() > deadline) return reject(new Error('Start did not hydrate under CSP')); requestAnimationFrame(check); }
        check();
      })`);
      await nonceView.click('a[href="/alpha"]');
      expect(
        await nonceView.evaluate(`new Promise((resolve, reject) => {
        const deadline = performance.now() + 5000;
        function check() { const heading = document.querySelector('h1.forge-proof'); if (heading?.textContent === 'alpha' && getComputedStyle(heading).color === 'rgb(255, 0, 0)') return resolve(true); if (performance.now() > deadline) return reject(new Error('Route stylesheet did not load under CSP')); requestAnimationFrame(check); }
        check();
      })`),
      ).toBe(true);
      expect(
        await nonceView.evaluate(`document.querySelector('link[href="${sheet("alpha")}"]').nonce`),
      ).toBe("route-nonce");
    } finally {
      server.stop(true);
    }
    const beta = join(root, "src/routes/beta.lazy.tsx");
    await Bun.write(
      beta,
      (await Bun.file(beta).text()).replace(
        'import "./shared.css";\nimport "./beta.css";',
        'import "./beta.css";\nimport "./shared.css";',
      ),
    );
    const ordinary = await buildTanStackStart({ root, outdir: "ordinary" });
    const fallback = await buildTanStackStart({ root, outdir: "fallback", lazyRouteCss: true });
    expect(await files("fallback")).toEqual(await files("ordinary"));
    expect(await Bun.file(fallback.clientEntry).text()).toBe(
      await Bun.file(ordinary.clientEntry).text(),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 20000);

test.each([false, true])(
  "preloads matched lazy route assets only (owned CSS: %s)",
  async (owned) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-route-preloads-test-"));
    try {
      await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
      await rm(join(root, "src/server.ts"));
      await Bun.write(join(root, "package.json"), '{"type":"module"}');
      const rootRoute = join(root, "src/routes/__root.tsx");
      await Bun.write(
        rootRoute,
        `import "../global.css";\n${(await Bun.file(rootRoute).text())
          .replace("createRootRoute,", "createRootRoute, Link,")
          .replace("<body>", '<body><Link to="/reports">Reports</Link>')}`,
      );
      await Bun.write(join(root, "src/global.css"), ".forge-global { color: green; }");
      await Bun.write(join(root, "src/routes/reports.css"), ".forge-reports { color: red; }");
      await Bun.write(
        join(root, "src/routes/reports.tsx"),
        `import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/reports")({});`,
      );
      await Bun.write(
        join(root, "src/routes/reports.lazy.tsx"),
        `import { createLazyFileRoute } from "@tanstack/react-router";
    ${owned ? "" : 'import "../global.css"; import "./reports.css";'}
    export const Route = createLazyFileRoute("/reports")({ component: () => <h1 className="forge-reports">Forge lazy reports</h1> });`,
      );

      const buildOptions = {
        root,
        outdir: "dist",
        ...(owned && { routeStylesheets: { "/reports": "src/routes/reports.css" } }),
      };
      const output = owned
        ? await (async () => {
            const forge = resolve(import.meta.dir, "../../../bin/forge.ts");
            const plugin = pathToFileURL(
              resolve(import.meta.dir, "../../../src/plugins/tanstack-start.ts"),
            ).href;
            await Bun.write(
              join(root, "forge.config.ts"),
              `import { tanstackStartPlugin } from ${JSON.stringify(plugin)};
export default { plugins: [tanstackStartPlugin], tanstackStart: { routeStylesheets: ${JSON.stringify(buildOptions.routeStylesheets)} } };`,
            );
            const result = Bun.spawnSync([process.execPath, forge, "build"], { cwd: root });
            if (result.exitCode !== 0) throw new Error(result.stderr.toString());
            const client = (await readdir(join(root, "dist/public/_forge/start"))).find((file) =>
              /^client-.*\.js$/.test(file),
            );
            expect(client).toBeDefined();
            return {
              serverEntry: join(root, "dist/server.mjs"),
              clientUrl: `/_forge/start/${client}`,
            };
          })()
        : await buildTanStackStart(buildOptions);
      const { serverEntry, clientUrl } = output;
      const { default: handler } = await import(pathToFileURL(serverEntry).href);
      const reportsUrl = new URL("http://localhost/reports");
      const options = { responseLinkHeader: true };
      const reports = await handler.fetch(new Request(reportsUrl), options);
      expect(reports.status).toBe(200);
      const reportsHtml = await reports.text();
      expect(reportsHtml).toContain("Forge lazy reports");
      const home = await handler.fetch(new Request(new URL("/", reportsUrl)), options);
      expect(home.status).toBe(200);
      const homeHtml = await home.text();
      expect(homeHtml).toContain("TanStack Start + Forge");
      const homeLinks = home.headers.get("link") ?? "";
      expect(homeLinks).toContain(`<${clientUrl}>; rel=modulepreload`);

      const routeChunks = [
        ...(reports.headers.get("link") ?? "").matchAll(
          /<(\/_forge\/start\/chunk-[\w-]+\.js)>; rel=modulepreload/g,
        ),
      ]
        .map((match) => match[1]!)
        .filter((url) => !homeLinks.includes(`<${url}>`));
      const scripts = await Promise.all(
        routeChunks.map(async (url) => {
          const chunk = await handler.fetch(new Request(new URL(url, reportsUrl)));
          expect(chunk.status).toBe(200);
          return chunk.text();
        }),
      );
      expect(scripts.some((source) => source.includes("Forge lazy reports"))).toBe(true);

      const stylesheetUrls = (html: string) =>
        [...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map(
          (match) => match[1]!,
        );
      const reportsStyles = stylesheetUrls(reportsHtml);
      const homeStyles = stylesheetUrls(homeHtml);
      const styles = await Promise.all(
        reportsStyles.map(async (url) => {
          const response = await handler.fetch(new Request(new URL(url, reportsUrl)));
          expect(response.status).toBe(200);
          return { url, text: await response.text() };
        }),
      );
      const globalStyle = styles.find(({ text }) => text.includes(".forge-global"));
      const routeStyle = styles.find(
        ({ url, text }) => !homeStyles.includes(url) && text.includes(".forge-reports"),
      );
      expect(globalStyle).toBeDefined();
      expect(routeStyle).toBeDefined();
      expect(homeStyles).toContain(globalStyle!.url);
      expect(homeStyles).not.toContain(routeStyle!.url);
      expect(reports.headers.get("link")).toContain(`<${routeStyle!.url}>; rel=preload; as=style`);
      expect(homeLinks).not.toContain(`<${routeStyle!.url}>`);
      expect(new Set(reportsStyles).size).toBe(reportsStyles.length);
      expect(reportsStyles.filter((url) => url === globalStyle!.url)).toHaveLength(1);
      expect((reports.headers.get("link") ?? "").split(`<${globalStyle!.url}>`).length - 1).toBe(1);
      if (owned) {
        const publicRoot = join(root, "dist/public");
        const cssDir = join(publicRoot, "_forge/start");
        const published = await Promise.all(
          (await readdir(cssDir))
            .filter((file) => file.endsWith(".css"))
            .map(async (file) => ({ file, text: await Bun.file(join(cssDir, file)).text() })),
        );
        expect(
          published.filter(({ text }) => text.includes(".forge-reports")).map(({ file }) => file),
        ).toEqual([routeStyle!.url.split("/").at(-1)!]);
        expect(published.filter(({ text }) => text.includes(".forge-global"))).toHaveLength(1);
        const response = await handler.fetch(new Request(new URL(routeStyle!.url, reportsUrl)));
        expect(new Uint8Array(await response.arrayBuffer())).toEqual(
          await Bun.file(join(publicRoot, routeStyle!.url.slice(1))).bytes(),
        );
      }

      const server = Bun.serve({ port: 0, fetch: (request) => handler.fetch(request) });
      let view: Bun.WebView | undefined;
      try {
        view = new Bun.WebView({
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
        const origin = `http://localhost:${server.port}`;
        const loaded = (url: string) => `new Promise((resolve, reject) => {
        const timeout = setTimeout(() => { clearInterval(interval); reject(new Error("stylesheet did not load")); }, 5000);
        const interval = setInterval(() => {
          const heading = document.querySelector(".forge-reports");
          const sheet = [...document.styleSheets].find((item) => item.href?.endsWith(${JSON.stringify(url)}));
          if (heading && sheet && [...sheet.cssRules].some((rule) => rule.selectorText === ".forge-reports") && getComputedStyle(heading).color === "rgb(255, 0, 0)") {
            clearTimeout(timeout); clearInterval(interval); resolve(sheet.cssRules.length);
          }
        }, 20);
      })`;
        await view.navigate(`${origin}/reports`);
        expect(await view.evaluate(loaded(routeStyle!.url))).toBeGreaterThan(0);
        await view.navigate(origin);
        await view.evaluate(`new Promise((resolve, reject) => {
        const timeout = setTimeout(() => { clearInterval(interval); reject(new Error("hydration timed out")); }, 5000);
        const interval = setInterval(() => {
          if (document.querySelector('[data-hydrated="true"]')) {
            clearTimeout(timeout); clearInterval(interval); resolve(true);
          }
        }, 20);
      })`);
        const timeOrigin = await view.evaluate("performance.timeOrigin");
        if (owned) {
          expect(
            await view.evaluate(
              `performance.getEntriesByName(location.origin + ${JSON.stringify(routeStyle!.url)}).length`,
            ),
          ).toBe(0);
        }
        await view.click('a[href="/reports"]');
        expect(
          await view.evaluate(loaded(owned ? routeStyle!.url : globalStyle!.url)),
        ).toBeGreaterThan(0);
        expect(await view.evaluate("performance.timeOrigin")).toBe(timeOrigin);
        if (owned) {
          expect(
            await view.evaluate(
              `performance.getEntriesByName(location.origin + ${JSON.stringify(routeStyle!.url)}).length`,
            ),
          ).toBe(1);
        }
      } finally {
        view?.close();
        server.stop(true);
      }
      if (owned) {
        const lazy = join(root, "src/routes/reports.lazy.tsx");
        const source = await Bun.file(lazy).text();
        await Bun.write(lazy, `import "./reports.css";\n${source}`);
        await expect(buildTanStackStart(buildOptions)).rejects.toThrow(
          "also imported by the browser graph",
        );
        await Bun.write(lazy, source);
        await Bun.write(join(root, "src/routes/reports.css"), '@import "../global.css";');
        await expect(buildTanStackStart(buildOptions)).rejects.toThrow("must be standalone");
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  15000,
);
