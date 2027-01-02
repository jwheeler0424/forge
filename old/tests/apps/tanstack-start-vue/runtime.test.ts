import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart, tanstackStartPlugin } from "../../../src/plugins/tanstack-start.ts";

test("Forge renders and hydrates a Vue Start SFC companion with external blocks and CSS modules", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".forge-sfc-"));
  try {
    await Bun.write(
      join(root, "package.json"),
      '{"dependencies":{"@tanstack/vue-start":"1.170.1"}}',
    );
    await Bun.write(join(root, "tsr.config.json"), '{"target":"vue"}');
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
      import { createFileRoute } from "@tanstack/vue-router";
      export const Route = createFileRoute("/")({});
    `,
    );
    await Bun.write(
      join(root, "src/routes/index.component.vue"),
      `
      <script src="../blocks/counter.ts"></script>
      <template src="../blocks/counter.html"></template>
      <style scoped>
      button { color: rgb(12, 34, 56); }
      </style>
      <style module src="../blocks/counter.css"></style>
      <style module="named">.marker { font-weight: 700; }</style>
    `,
    );
    await Bun.write(
      join(root, "src/blocks/counter.ts"),
      `
      import { defineComponent, onMounted, ref } from "vue";
      import { createClientOnlyFn, createIsomorphicFn, createServerOnlyFn } from "@tanstack/vue-start";
      import CounterLabel from "./CounterLabel.vue";
      import { privateValue } from "./counter.server";
      const serverOnly = createServerOnlyFn(privateValue);
      const clientOnly = createClientOnlyFn(() => "client-only");
      const environment = createIsomorphicFn().server(() => "vue-ssr").client(() => "vue-chrome");
      function result(allowed: () => string, blocked: () => string) {
        try { blocked(); } catch { return environment() + ":" + allowed() + ":blocked"; }
        return "wrong target";
      }
      export default defineComponent({
        components: { CounterLabel },
        setup() {
          const count = ref<number>(2);
          const hydrated = ref(false);
          const target = ref(typeof window === "undefined"
            ? result(serverOnly, clientOnly)
            : document.querySelector("#sfc-counter")?.getAttribute("data-target"));
          onMounted(() => { hydrated.value = true; target.value = result(clientOnly, serverOnly); });
          return { count, hydrated, target };
        },
      });
    `,
    );
    await Bun.write(
      join(root, "src/blocks/counter.server.ts"),
      'export const privateValue = () => "server-only"; globalThis.__forgeVuePrivate = "vue-private-source-marker";',
    );
    await Bun.write(
      join(root, "src/blocks/counter.html"),
      `<button id="sfc-counter" :class="[$style.counter, named.marker]" :data-hydrated="hydrated" :data-target="target" @click="count++"><CounterLabel :count="count" /></button>`,
    );
    await Bun.write(
      join(root, "src/blocks/counter.css"),
      ".counter { background-color: rgb(21, 43, 65); }",
    );
    await Bun.write(
      join(root, "src/blocks/CounterLabel.vue"),
      `
      <script setup lang="ts">defineProps<{ count: number }>();</script>
      <template><span>SFC count: {{ count }}</span></template>
    `,
    );

    const rustCompiler = join(
      import.meta.dir,
      `../../../crates/forge-start-compiler/target/debug/forge-start-compiler${process.platform === "win32" ? ".exe" : ""}`,
    );
    const result = await buildTanStackStart({ root, outdir: join(root, "dist"), rustCompiler });
    expect(await Bun.file(result.clientEntry).exists()).toBe(true);
    const serverSource = await Bun.file(result.serverEntry).text();
    expect(serverSource).toContain("vue-private-source-marker");
    expect(serverSource).not.toContain("vue-chrome");
    for await (const asset of new Bun.Glob("**/*").scan({
      cwd: join(root, "dist/public"),
      absolute: true,
    })) {
      const source = await Bun.file(asset).text();
      expect(source).not.toContain("vue-private-source-marker");
      expect(source).not.toContain("vue-ssr");
    }
    const { default: server } = await import(pathToFileURL(result.serverEntry).href);
    const response = await server.fetch(new Request("http://localhost/"));
    expect(response.status).toBe(200);
    const html: string = await response.text();
    expect(html).toContain('data-target="vue-ssr:server-only:blocked"');
    const scope = html.match(/<button[^>]+\b(data-v-[\da-f]+)\b/)?.[1];
    expect(scope).toBeDefined();
    const classes = html.match(/<button[^>]+\bclass="([^"]+)"/)?.[1];
    expect(classes?.split(" ")).toHaveLength(2);
    expect(html).toContain("SFC count: 2");
    const stylesheets = Array.from(
      html.matchAll(/<link\b[^>]*\bhref="([^"\s]+\.css)"/g),
      (match) => match[1],
    ).filter((url): url is string => url !== undefined);
    expect(stylesheets.length).toBeGreaterThan(0);
    const css = (
      await Promise.all(
        stylesheets.map(async (url) => {
          const asset = await server.fetch(new Request(new URL(url, "http://localhost/")));
          expect(asset.status).toBe(200);
          return asset.text();
        }),
      )
    ).join("\n");
    for (const name of classes!.split(" ")) expect(css).toContain(`.${name}`);
    expect(css).toContain(`[${scope}]`);

    using listening = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: server.fetch });
    await using browser = new Bun.WebView({
      backend:
        process.platform === "linux"
          ? {
              type: "chrome",
              path: "/usr/bin/chromium",
              argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
            }
          : "chrome",
    });
    await browser.navigate(listening.url.href);
    const counter = 'document.querySelector("#sfc-counter")';
    const deadline = AbortSignal.timeout(5_000);
    let hydrated: unknown;
    do {
      hydrated = await browser.evaluate(`${counter}?.dataset.hydrated`);
      if (hydrated === "true") break;
      await Bun.sleep(25);
    } while (!deadline.aborted);
    expect(hydrated).toBe("true");
    expect(await browser.evaluate(`${counter}.dataset.target`)).toBe(
      "vue-chrome:client-only:blocked",
    );
    expect(await browser.evaluate(`${counter}.hasAttribute(${JSON.stringify(scope)})`)).toBe(true);
    expect(await browser.evaluate(`${counter}.className`)).toBe(classes);
    expect(await browser.evaluate(`getComputedStyle(${counter}).color`)).toBe("rgb(12, 34, 56)");
    expect(await browser.evaluate(`getComputedStyle(${counter}).backgroundColor`)).toBe(
      "rgb(21, 43, 65)",
    );
    expect(await browser.evaluate(`getComputedStyle(${counter}).fontWeight`)).toBe("700");
    await browser.click("#sfc-counter");
    expect(await browser.evaluate(`${counter}.textContent.trim()`)).toBe("SFC count: 3");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 15_000);

test("keeps server-only closures from external Vue SFC scripts out of the browser", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".forge-sfc-"));
  try {
    await Bun.write(
      join(root, "package.json"),
      '{"dependencies":{"@tanstack/vue-start":"1.170.1"}}',
    );
    await Bun.write(
      join(root, "src/router.ts"),
      `
      import { createRootRoute, createRouter } from "@tanstack/vue-router";
      import Page from "./Page.vue";
      export function getRouter() { return createRouter({ routeTree: createRootRoute({ component: Page }) }); }
    `,
    );
    await Bun.write(
      join(root, "src/blocks/page.ts"),
      `
      import { createServerOnlyFn } from "@tanstack/vue-start";
      export default {};
      export const secret = createServerOnlyFn(() => "forge-sfc-server-secret");
    `,
    );
    await Bun.write(
      join(root, "src/Page.vue"),
      `<script src="./blocks/page.ts"></script><template><div>page</div></template>`,
    );
    await buildTanStackStart({ root, outdir: join(root, "dist") });
    for await (const file of new Bun.Glob("client/**/*.js").scan(join(root, "dist"))) {
      expect(await Bun.file(join(root, "dist", file)).text()).not.toContain(
        "forge-sfc-server-secret",
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test.each([
  ["inline", undefined, "Start factories must be called directly"],
  [
    "server-only",
    "page.server.ts",
    "server-only file in the browser graph: src/blocks/page.server.ts",
  ],
  ["unproven helper", undefined, "Start factories must be called directly"],
] as const)(
  "Forge rejects %s Vue SFC scripts that cannot be shipped",
  async (kind, file, diagnostic) => {
    const root = await mkdtemp(join(import.meta.dir, ".forge-sfc-"));
    try {
      await Bun.write(
        join(root, "package.json"),
        '{"dependencies":{"@tanstack/vue-start":"1.170.1"}}',
      );
      await Bun.write(
        join(root, "src/router.ts"),
        `
      import { createRootRoute, createRouter } from "@tanstack/vue-router";
      import Page from "./Page.vue";
      export function getRouter() { return createRouter({ routeTree: createRootRoute({ component: Page }) }); }
    `,
      );
      const script = `
      import { createClientOnlyFn } from "@tanstack/vue-start";
      ${kind === "unproven helper" ? "const wrap = createClientOnlyFn;" : ""}
      const greeting = ${kind === "unproven helper" ? "wrap" : "createClientOnlyFn"}(() => "client only");
    `;
      if (file) {
        await Bun.write(
          join(root, "src/blocks", file),
          kind === "server-only" ? "export default {};" : script,
        );
      }
      await Bun.write(
        join(root, "src/Page.vue"),
        `${file ? `<script src="./blocks/${file}"></script>` : `<script setup>${script}</script>`}
      <template><div>{{ greeting() }}</div></template>`,
      );
      const rustCompiler =
        kind === "unproven helper"
          ? join(
              import.meta.dir,
              `../../../crates/forge-start-compiler/target/debug/forge-start-compiler${process.platform === "win32" ? ".exe" : ""}`,
            )
          : undefined;
      await expect(
        buildTanStackStart({ root, outdir: join(root, "dist"), rustCompiler }),
      ).rejects.toThrow(diagnostic);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

test.each(["explicit", "automatic"] as const)(
  "dispatches %s Vue actions and file handlers without shipping private code",
  async (mode) => {
    const root = await mkdtemp(join(import.meta.dir, ".forge-rpc-"));
    const rustCompiler = join(
      import.meta.dir,
      `../../../crates/forge-start-compiler/target/debug/forge-start-compiler${process.platform === "win32" ? ".exe" : ""}`,
    );
    try {
      await Bun.write(
        join(root, "package.json"),
        '{"type":"module","dependencies":{"@tanstack/vue-start":"1.170.1"}}',
      );
      await Bun.write(join(root, "tsr.config.json"), '{"target":"vue"}');
      await Bun.write(
        join(root, "src/router.ts"),
        `
      import { createRouter } from "@tanstack/vue-router";
      import { routeTree } from "virtual:tanstack-route-tree";
      export const getRouter = () => createRouter({ routeTree });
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
        join(root, "src/private.server.ts"),
        `
      export const marker = "vue-handler-private:";
      export const format = (data: string) => {
        if (!data) throw new Error("vue-provider-private");
        return data + ":server";
      };
    `,
      );
      await Bun.write(
        join(root, "src/actions.ts"),
        `
      import { createServerFn } from "@tanstack/vue-start";
      import { format } from "./private.server";
      export const action = createServerFn({ method: "POST" }).validator((data: string) => data.trim()).handler(({ data }) => format(data));
    `,
      );
      await Bun.write(
        join(root, "src/routes/index.ts"),
        `
      import { createFileRoute } from "@tanstack/vue-router";
      import { action } from "../actions";
      export const Route = createFileRoute("/")({ loader: () => action({ data: " ssr " }) });
    `,
      );
      await Bun.write(
        join(root, "src/routes/index.component.vue"),
        `
      <script setup lang="ts">
      import { onMounted, ref } from "vue";
      import { action } from "../actions";
      import { Route } from "./index";
      const data = Route.useLoaderData();
      const value = ref(data.value);
      const ready = ref(false);
      onMounted(() => { ready.value = true; });
      async function call() { value.value = await action({ data: " chrome " }); }
      </script>
      <template><button id="rpc" :data-ready="ready" @click="call">Call</button><output>{{ value }}</output></template>
    `,
      );
      await Bun.write(
        join(root, "src/routes/api.$id.ts"),
        `
      import { createFileRoute } from "@tanstack/vue-router";
      import { marker } from "../private.server";
      export const Route = createFileRoute("/api/$id")({
        server: { handlers: { GET: ({ params }) => new Response(marker + params.id) } },
      });
    `,
      );
      const result = await buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler,
        ...(mode === "explicit" && { serverFunctionModules: ["src/actions.ts"] }),
      });
      const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
      const calls: string[] = [];
      using server = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        fetch(request) {
          if (new URL(request.url).pathname.startsWith("/_serverFn/")) calls.push(request.method);
          return handler.fetch(request);
        },
      });
      const page = await fetch(server.url);
      expect(page.status).toBe(200);
      expect(await page.text()).toContain("<output>ssr:server</output>");
      expect(calls).toEqual([]);
      const api = await fetch(new URL("/api/item", server.url));
      expect(api.status).toBe(200);
      expect(await api.text()).toBe("vue-handler-private:item");
      await using browser = new Bun.WebView({
        backend:
          process.platform === "linux"
            ? {
                type: "chrome",
                path: "/usr/bin/chromium",
                argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
              }
            : "chrome",
      });
      await browser.navigate(server.url.href);
      const waitFor = async (expression: string, expected: string) => {
        const deadline = AbortSignal.timeout(5_000);
        let actual: unknown;
        do {
          actual = await browser.evaluate(expression);
          if (actual === expected) break;
          await Bun.sleep(25);
        } while (!deadline.aborted);
        expect(actual).toBe(expected);
      };
      await waitFor('document.querySelector("#rpc")?.dataset.ready', "true");
      await browser.click("#rpc");
      await waitFor('document.querySelector("output")?.textContent', "chrome:server");
      expect(calls).toEqual(["POST"]);
      expect(await Bun.file(result.serverEntry).text()).toContain("vue-provider-private");
      for await (const asset of new Bun.Glob("**/*.js").scan(join(root, "dist/public"))) {
        const source = await Bun.file(join(root, "dist/public", asset)).text();
        expect(source).not.toContain("vue-provider-private");
        expect(source).not.toContain("vue-handler-private");
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  20_000,
);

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
      await using browser = new Bun.WebView({
        backend:
          process.platform === "linux"
            ? {
                type: "chrome",
                path: "/usr/bin/chromium",
                argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
              }
            : "chrome",
      });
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
    await expect(buildTanStackStart({ ...options, reactCompiler: true })).rejects.toThrow(
      /Vue.*React/i,
    );
    await expect(buildTanStackStart({ ...options, rustCompiler: "missing" })).rejects.toThrow(
      "Could not start the Forge Rust compiler",
    );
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
      import { tanstackStartPlugin } from ${JSON.stringify(import.meta.resolve("../../../src/plugins/tanstack-start.ts"))};
      export default { plugins: [tanstackStartPlugin], server: { port: 0 } };
    `,
    );
    const cli = join(import.meta.dir, "../../../bin/forge.ts");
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
      await using browser = new Bun.WebView({
        backend:
          process.platform === "linux"
            ? {
                type: "chrome",
                path: "/usr/bin/chromium",
                argv: ["--no-sandbox", "--disable-dev-shm-usage", "--headless=new"],
              }
            : "chrome",
      });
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
      export const Route = createFileRoute("/")({ server: { handlers: { GET: () => new Response("forge-vue-handler-secret") } } });
    `,
    );
    const handlers = await buildTanStackStart({ root, outdir: join(root, "dist") });
    for await (const file of new Bun.Glob("client/**/*.js").scan(join(root, "dist"))) {
      expect(await Bun.file(join(root, "dist", file)).text()).not.toContain(
        "forge-vue-handler-secret",
      );
    }
    const handlerServer = await import(`${pathToFileURL(handlers.serverEntry).href}?handlers`);
    expect(await (await handlerServer.default.fetch(new Request("http://localhost/"))).text()).toBe(
      "forge-vue-handler-secret",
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
