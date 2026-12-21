import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart, tanstackStartPlugin } from "../../src/plugins/tanstack-start.ts";

test("Forge detects, builds and renders the Vue Start fixture", async () => {
  const outdir = await mkdtemp(join(import.meta.dir, ".forge-test-"));
  try {
    expect(await tanstackStartPlugin.detect?.({ root: import.meta.dir })).toBe(true);
    const result = await buildTanStackStart({ root: import.meta.dir, outdir });
    const { default: server } = await import(pathToFileURL(result.serverEntry).href);
    const response = await server.fetch(new Request("http://localhost/"));
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("Vue Start production SSR");
    expect(html).toContain(result.clientUrl);
    expect(html).toContain(".css");
    const stylesheet = html.match(/href="(\/_forge\/start\/[^"]+\.css)"/)?.[1];
    expect(stylesheet).toBeDefined();
    expect(
      await (await server.fetch(new Request(`http://localhost${stylesheet}`))).text(),
    ).toContain("font-family");
    const listening = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: server.fetch });
    try {
      await using browser = new Bun.WebView({ backend: "chrome" });
      await browser.navigate(listening.url.href);
      expect(await browser.evaluate('document.querySelector("#counter") !== null')).toBe(true);
      const deadline = AbortSignal.timeout(5_000);
      let hydrated: unknown;
      do {
        hydrated = await browser.evaluate('document.querySelector("#counter")?.dataset.hydrated');
        if (hydrated === "true") break;
        await Bun.sleep(25);
      } while (!deadline.aborted);
      expect(hydrated).toBe("true");
      await browser.click("#counter");
      expect(await browser.evaluate('document.querySelector("#counter").textContent')).toBe(
        "Count: 1",
      );
    } finally {
      await listening.stop(true);
    }
  } finally {
    await rm(outdir, { recursive: true, force: true });
  }
}, 10_000);

test("Forge supplies the Vue Start default entries and rejects unsupported options", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".forge-defaults-"));
  try {
    await Bun.write(
      join(root, "src/router.ts"),
      await Bun.file(join(import.meta.dir, "src/router.ts")).text(),
    );
    await Bun.write(
      join(root, "package.json"),
      JSON.stringify({
        type: "module",
        dependencies: { "@tanstack/vue-start": "1.170.1" },
      }),
    );
    const options = { root, outdir: join(root, "dist") };
    for (const unsupported of [{ reactCompiler: true }, { rustCompiler: "missing" }]) {
      await expect(buildTanStackStart({ ...options, ...unsupported })).rejects.toThrow(
        /Vue.*(?:Rust|React)/i,
      );
    }
    const result = await buildTanStackStart(options);
    const { default: server } = await import(pathToFileURL(result.serverEntry).href);
    expect(await (await server.fetch(new Request("http://localhost/"))).text()).toContain(
      "Vue Start production SSR",
    );
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    const detected = await buildTanStackStart(options);
    const { default: detectedServer } = await import(
      pathToFileURL(detected.serverEntry).href + "?detected"
    );
    expect(await (await detectedServer.fetch(new Request("http://localhost/"))).text()).toContain(
      "Vue Start production SSR",
    );
    await Bun.write(
      join(root, "package.json"),
      JSON.stringify({
        dependencies: { "@tanstack/vue-start": "*", "@tanstack/react-start": "*" },
      }),
    );
    await expect(buildTanStackStart(options)).rejects.toThrow(/ambiguous/i);
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    for (const runtime of ["react", "vue"]) {
      await Bun.write(
        join(root, `node_modules/@tanstack/${runtime}-start/package.json`),
        JSON.stringify({
          name: `@tanstack/${runtime}-start`,
          exports: { "./package.json": "./package.json" },
        }),
      );
    }
    await expect(buildTanStackStart(options)).rejects.toThrow(/ambiguous/i);
    await Bun.write(
      join(root, "package.json"),
      '{"optionalDependencies":{"@tanstack/vue-start":"*"}}',
    );
    expect(await tanstackStartPlugin.detect?.({ root })).toBe(true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Forge CLI builds and starts the Vue fixture", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".forge-cli-"));
  try {
    await Bun.write(
      join(root, "package.json"),
      '{"type":"module","dependencies":{"@tanstack/vue-start":"1.170.1"}}',
    );
    await Bun.write(
      join(root, "src/router.ts"),
      await Bun.file(join(import.meta.dir, "src/router.ts")).text(),
    );
    await Bun.write(
      join(root, "forge.config.ts"),
      `
      import { tanstackStartPlugin } from ${JSON.stringify(import.meta.resolve("../../src/plugins/tanstack-start.ts"))};
      export default { plugins: [tanstackStartPlugin], server: { port: 0 } };
    `,
    );
    const cli = join(import.meta.dir, "../../bin/forge.ts");
    const build = Bun.spawn([process.execPath, "--no-install", cli, "build"], {
      cwd: root,
      stderr: "pipe",
    });
    const errors = await new Response(build.stderr).text();
    expect({ exit: await build.exited, errors }).toEqual({ exit: 0, errors: "" });
    const start = Bun.spawn([process.execPath, "--no-install", cli, "start"], {
      cwd: root,
      stdout: "pipe",
      stderr: "pipe",
    });
    const reader = start.stdout.getReader();
    try {
      const { value } = await reader.read();
      const url = new TextDecoder().decode(value).match(/http:\/\/\S+/)?.[0];
      expect(url).toBeDefined();
      expect(await (await fetch(url!)).text()).toContain("Vue Start production SSR");
    } finally {
      start.kill();
      await reader.cancel();
      await start.exited;
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 10_000);

test("Forge links Vue file routes without a React router dependency", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".forge-routes-"));
  try {
    await Bun.write(
      join(root, "package.json"),
      JSON.stringify({
        type: "module",
        dependencies: { "@tanstack/vue-start": "1.170.1" },
      }),
    );
    await Bun.write(
      join(root, "src/router.ts"),
      `
      import { createRouter } from "@tanstack/vue-router";
      import { routeTree } from "virtual:tanstack-route-tree";
      export function getRouter() { return createRouter({ routeTree }); }
    `,
    );
    await Bun.write(
      join(root, "src/routes/__root.ts"),
      `
      import { Body, createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/vue-router";
      import { h } from "vue";
      export const Route = createRootRoute({ component: () => h("html", [
        h("head", [h(HeadContent)]), h(Body, null, { default: () => [h(Outlet), h(Scripts)] })
      ]) });
    `,
    );
    await Bun.write(
      join(root, "src/routes/index.ts"),
      `
      import { createFileRoute, Link } from "@tanstack/vue-router";
      import { defineComponent, h, ref } from "vue";
      const Page = defineComponent({ setup() {
        const count = ref(0);
        return () => h("main", [h("h1", "Vue file routes"),
          h("button", { id: "counter", onClick: () => count.value++ }, String(count.value)),
          h(Link, { id: "other", to: "/other" }, { default: () => "Other" })]);
      } });
      export const Route = createFileRoute("/")({ component: Page });
    `,
    );
    await Bun.write(
      join(root, "src/routes/index.loader.ts"),
      'export const loader = () => "loaded";',
    );
    await Bun.write(
      join(root, "src/routes/other.ts"),
      `
      import { createFileRoute } from "@tanstack/vue-router";
      import { h } from "vue";
      export const Route = createFileRoute("/other")({ component: () => h("h1", "Other Vue route") });
    `,
    );
    const result = await buildTanStackStart({ root, outdir: join(root, "dist") });
    const { default: server } = await import(pathToFileURL(result.serverEntry).href);
    expect(await (await server.fetch(new Request("http://localhost/"))).text()).toContain(
      "Vue file routes",
    );
    const listening = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: server.fetch });
    try {
      await using browser = new Bun.WebView({ backend: "chrome" });
      await browser.navigate(listening.url.href);
      const navigationStart = await browser.evaluate("performance.timeOrigin");
      await browser.click("#counter");
      expect(await browser.evaluate('document.querySelector("#counter").textContent')).toBe("1");
      await browser.click("#other");
      expect(await browser.evaluate('document.querySelector("h1").textContent')).toBe(
        "Other Vue route",
      );
      expect(await browser.evaluate("performance.timeOrigin")).toBe(navigationStart);
    } finally {
      await listening.stop(true);
    }
    await Bun.write(join(root, "tsr.config.json"), '{"target":"react"}');
    await expect(buildTanStackStart({ root, outdir: join(root, "dist") })).rejects.toThrow(
      /target.*react.*vue/i,
    );
    await Bun.write(join(root, "tsr.config.json"), '{"target":"vue"}');
    expect(
      (await buildTanStackStart({ root, outdir: join(root, "dist") })).serverEntry,
    ).toBeDefined();
    await rm(join(root, "tsr.config.json"));
    await Bun.write(join(root, "tsr.config.ts"), 'export default { target: "react" };');
    await expect(buildTanStackStart({ root, outdir: join(root, "dist") })).rejects.toThrow(
      /target.*react.*vue/i,
    );
    await rm(join(root, "tsr.config.ts"));
    await Bun.write(
      join(root, "src/routes/index.ts"),
      `
      import { createFileRoute } from "@tanstack/vue-router";
      export const Route = createFileRoute("/")({ server: { handlers: { GET: () => new Response() } } });
    `,
    );
    await expect(buildTanStackStart({ root, outdir: join(root, "dist") })).rejects.toThrow(
      /unsupported.*transform/i,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("builds and renders with the official Vue Start production server", async () => {
  const outdir = await mkdtemp(join(import.meta.dir, ".runtime-test-"));
  try {
    const modules: Record<string, string> = {
      "#tanstack-start-entry": "export const startInstance = undefined;",
      "#tanstack-start-plugin-adapters":
        "export const hasPluginAdapters = false; export const pluginSerializationAdapters = [];",
      "#tanstack-start-server-fn-resolver":
        'export function getServerFnById() { throw new Error("No server functions"); }',
      "tanstack-start-manifest:v": `export const tsrStartManifest = () => ({ routes: {
        __root__: {
          preloads: ["/assets/client.js"],
          scripts: [{ attrs: { type: "module", src: "/assets/client.js" } }],
          css: ["/assets/client.css"]
        }
      } });`,
    };
    let omitManifest = false;
    const plugin = {
      name: "fixture-virtual-modules",
      setup(build: import("bun").PluginBuilder) {
        build.onResolve({ filter: /^#tanstack-router-entry$/ }, () => ({
          path: join(import.meta.dir, "src/router.ts"),
        }));
        build.onResolve({ filter: /^(#tanstack-start-|tanstack-start-manifest:)/ }, ({ path }) => {
          if (omitManifest && path === "tanstack-start-manifest:v") return undefined;
          if (!(path in modules)) throw new Error(`Unexpected virtual module: ${path}`);
          return { path, namespace: "fixture" };
        });
        build.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => {
          const contents = modules[path];
          if (contents === undefined) throw new Error(`Unexpected virtual module: ${path}`);
          return { contents, loader: "js" };
        });
      },
    };
    const define = {
      "process.env.NODE_ENV": '"production"',
      "process.env.TSS_DEV_SERVER": '"false"',
      "process.env.TSS_ROUTER_BASEPATH": '"/"',
      "process.env.TSS_SERVER_FN_BASE": "undefined",
    };
    const client = await Bun.build({
      entrypoints: [join(import.meta.dir, "src/client.ts")],
      outdir: join(outdir, "assets"),
      target: "browser",
      naming: "[name].[ext]",
      define,
      plugins: [plugin],
    });
    expect(client.success).toBe(true);
    expect(client.outputs.map((output) => output.path.split(/[\\/]/).at(-1)).sort()).toEqual([
      "client.css",
      "client.js",
    ]);
    const result = await Bun.build({
      entrypoints: [join(import.meta.dir, "src/server.ts")],
      outdir,
      target: "bun",
      define,
      plugins: [plugin],
    });

    expect(result.logs).toEqual([]);
    expect(result.success).toBe(true);
    const serverEntry = result.outputs.find((output) => output.kind === "entry-point");
    if (!serverEntry) throw new Error("Vue Start did not emit a server entry point");
    const { default: server } = await import(pathToFileURL(serverEntry.path).href);
    const response = await server.fetch(new Request("http://localhost/"));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    const html = await response.text();
    expect(html).toContain("Vue Start production SSR");
    expect(html).toContain('id="__app"');
    expect(html).toMatch(/<script[^>]+src="\/assets\/client\.js"/);
    expect(html).toMatch(/<link[^>]+href="\/assets\/client\.css"/);

    omitManifest = true;
    await Bun.build({
      entrypoints: [join(import.meta.dir, "src/server.ts")],
      target: "bun",
      define,
      plugins: [plugin],
    }).then(
      () => {
        throw new Error("Expected the missing manifest to fail the build");
      },
      (error: AggregateError) => {
        expect(error).toBeInstanceOf(AggregateError);
        expect(error.errors.some((log) => log.message.includes("tanstack-start-manifest:v"))).toBe(
          true,
        );
      },
    );
  } finally {
    await rm(outdir, { recursive: true, force: true });
  }
});
