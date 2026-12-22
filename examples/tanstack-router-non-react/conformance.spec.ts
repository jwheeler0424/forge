import { expect, test } from "bun:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { join, relative } from "node:path";

import { buildProject } from "../../src/build/bundler.ts";
import { ForgePluginHost } from "../../src/core/plugin-host.ts";
import { ForgeDevServer } from "../../src/dev/server.ts";
import { tanstackRouterPlugin } from "../../src/plugins/tanstack-router.ts";
import { compileVueSfc } from "../../src/plugins/tanstack-router-vue.ts";

test.each(["solid", "vue"] as const)(
  "runs and typechecks %s companion-only routes with real router exports",
  async (target) => {
    const root = await mkdtemp(join(import.meta.dir, `.forge-${target}-`));
    const host = new ForgePluginHost();
    host.register(tanstackRouterPlugin);
    try {
      const router = `@tanstack/${target}-router`;
      await Bun.write(join(root, "package.json"), '{"type":"module"}');
      await Bun.write(
        join(root, "tsr.config.json"),
        JSON.stringify({ target, forgeRouteTypes: true }),
      );
      await Bun.write(
        join(root, "src/routes/__root.ts"),
        `import { createRootRoute } from ${JSON.stringify(router)}; export const Route = createRootRoute();`,
      );
      await Bun.write(
        join(root, "src/routes/posts.$postId.loader.ts"),
        "export const loader = ({ params }: { params: { postId: string } }) => params.postId.toUpperCase();",
      );
      await Bun.write(
        join(root, "src/routes/posts.$postId.component.ts"),
        'Reflect.set(globalThis, "componentLoaded", true); export const component = () => null;',
      );
      await Bun.write(
        join(root, "src/routes/posts.$postId.details.ts"),
        `import { createFileRoute } from ${JSON.stringify(router)}; export const Route = createFileRoute("/posts/$postId/details")({});`,
      );
      await Bun.write(
        join(root, "src/routes/lazy.lazy.ts"),
        `${target === "vue" ? 'import { h } from "vue";' : ""} import { createLazyFileRoute } from ${JSON.stringify(router)}; Reflect.set(globalThis, "lazyLoaded", true); export const Route = createLazyFileRoute("/lazy")({ component: () => ${target === "vue" ? 'h("div")' : "null"} });`,
      );
      const entry = join(root, "src/router.ts");
      const virtual = await host.runResolve({ id: "virtual:tanstack-route-tree", importer: entry });
      const source = await host.runLoad(virtual!.id);
      const generated = await Bun.file(join(root, "src/routeTree.gen.ts")).text();
      expect(source).toContain(`from ${JSON.stringify(router)}`);
      expect(generated).toContain(`from ${JSON.stringify(router)}`);
      expect(generated).toContain(`declare module ${JSON.stringify(router)}`);
      expect(generated).toContain('createFileRoute("/posts/$postId")');
      const entrySource = `
        import { createMemoryHistory, createRouter } from ${JSON.stringify(router)};
        import { routeTree, forgeRoutes } from "./routeTree.gen";
        const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ["/posts/one/details"] }) });
        declare module ${JSON.stringify(router)} { interface Register { router: typeof router } }
        const location = router.buildLocation({ to: "/posts/$postId/details", params: { postId: "one" } });
        if (location.pathname !== "/posts/one/details") throw new Error("Wrong built location");
        if (!forgeRoutes.includes("/posts/$postId")) throw new Error("Missing synthetic route");
        if (Reflect.get(globalThis, "componentLoaded") || Reflect.get(globalThis, "lazyLoaded")) throw new Error("Companion loaded eagerly");
        const component: unknown = Reflect.get(Reflect.get(router.routesById, "/posts/$postId").options, "component");
        const preload = Reflect.get(Object(component), "preload");
        if (typeof preload !== "function") throw new Error("Missing component preload");
        await preload();
        if (!Reflect.get(globalThis, "componentLoaded")) throw new Error("Component did not load");
        await router.load();
        const parent = router.state.matches.find((match) => match.routeId === "/posts/$postId");
        if (parent?.loaderData !== "ONE" || router.state.matches.at(-1)?.routeId !== "/posts/$postId/details") throw new Error("Nested route or loader failed");
        const lazyRouter = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ["/lazy"] }) });
        await lazyRouter.load();
        if (!Reflect.get(globalThis, "lazyLoaded") || !Reflect.get(lazyRouter.routesById, "/lazy").options.component) throw new Error("Lazy route did not load");
      `;
      await Bun.write(entry, entrySource);
      const virtualEntry = join(root, "src/router.virtual.ts");
      await Bun.write(
        virtualEntry,
        entrySource.replace("./routeTree.gen", "virtual:tanstack-route-tree"),
      );
      const build = await buildProject({
        entrypoints: [virtualEntry],
        outdir: join(root, "dist"),
        root,
        target: "browser",
        pluginHost: host,
        splitting: true,
      });
      expect(build.success).toBe(true);
      const bundledEntry = build.outputs.find((output) => output.kind === "entry-point");
      expect(bundledEntry).toBeDefined();
      const preload = join(root, "browser-preload.js");
      await Bun.write(preload, "globalThis.window = { document: { addEventListener() {} } };");
      for (const file of [entry, bundledEntry!.path]) {
        const result = Bun.spawnSync({
          cmd: [
            process.execPath,
            "--no-install",
            "--no-env-file",
            "--conditions=browser",
            "--preload",
            preload,
            file,
          ],
          cwd: root,
        });
        expect(result.exitCode, result.stderr.toString()).toBe(0);
      }
      const check = Bun.spawnSync({
        cmd: [
          process.execPath,
          "--no-env-file",
          "check",
          "--no-script",
          "--noEmit",
          "--strict",
          "--skipLibCheck",
          "--target",
          "esnext",
          "--module",
          "esnext",
          "--moduleResolution",
          "bundler",
          entry,
        ],
        cwd: root,
      });
      expect(check.exitCode, check.stdout.toString() + check.stderr.toString()).toBe(0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  30_000,
);

test.each(["inline", "external JS", "external TS", "CSS modules"] as const)(
  "renders and typechecks a Vue SFC companion with %s blocks without a route wrapper",
  async (blocks) => {
    const root = await mkdtemp(join(import.meta.dir, ".forge-vue-sfc-"));
    const host = new ForgePluginHost();
    host.register(tanstackRouterPlugin);
    try {
      await Bun.write(join(root, "package.json"), '{"type":"module"}');
      await Bun.write(join(root, "tsr.config.json"), '{"target":"vue","forgeRouteTypes":true}');
      await Bun.write(
        join(root, "src/routes/__root.ts"),
        'import { createRootRoute } from "@tanstack/vue-router"; export const Route = createRootRoute();',
      );
      const component = join(root, "src/routes/index.component.vue");
      const modules = blocks === "CSS modules";
      const external = blocks === "external JS" || blocks === "external TS";
      const template = `<button${modules ? ' :class="[$style.action, named.action]" :data-module="moduleClass"' : ""} @click="count++"><Label /> {{ count }}</button>`;
      const css = "button { color: rgb(12, 34, 56); }";
      if (external) {
        const ts = blocks === "external TS";
        const extension = ts ? "ts" : "js";
        await Bun.write(
          component,
          `<script ${ts ? 'lang="ts" ' : ""}src="../logic/counter.${extension}"></script>\n` +
            '<template src="../markup/counter.html"></template>\n' +
            '<style src="../styles/plain.css"></style>\n' +
            '<style scoped src="../styles/counter.css"></style>',
        );
        await Bun.write(
          join(root, `src/logic/counter.${extension}`),
          'import { defineComponent, ref } from "vue";\n' +
            'import Label from "./Label.vue";\nimport { initial } from "./initial";\n' +
            `export default defineComponent({ components: { Label }, setup: () => ({ count: ref${ts ? "<number>" : ""}(initial) }) });`,
        );
        await Bun.write(join(root, "src/logic/Label.vue"), "<template>SFC count:</template>");
        await Bun.write(join(root, "src/logic/initial.ts"), "export const initial = 2;");
        await Bun.write(
          join(root, "src/markup/counter.html"),
          `${template}<img src="./marker.svg" alt="">`,
        );
        await Bun.write(
          join(root, "src/markup/marker.svg"),
          '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><path d="M0 0h2v2H0z"/></svg>',
        );
        await Bun.write(join(root, "src/styles/plain.css"), "#app button { min-width: 123px; }");
        await Bun.write(join(root, "src/styles/counter.css"), css);
      } else {
        await Bun.write(
          component,
          `<script setup lang="ts">\nimport { ref${modules ? ", useCssModule" : ""} } from "vue";\n` +
            'import Label from "./Label.vue";\nimport { initial } from "../initial";\n' +
            (modules ? 'const moduleClass = useCssModule("named").action;\n' : "") +
            `const count = ref<number>(initial);\n</script>\n<template>${template}</template>\n` +
            (modules
              ? "<style scoped module>.action { color: rgb(12, 34, 56); }</style>\n" +
                '<style module="named" src="../styles/named.css"></style>'
              : `<style scoped>${css}</style>`),
        );
        await Bun.write(join(root, "src/routes/Label.vue"), "<template>SFC count:</template>");
        await Bun.write(join(root, "src/initial.ts"), "export const initial = 2;");
        if (modules)
          await Bun.write(join(root, "src/styles/named.css"), ".action { min-width: 123px; }");
      }
      await Bun.write(
        join(root, "src/vue.d.ts"),
        'declare module "*.vue" { const component: import("vue").DefineComponent; export default component; }',
      );
      const makeApp = `
      import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/vue-router";
      import { routeTree } from "./routeTree.gen";
      const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ["/"] }) });
      type RouteIds = keyof typeof router.routesById;
      const routeId: Extract<RouteIds, "/"> = "/";
      await router.load();
      if (router.state.matches.at(-1)?.routeId !== routeId) throw new Error("Missing index route");
    `;
      const entry = join(root, "src/client.ts");
      await Bun.write(
        entry,
        `import { createApp } from "vue";\n${makeApp}\ncreateApp(RouterProvider, { router }).mount("#app");`,
      );
      const resolved = await host.runResolve({
        id: "virtual:tanstack-route-tree",
        importer: entry,
      });
      const source = await host.runLoad(resolved!.id);
      expect(source).toContain('index.component.vue"), "default"');
      expect(source).toContain('export const forgeRoutes = ["/"]');
      const check = Bun.spawnSync({
        cmd: [
          process.execPath,
          "--no-env-file",
          "check",
          "--no-script",
          "--noEmit",
          "--strict",
          "--skipLibCheck",
          "--target",
          "esnext",
          "--module",
          "esnext",
          "--moduleResolution",
          "bundler",
          entry,
          join(root, "src/vue.d.ts"),
        ],
        cwd: root,
      });
      expect(check.exitCode, check.stdout.toString() + check.stderr.toString()).toBe(0);
      const outdir = join(root, "dist");
      const build = await buildProject({
        entrypoints: [entry],
        outdir,
        root,
        target: "browser",
        pluginHost: host,
        splitting: true,
      });
      expect(build.success, build.logs.map(String).join("\n")).toBe(true);
      const outputUrl = (path: string) => `/${relative(outdir, path).replaceAll("\\", "/")}`;
      const client = build.outputs.find((output) => output.kind === "entry-point")!;
      const assets = new Map(build.outputs.map((output) => [outputUrl(output.path), output]));
      using server = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        fetch(request) {
          const path = new URL(request.url).pathname;
          const asset = assets.get(path);
          if (asset) return new Response(asset);
          if (path === "/") {
            return new Response(
              `<div id="app"></div><script type="module" src="${outputUrl(client.path)}"></script>`,
              {
                headers: { "content-type": "text/html" },
              },
            );
          }
          return new Response(null, { status: 404 });
        },
      });
      await using browser = new Bun.WebView({ backend: "chrome" });
      await browser.navigate(server.url.href);
      const button = "#app button";
      await browser.click(button);
      expect(
        await browser.evaluate(`document.querySelector(${JSON.stringify(button)}).textContent`),
      ).toBe("SFC count: 3");
      expect(
        await browser.evaluate(
          `getComputedStyle(document.querySelector(${JSON.stringify(button)})).color`,
        ),
      ).toBe("rgb(12, 34, 56)");
      if (external) {
        expect(
          await browser.evaluate(
            'document.querySelector("#app img").decode().then(() => document.querySelector("#app img").naturalWidth)',
          ),
        ).toBe(2);
      }
      if (external || modules) {
        expect(
          await browser.evaluate(
            `getComputedStyle(document.querySelector(${JSON.stringify(button)})).minWidth`,
          ),
        ).toBe("123px");
      }

      const ssrEntry = join(root, "src/ssr.ts");
      await Bun.write(
        ssrEntry,
        `
      import { createSSRApp } from "vue";
      import { renderToString } from "vue/server-renderer";
      ${makeApp}
      console.log(await renderToString(createSSRApp(RouterProvider, { router })));
    `,
      );
      const ssrBuild = await buildProject({
        entrypoints: [ssrEntry],
        outdir: join(root, "ssr"),
        root,
        target: "bun",
        pluginHost: host,
      });
      expect(ssrBuild.success, ssrBuild.logs.map(String).join("\n")).toBe(true);
      const ssr = Bun.spawnSync({
        cmd: [
          process.execPath,
          "--no-env-file",
          ssrBuild.outputs.find((output) => output.kind === "entry-point")!.path,
        ],
        cwd: root,
      });
      expect(ssr.exitCode, ssr.stderr.toString()).toBe(0);
      const markup = ssr.stdout.toString().match(/<button ([^>]+)>SFC count: 2<\/button>/)?.[1];
      const scope = markup?.match(/\b(data-v-[\da-f]+)\b/)?.[1];
      expect(scope).toBeDefined();
      if (external) expect(ssr.stdout.toString()).toContain("<img ");
      if (modules) {
        const classes = markup?.match(/\bclass="([^"]+)"/)?.[1];
        const classNames = classes?.split(" ") ?? [];
        expect(new Set(classNames).size).toBe(2);
        expect(classNames).not.toContain("action");
        expect(markup).toContain(`data-module="${classNames[1]}"`);
        expect(
          await browser.evaluate(`document.querySelector(${JSON.stringify(button)}).className`),
        ).toBe(classes);
        expect(
          await browser.evaluate(
            `document.querySelector(${JSON.stringify(button)}).dataset.module`,
          ),
        ).toBe(classNames[1]);
      }
      expect(
        await browser.evaluate(
          `document.querySelector(${JSON.stringify(button)}).hasAttribute(${JSON.stringify(scope)})`,
        ),
      ).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  30_000,
);

test("admits only canonical app-local Vue src files and preserves the Start guard", async () => {
  const fixture = await mkdtemp(join(import.meta.dir, ".forge-vue-src-"));
  const root = join(fixture, "app");
  const component = join(root, "src/Page.vue");
  try {
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(join(root, "blocks/view.html"), "<p>First</p>");
    await Bun.write(join(fixture, "outside/view.html"), "<p>Outside fixture marker</p>");
    await symlink(join(fixture, "outside"), join(root, "linked"), "junction");
    await symlink(join(root, "blocks"), join(root, "local"), "junction");
    await Bun.write(component, '<template src="../local/view.html"></template>');
    expect(await compileVueSfc(root, component)).toContain("First");
    const changed = Promise.withResolvers<string>();
    const watcher = new ForgeDevServer({
      config: { server: { port: 0 } },
      root,
      async onChange(paths) {
        if (paths.includes("blocks/view.html")) {
          await compileVueSfc(root, component).then(changed.resolve, changed.reject);
        }
        return { type: "update", paths };
      },
    });
    await watcher.start();
    const timeout = setTimeout(
      () => changed.reject(new Error("External Vue template change was not observed")),
      3_000,
    );
    try {
      await Bun.write(join(root, "blocks/view.html"), "<p>Second</p>");
      const rebuilt = await changed.promise;
      expect(rebuilt).toContain("Second");
      expect(rebuilt).not.toContain("First");
    } finally {
      clearTimeout(timeout);
      await watcher.stop(true);
    }
    await expect(compileVueSfc(root, component, () => {})).rejects.toThrow(
      "not supported in TanStack Start",
    );

    for (const [source, message] of [
      ['<template src="../../outside/view.html"></template>', "outside app source"],
      ['<template src="../linked/view.html"></template>', "resolved outside app source"],
      [
        '<template src="https://example.invalid/view.html"></template>',
        "relative app-local SFC src",
      ],
      ['<template src="/view.html"></template>', "relative app-local SFC src"],
      ["<script src></script>", "relative app-local SFC src"],
      [
        '<template src="../blocks/missing.html"></template>',
        'could not load SFC src "../blocks/missing.html"',
      ],
      ['<script src="../blocks/view.html"></script>', "expected a .js or .ts file"],
      ['<script setup src="../blocks/setup.js"></script>', 'cannot use the "src" attribute'],
      [
        '<template><p /></template><style module src="../blocks/style.css"></style>',
        'could not load SFC src "../blocks/style.css"',
      ],
    ] as const) {
      await Bun.write(component, source);
      await expect(compileVueSfc(root, component)).rejects.toThrow(message);
    }
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

test("defaults to React and rejects unknown generator targets", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".forge-target-"));
  const host = new ForgePluginHost();
  host.register(tanstackRouterPlugin);
  try {
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(join(root, "tsr.config.json"), '{"forgeRouteTypes":true}');
    await Bun.write(join(root, "src/routes/__root.ts"), "export const Route = {}; ");
    await Bun.write(join(root, "src/routes/index.loader.ts"), "export const loader = () => null;");
    const resolved = await host.runResolve({
      id: "virtual:tanstack-route-tree",
      importer: join(root, "src/router.ts"),
    });
    expect(await host.runLoad(resolved!.id)).toContain('from "@tanstack/react-router"');
    expect(await Bun.file(join(root, "src/routeTree.gen.ts")).text()).toContain(
      'declare module "@tanstack/react-router"',
    );
    await Bun.write(join(root, "tsr.config.json"), '{"target":"svelte"}');
    await expect(host.runLoad(resolved!.id)).rejects.toThrow(
      "expected target to be react, solid, or vue",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
