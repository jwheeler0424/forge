import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build.ts";
import { lowerRustStartFunctions } from "../../../src/plugins/tanstack-start-rust.ts";

const rustCompiler = join(
  import.meta.dir,
  "../../../crates/forge-start-compiler/target/debug",
  `forge-start-compiler${process.platform === "win32" ? ".exe" : ""}`,
);

test("runs an action calling a same-module environment helper during React SSR", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-env-action-"));
  try {
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(
      join(root, "src/router.ts"),
      `import { createRouter } from "@tanstack/react-router";
       import { routeTree } from "virtual:tanstack-route-tree";
       export const getRouter = () => createRouter({ routeTree });`,
    );
    await Bun.write(
      join(root, "src/routes/__root.tsx"),
      `import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router";
       export const Route = createRootRoute({ component: () => <html><head/><body><Outlet/><Scripts/></body></html> });`,
    );
    await Bun.write(
      join(root, "src/actions.ts"),
      `import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
       const value = createServerOnlyFn(() => "private-environment-value");
       export const action = createServerFn().handler(() => value());`,
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      `import { createFileRoute } from "@tanstack/react-router";
       import { action } from "../actions";
       export const Route = createFileRoute("/")({
         loader: () => action(), component: () => <p>{Route.useLoaderData()}</p>,
       });`,
    );
    const result = await buildTanStackStart({
      root,
      outdir: "dist",
      rustCompiler,
    });
    const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
    const response = await handler.fetch(new Request("http://localhost/"));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("private-environment-value");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 20_000);

test.each([
  ["react", "explicit"],
  ["react", "automatic"],
  ["vue", "explicit"],
  ["vue", "automatic"],
  ["solid", "explicit"],
  ["solid", "automatic"],
] as const)(
  "runs handler-local environment helpers in %s Start (%s)",
  async (framework, mode) => {
    const example = join(
      import.meta.dir,
      `../tanstack-start${framework === "react" ? "" : `-${framework}`}`,
    );
    const root = await mkdtemp(join(example, ".native-env-action-"));
    try {
      await Bun.write(
        join(root, "package.json"),
        JSON.stringify({
          type: "module",
          dependencies: { [`@tanstack/${framework}-start`]: "1.170.1" },
        }),
      );
      if (framework === "vue") await Bun.write(join(root, "tsr.config.json"), '{"target":"vue"}');
      await Bun.write(
        join(root, "src/router.ts"),
        `
      import { createRouter } from "@tanstack/${framework}-router";
      import { routeTree } from "virtual:tanstack-route-tree";
      export const getRouter = () => createRouter({ routeTree });
    `,
      );
      const rootRoute =
        framework === "vue"
          ? `
      import { Body, createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/vue-router";
      import { h } from "vue";
      export const Route = createRootRoute({ component: () => h("html", [h("head", [h(HeadContent)]), h(Body, null, { default: () => [h(Outlet), h(Scripts)] })]) });
    `
          : `
      import { createRootRoute, Outlet, Scripts } from "@tanstack/${framework}-router";
      ${framework === "solid" ? 'import { HydrationScript } from "solid-js/web";' : ""}
      export const Route = createRootRoute({ component: () => <html><head>${framework === "solid" ? "<HydrationScript />" : ""}</head><body><Outlet/><Scripts/></body></html> });
    `;
      await Bun.write(
        join(root, `src/routes/__root.${framework === "vue" ? "ts" : "tsx"}`),
        rootRoute,
      );
      await Bun.write(
        join(root, "src/actions.ts"),
        `
      import { createServerFn, createIsomorphicFn, createServerOnlyFn, createClientOnlyFn } from "@tanstack/${framework}-start";
      export const first = createServerFn({ method: "POST" }).handler(() => {
        try { createClientOnlyFn(() => "first-client-private")(); return "wrong-target"; }
        catch { return createServerOnlyFn(() => "first-server-private")(); }
      });
      export const second = createServerFn({ method: "POST" }).handler(() => createIsomorphicFn().client(() => "second-client-private").server(() => "second-server-private")());
    `,
      );
      await Bun.write(
        join(root, "src/environment.ts"),
        `
      import { createIsomorphicFn } from "@tanstack/${framework}-start";
      export const environment = createIsomorphicFn().client(() => "browser-branch").server(() => "server-branch-private");
    `,
      );
      const common = `import { createFileRoute } from "@tanstack/${framework}-router";
      import { first, second } from "../actions";`;
      if (framework === "vue") {
        await Bun.write(
          join(root, "src/routes/index.ts"),
          `${common}
        export const Route = createFileRoute("/")({ loader: async () => [await first(), await second()] });`,
        );
        await Bun.write(
          join(root, "src/routes/index.component.vue"),
          `
        <script setup lang="ts">
        import { onMounted, ref } from "vue";
        import { first, second } from "../actions";
        import { environment } from "../environment";
        import { Route } from "./index";
        const data = Route.useLoaderData();
        const value = ref(data.value.join(":"));
        const branch = ref(typeof window === "undefined" ? environment() : document.querySelector("#rpc")?.getAttribute("data-branch"));
        const ready = ref(false);
        onMounted(() => { branch.value = environment(); ready.value = true; });
        async function call() { value.value = "called:" + (await first()) + ":" + (await second()); }
        </script>
        <template><button id="rpc" :data-ready="ready" :data-branch="branch" @click="call">Call</button><output>{{ value }}</output></template>
      `,
        );
      } else {
        const state =
          framework === "react"
            ? `
        import { useEffect, useState } from "react";
        function Page() {
          const [value, setValue] = useState(Route.useLoaderData().join(":"));
          const [branch, setBranch] = useState(typeof window === "undefined" ? environment() : document.querySelector("#rpc")?.getAttribute("data-branch"));
          const [ready, setReady] = useState(false);
          useEffect(() => { setBranch(environment()); setReady(true); }, []);
          return <><button id="rpc" data-ready={ready} data-branch={branch} onClick={async () => setValue("called:" + (await first()) + ":" + (await second()))}>Call</button><output>{value}</output></>;
        }
      `
            : `
        import { createSignal, onMount } from "solid-js";
        function Page() {
          const data = Route.useLoaderData();
          const [value, setValue] = createSignal(data().join(":"));
          const [branch, setBranch] = createSignal(typeof window === "undefined" ? environment() : document.querySelector("#rpc")?.getAttribute("data-branch"));
          const [ready, setReady] = createSignal(false);
          onMount(() => { setBranch(environment()); setReady(true); });
          return <><button id="rpc" data-ready={ready()} data-branch={branch()} onClick={async () => setValue("called:" + (await first()) + ":" + (await second()))}>Call</button><output>{value()}</output></>;
        }
      `;
        await Bun.write(
          join(root, "src/routes/index.tsx"),
          `${common}
        import { environment } from "../environment";
        export const Route = createFileRoute("/")({ loader: async () => [await first(), await second()], component: Page });
        ${state}`,
        );
      }
      const result = await buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler,
        ...(mode === "explicit" ? { serverFunctionModules: ["src/actions.ts"] } : {}),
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
      const html = await page.text();
      expect(html).toContain("first-server-private");
      expect(html).toContain("second-server-private");
      expect(html).toContain('data-branch="server-branch-private"');
      expect(calls).toEqual([]);
      for await (const asset of new Bun.Glob("**/*").scan({
        cwd: join(root, "dist/public"),
        onlyFiles: true,
      })) {
        const contents = await Bun.file(join(root, "dist/public", asset)).text();
        for (const secret of [
          "first-server-private",
          "second-server-private",
          "server-branch-private",
          "first-client-private",
          "second-client-private",
        ]) {
          expect(contents).not.toContain(secret);
        }
      }
      const serverSource = await Bun.file(result.serverEntry).text();
      expect(serverSource).not.toContain("first-client-private");
      expect(serverSource).not.toContain("second-client-private");
      expect(serverSource).not.toContain("browser-branch");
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
      await waitFor('document.querySelector("#rpc")?.dataset.branch', "browser-branch");
      await browser.click("#rpc");
      await waitFor(
        'document.querySelector("output")?.textContent',
        "called:first-server-private:second-server-private",
      );
      expect(calls).toEqual(["POST", "POST"]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  30_000,
);

test.each(["react", "vue", "solid"] as const)(
  "isolates %s environment branches between action providers",
  async (framework) => {
    const lowered = await lowerRustStartFunctions(
      rustCompiler,
      "src/actions.ts",
      `
      import { createServerFn, createIsomorphicFn } from "@tanstack/${framework}-start";
      export const first = createServerFn().handler(() => createIsomorphicFn().client(() => "first-client-private").server(() => "first-server-private")());
      export const second = createServerFn().handler(() => createIsomorphicFn().client(() => "second-client-private").server(() => "second-server-private")());
    `,
      framework,
    );
    expect(lowered.providers.map(({ binding }) => binding)).toEqual(["first", "second"]);
    for (const [index, own, other] of [
      [0, "first", "second"],
      [1, "second", "first"],
    ] as const) {
      const provider = lowered.providers[index]!.code;
      expect(provider).toContain(`${own}-server-private`);
      expect(provider).not.toContain(`${own}-client-private`);
      expect(provider).not.toContain(`${other}-server-private`);
      expect(provider).not.toContain(`${other}-client-private`);
    }
    for (const caller of [lowered.browser, lowered.ssr]) {
      expect(caller).not.toMatch(/(?:first|second)-(?:client|server)-private/);
    }
  },
);

test.each([
  ["react", "explicit"],
  ["react", "automatic"],
  ["vue", "explicit"],
  ["vue", "automatic"],
  ["solid", "explicit"],
  ["solid", "automatic"],
] as const)(
  "keeps environment helpers in %s action middleware private (%s)",
  async (framework, mode) => {
    const example = join(
      import.meta.dir,
      `../tanstack-start${framework === "react" ? "" : `-${framework}`}`,
    );
    const root = await mkdtemp(join(example, ".native-env-action-"));
    try {
      await Bun.write(
        join(root, "package.json"),
        JSON.stringify({
          type: "module",
          dependencies: { [`@tanstack/${framework}-start`]: "1.170.1" },
        }),
      );
      await Bun.write(
        join(root, "src/router.ts"),
        `
      import { action } from "./actions";
      export const getRouter = () => action;
    `,
      );
      await Bun.write(
        join(root, "src/actions.ts"),
        `
      import { createMiddleware, createServerFn, createIsomorphicFn } from "@tanstack/${framework}-start";
      const middleware = createMiddleware({ type: "function" }).client(({ next }) =>
        createIsomorphicFn().client(() => next()).server(() => next({ context: { secret: "private-middleware" } }))());
      export const action = createServerFn().middleware([middleware]).handler(() => "private-action");
    `,
      );
      const result = await buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler,
        ...(mode === "explicit" ? { serverFunctionModules: ["src/actions.ts"] } : {}),
      });
      expect(await Bun.file(result.serverEntry).text()).toContain("private-action");
      let files = 0;
      for await (const file of new Bun.Glob("{client,public}/**/*.js").scan(join(root, "dist"))) {
        files++;
        const output = await Bun.file(join(root, "dist", file)).text();
        expect(output).not.toContain("private-action");
        expect(output).not.toContain("private-middleware");
      }
      expect(files).toBeGreaterThan(0);
    } finally {
      await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  },
  20_000,
);
