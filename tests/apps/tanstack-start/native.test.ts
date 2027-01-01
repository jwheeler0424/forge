import { expect, test } from "bun:test";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../../src/plugins/tanstack-start.ts";
import { validateForgeConfig } from "../../../src/config/schema.ts";

test("validates Start prerender crawler options", () => {
  expect(
    validateForgeConfig({
      tanstackStart: { prerenderCrawlLinks: false, prerenderMaxPages: 1, prerenderMaxRedirects: 0 },
    }),
  ).toBeDefined();
  for (const [key, value] of [
    ["prerenderCrawlLinks", "true"],
    ["prerenderMaxPages", 0],
    ["prerenderMaxPages", 1.5],
    ["prerenderMaxRedirects", -1],
    ["prerenderMaxRedirects", Number.MAX_SAFE_INTEGER + 1],
  ] as const) {
    expect(() => validateForgeConfig({ tanstackStart: { [key]: value } })).toThrow(
      `tanstackStart.${key}`,
    );
  }
});

test("Forge CLI crawls configured Start paths with bounded redirects and an opt-out", async () => {
  const example = import.meta.dir;
  const root = await mkdtemp(join(example, ".native-test-"));
  try {
    await cp(join(example, "src"), join(root, "src"), { recursive: true });
    await cp(join(example, "package.json"), join(root, "package.json"));
    const homeRoute = join(root, "src/routes/index.tsx");
    const homeSource = await Bun.file(homeRoute).text();
    await Bun.write(
      homeRoute,
      homeSource.replace(
        "return <h1 data-hydrated={hydrated}>TanStack Start + Forge</h1>;",
        'return <><h1 data-hydrated={hydrated}>TanStack Start + Forge</h1><a href="/posts/first">First</a><a href="/posts/redirect">Redirect</a><a href="/missing.css">Stylesheet</a></>;',
      ),
    );
    const postRoute = join(root, "src/routes/posts.$postId.tsx");
    const postSource = await Bun.file(postRoute).text();
    await Bun.write(
      postRoute,
      postSource.replace(
        "return <h1>{title}</h1>;",
        'return <><h1>{title}</h1><a href="second">Second</a></>;',
      ),
    );
    const serverEntry = join(root, "src/server.ts");
    const serverSource = await Bun.file(serverEntry).text();
    await Bun.write(
      serverEntry,
      serverSource.replace(
        '    if (new URL(request.url).pathname === "/api/runtime") {',
        '    if (new URL(request.url).pathname === "/posts/redirect") return new Response(null, { status: 302, headers: { location: "/posts/third" } });\n    if (new URL(request.url).pathname === "/api/runtime") {',
      ),
    );
    const config = join(root, "forge.config.ts");
    const configure = (options: string) =>
      Bun.write(
        config,
        `
      import { tanstackStartPlugin } from "../../../../src/plugins/tanstack-start.ts";
      export default { plugins: [tanstackStartPlugin], tanstackStart: { prerenderPaths: ["/"], ${options} } };
    `,
      );
    const build = async () => {
      const child = Bun.spawn(
        [
          process.execPath,
          "--no-env-file",
          "--no-install",
          join(example, "../../../bin/forge.ts"),
          "build",
          "--config",
          config,
        ],
        {
          cwd: example,
          stdout: "ignore",
          stderr: "pipe",
          signal: AbortSignal.timeout(10000),
          killSignal: "SIGKILL",
        },
      );
      const [exitCode, stderr] = await Promise.all([
        child.exited,
        new Response(child.stderr).text(),
      ]);
      return { exitCode, stderr };
    };
    const publicDir = join(root, "dist/public");
    await configure("prerenderCrawlLinks: true, prerenderMaxPages: 10, prerenderMaxRedirects: 2");
    const crawled = await build();
    expect(crawled.exitCode, crawled.stderr).toBe(0);
    for (const [path, title] of [
      ["posts/first", "first"],
      ["posts/second", "second"],
      ["posts/redirect", "third"],
    ]) {
      expect(await Bun.file(join(publicDir, path!, "index.html")).text()).toContain(
        `<h1>Post: ${title}</h1>`,
      );
    }
    expect(await Bun.file(join(publicDir, "missing.css/index.html")).exists()).toBe(false);
    const home = await Bun.file(join(publicDir, "index.html")).text();
    expect(home).toContain('data-hydrated="false"');
    const stylesheet = home.match(/href="\/(_forge\/start\/[^"/]+\.css)"/)?.[1];
    expect(stylesheet).toBeDefined();
    expect(await Bun.file(join(publicDir, stylesheet!)).exists()).toBe(true);

    await rm(join(root, "dist"), { recursive: true, force: true });
    await configure("prerenderCrawlLinks: true, prerenderMaxPages: 1");
    const pageLimit = await build();
    expect(pageLimit.exitCode).toBe(1);
    expect(pageLimit.stderr).toContain("Start prerender maxPages exceeded: 1");

    await rm(join(root, "dist"), { recursive: true, force: true });
    await configure("prerenderCrawlLinks: true, prerenderMaxRedirects: 0");
    const redirectLimit = await build();
    expect(redirectLimit.exitCode).toBe(1);
    expect(redirectLimit.stderr).toContain("invalid or excessive redirect");

    await rm(join(root, "dist"), { recursive: true, force: true });
    await configure("prerenderCrawlLinks: false");
    const disabled = await build();
    expect(disabled.exitCode, disabled.stderr).toBe(0);
    expect(await Bun.file(join(publicDir, "index.html")).exists()).toBe(true);
    expect(await Bun.file(join(publicDir, "posts/first/index.html")).exists()).toBe(false);

    await rm(join(root, "dist"), { recursive: true, force: true });
    await configure("");
    const defaultBuild = await build();
    expect(defaultBuild.exitCode, defaultBuild.stderr).toBe(0);
    expect(await Bun.file(join(publicDir, "index.html")).exists()).toBe(true);
    expect(await Bun.file(join(publicDir, "posts/first/index.html")).exists()).toBe(false);
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
  }
}, 50000);

test("Forge CLI prerenders configured Start documents into static HTML", async () => {
  const example = import.meta.dir;
  const root = await mkdtemp(join(example, ".native-test-"));
  try {
    await cp(join(example, "src"), join(root, "src"), { recursive: true });
    await cp(join(example, "package.json"), join(root, "package.json"));
    const config = join(root, "forge.config.ts");
    await Bun.write(
      config,
      `import { tanstackStartPlugin } from "../../../../src/plugins/tanstack-start.ts";
      export default {
        plugins: [tanstackStartPlugin],
        server: { port: 0 },
        tanstackStart: { prerenderPaths: ["/", "/posts/first"] },
      };`,
    );
    const run = (command: "build" | "dev" | "start", signal: AbortSignal) =>
      Bun.spawn(
        [
          process.execPath,
          "--no-env-file",
          "--no-install",
          join(example, "../../../bin/forge.ts"),
          command,
          "--config",
          config,
        ],
        {
          cwd: example,
          stdout: command === "build" ? "ignore" : "pipe",
          stderr: "pipe",
          signal,
          killSignal: "SIGKILL",
        },
      );
    const child = run("build", AbortSignal.timeout(6000));
    const [exitCode, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
    expect(exitCode, stderr).toBe(0);

    const publicDir = join(root, "dist/public");
    const home = Bun.file(join(publicDir, "index.html"));
    expect(await home.exists()).toBe(true);
    const html = await home.text();
    expect(html).toContain('<h1 data-hydrated="false">TanStack Start + Forge</h1>');
    const post = await Bun.file(join(publicDir, "posts/first/index.html")).text();
    expect(post).toContain("<h1>Post: first</h1>");
    expect(await Bun.file(join(publicDir, "posts/second/index.html")).exists()).toBe(false);
    const clientAsset = post.match(/src="\/(_forge\/start\/[^"/]+\.js)"/)?.[1];
    expect(clientAsset).toBeDefined();
    expect(await Bun.file(join(publicDir, clientAsset!)).exists()).toBe(true);

    const repeated = run("build", AbortSignal.timeout(6000));
    const [repeatedExit, repeatedError] = await Promise.all([
      repeated.exited,
      new Response(repeated.stderr).text(),
    ]);
    expect(repeatedExit).toBe(1);
    expect(repeatedError).toContain("Start prerender output already exists");
    expect(await home.text()).toBe(html);

    const source = await Bun.file(config).text();
    await Bun.write(config, source.replace('["/", "/posts/first"]', '["/api/runtime"]'));
    for (const command of ["dev", "start"] as const) {
      const deadline = AbortSignal.timeout(5000);
      const server = run(command, deadline);
      if (typeof server.stdout === "number" || !server.stdout)
        throw new Error("Expected Start stdout");
      const reader = server.stdout.getReader();
      const stderr = new Response(server.stderr).text();
      try {
        let output = "";
        let url: string | undefined;
        while (!url) {
          const { value, done } = await reader.read();
          if (done) throw new Error(`forge ${command} did not start: ${output}\n${await stderr}`);
          output += new TextDecoder().decode(value);
          url = /Forge (?:dev|start) server listening at (http:\/\/\S+)\s/.exec(output)?.[1];
        }
        const page = await fetch(new URL("/posts/second", url), { signal: deadline });
        expect(page.status).toBe(200);
        expect(await page.text()).toContain("<h1>Post: second</h1>");
      } finally {
        server.kill("SIGKILL");
        await reader.cancel();
        await server.exited;
      }
    }
    expect(await Bun.file(join(publicDir, "api/runtime/index.html")).exists()).toBe(false);
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
  }
}, 25000);

test("Forge CLI builds and serves the Start app in dev and production", async () => {
  const root = import.meta.dir;
  const cli = join(root, "../../../bin/forge.ts");
  const build = Bun.spawn([process.execPath, "--no-install", cli, "build"], {
    cwd: root,
    stdout: "inherit",
    stderr: "inherit",
  });
  expect(await build.exited).toBe(0);
  for (const command of ["dev", "start"]) {
    const child = Bun.spawn([process.execPath, "--no-install", cli, command], {
      cwd: root,
      stdout: "pipe",
      stderr: "inherit",
    });
    const reader = child.stdout.getReader();
    const deadline = AbortSignal.timeout(2500);
    const cancel = () => child.kill();
    deadline.addEventListener("abort", cancel, { once: true });
    try {
      const { value } = await reader.read();
      const url = new TextDecoder().decode(value).match(/http:\/\/\S+/)?.[0];
      expect(url).toBeDefined();
      const page = await fetch(new URL("/posts/first", url), { signal: deadline });
      expect(page.status).toBe(200);
      expect(await page.text()).toContain("Post: first");
    } finally {
      deadline.removeEventListener("abort", cancel);
      child.kill();
      await reader.cancel();
      await child.exited;
    }
  }
}, 10000);

test("Forge Start dev swaps successful rebuilds and retains the last working page on errors", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-test-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(
      join(root, "forge.config.ts"),
      `
      import { tanstackStartPlugin } from "../../../../src/plugins/tanstack-start.ts";
      export default { server: { port: 0 }, plugins: [tanstackStartPlugin] };
    `,
    );
    const child = Bun.spawn(
      [process.execPath, "--no-install", join(import.meta.dir, "../../../bin/forge.ts"), "dev"],
      {
        cwd: root,
        stdout: "pipe",
        stderr: "inherit",
      },
    );
    const reader = child.stdout.getReader();
    const deadline = AbortSignal.timeout(6000);
    const terminate = () => child.kill();
    deadline.addEventListener("abort", terminate, { once: true });
    let socket: WebSocket | undefined;
    try {
      const { value } = await reader.read();
      const url = new TextDecoder().decode(value).match(/http:\/\/\S+/)?.[0];
      expect(url).toBeDefined();
      const page = new URL("/posts/first", url);
      const visit = async () => (await fetch(page, { signal: deadline })).text();
      const initialHtml = await visit();
      expect(initialHtml).toContain("Post: first");
      const reloadScript = /src="(\/_forge\/browser-reload\.js\?v=[^"]+)"/;
      const initialScript = initialHtml.match(reloadScript)?.[1];
      expect(initialScript).toBeDefined();
      expect((await fetch(new URL(initialScript!, page), { signal: deadline })).status).toBe(200);
      const endpoint = new URL("/_hmr", page);
      endpoint.protocol = "ws:";
      const connection = new WebSocket(endpoint);
      socket = connection;
      const next = (type: "open" | "message") =>
        new Promise<Event>((resolve, reject) => {
          if (deadline.aborted) {
            reject(deadline.reason);
            return;
          }
          const abort = () => reject(deadline.reason);
          deadline.addEventListener("abort", abort, { once: true });
          connection.addEventListener(
            type,
            (event) => {
              deadline.removeEventListener("abort", abort);
              resolve(event);
            },
            { once: true },
          );
        });
      await next("open");
      const route = join(root, "src/routes/posts.$postId.tsx");
      const original = await Bun.file(route).text();
      const failed = next("message");
      await Bun.write(route, "export const = ;");
      expect(JSON.parse(((await failed) as MessageEvent).data).type).toBe("error");
      const retained = await visit();
      expect(retained).toContain("Post: first");
      expect(retained.match(reloadScript)?.[1]).toBe(initialScript);
      const rebuilt = next("message");
      await Bun.write(route, original.replace("Post:", "Updated post:"));
      expect(JSON.parse(((await rebuilt) as MessageEvent).data).type).toBe("update");
      const updated = await visit();
      expect(updated).toContain("Updated post: first");
      expect(updated.match(reloadScript)?.[1]).toBeDefined();
      expect(updated.match(reloadScript)?.[1]).not.toBe(initialScript);
    } finally {
      socket?.close();
      deadline.removeEventListener("abort", terminate);
      child.kill();
      await reader.cancel();
      await child.exited;
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 10000);

test("enables React Compiler memoization in both Start targets only when opted in", async () => {
  const root = import.meta.dir;
  const scratch = await mkdtemp(join(root, ".native-test-"));
  try {
    const disabled = await buildTanStackStart({
      root,
      outdir: join(scratch, "off"),
      reactCompiler: false,
    });
    const enabled = await buildTanStackStart({
      root,
      outdir: join(scratch, "on"),
      reactCompiler: true,
    });
    for (const key of ["clientEntry", "serverEntry"] as const) {
      expect(await Bun.file(disabled[key]).text()).not.toContain("react/compiler-runtime.js");
      expect(await Bun.file(enabled[key]).text()).toContain("react/compiler-runtime.js");
    }
    const { default: handler } = await import(pathToFileURL(enabled.serverEntry).href);
    const response = await handler.fetch(new Request("http://localhost/"));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("TanStack Start + Forge");
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});

test("builds and serves a real TanStack Start document and browser entry", async () => {
  const root = import.meta.dir;
  const outdir = await mkdtemp(join(root, ".native-test-"));
  try {
    const { serverEntry, clientEntry, clientUrl } = await buildTanStackStart({ root, outdir });
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const response = await handler.fetch(new Request("http://localhost/"));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    const html = await response.text();
    expect(html).toContain("TanStack Start + Forge");
    expect(html).toContain(clientUrl);
    expect(await Bun.file(clientEntry).text()).toContain("hydrateRoot");
    expect(html).toContain('data-hydrated="false"');
    const stylesheetUrl = html.match(/href="(\/_forge\/start\/[^"/]+\.css)"/)?.[1];
    expect(stylesheetUrl).toBeDefined();
    const stylesheet = await handler.fetch(new Request(`http://localhost${stylesheetUrl}`));
    expect(stylesheet.headers.get("content-type")).toContain("text/css");
    expect(await stylesheet.text()).toContain("--forge-start-color");
  } finally {
    await rm(outdir, { recursive: true, force: true });
  }
});

test("dispatches loader requests and a custom server entry without publishing its code", async () => {
  const root = import.meta.dir;
  const outdir = await mkdtemp(join(root, ".native-test-"));
  try {
    const { serverEntry, clientEntry, clientUrl } = await buildTanStackStart({ root, outdir });
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const visit = (path: string) => handler.fetch(new Request(`http://localhost${path}`));
    const [first, second, missing, info, asset, missingAsset] = await Promise.all([
      visit("/posts/first"),
      visit("/posts/second"),
      visit("/missing"),
      visit("/api/runtime"),
      visit(clientUrl),
      visit("/_forge/start/missing.js"),
    ]);
    expect(await first.text()).toContain("Post: first");
    expect(await second.text()).toContain("Post: second");
    expect(missing.status).toBe(404);
    expect(await info.json()).toEqual({ runtime: "forge-start-server-only" });
    expect(asset.status).toBe(200);
    const browser = await Bun.file(clientEntry).text();
    expect(await asset.text()).toBe(browser);
    expect(browser).not.toContain("forge-start-server-only");
    expect(browser).not.toContain("node:async_hooks");
    expect(missingAsset.status).toBe(404);
  } finally {
    await rm(outdir, { recursive: true, force: true });
  }
});

test("serves a custom Start hydrator without executing it on the server", async () => {
  const example = import.meta.dir;
  const root = await mkdtemp(join(example, ".native-test-"));
  try {
    await cp(join(example, "src"), join(root, "src"), { recursive: true });
    await cp(join(example, "package.json"), join(root, "package.json"));
    await Bun.write(
      join(root, "src/client-marker.ts"),
      'export const marker = "forge-custom-hydrator";',
    );
    await Bun.write(
      join(root, "src/client.tsx"),
      `import { StartClient } from "@tanstack/react-start/client";
import { hydrateRoot } from "react-dom/client";
import { marker } from "./client-marker";
window.performance.mark(marker);
hydrateRoot(document, <StartClient />);`,
    );

    const { serverEntry, clientEntry, clientUrl } = await buildTanStackStart({
      root,
      outdir: "dist",
    });
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const page = await handler.fetch(new Request("http://localhost/posts/first"));
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain("Post: first");
    expect(html).toContain(clientUrl);
    expect(html).not.toContain("forge-custom-hydrator");
    const asset = await handler.fetch(new Request(`http://localhost${clientUrl}`));
    expect(asset.status).toBe(200);
    const browser = await asset.text();
    expect(browser).toBe(await Bun.file(clientEntry).text());
    expect(browser).toContain("forge-custom-hydrator");
    expect(browser).toContain("hydrateRoot");
    expect(browser).not.toContain("forge-start-server-only");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects server functions and server-only modules before writing a browser bundle", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-test-"));
  try {
    const outdir = join(root, "dist");
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    const router = join(root, "src/router.tsx");
    await Bun.write(
      router,
      'import { createServerFn as serverFunction } from "@tanstack/react-start"; export const getRouter = serverFunction;',
    );
    await expect(buildTanStackStart({ root, outdir })).rejects.toThrow(
      "unsupported server or environment transform",
    );
    await Bun.write(router, 'export { getRouter } from "./data.server";');
    await Bun.write(
      join(root, "src/data.server.ts"),
      'export function getRouter() { return "not-public"; }',
    );
    await expect(buildTanStackStart({ root, outdir })).rejects.toThrow(
      "server-only file in the browser graph",
    );
    await Bun.write(
      router,
      'export const getRouter = () => ({ ["server"] /* route handlers */: {} });',
    );
    await expect(buildTanStackStart({ root, outdir })).rejects.toThrow(
      "unsupported server or environment transform",
    );
    await Bun.write(router, "export const getRouter = () => ({});");
    await Bun.write(
      join(root, "src/server.ts"),
      'import { createServerFn } from "@tanstack/react-start"; export default { fetch: createServerFn() };',
    );
    await expect(buildTanStackStart({ root, outdir })).rejects.toThrow(
      "unsupported server or environment transform",
    );
    await Bun.write(join(root, "src/client.tsx"), 'import "./data.server";');
    await expect(buildTanStackStart({ root, outdir })).rejects.toThrow(
      "server-only file in the browser graph",
    );
    expect(await Array.fromAsync(new Bun.Glob("**/*").scan({ cwd: root }))).not.toContain(
      "dist/server.mjs",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
