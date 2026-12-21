import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";

import { buildProject } from "../../src/build/bundler.ts";
import { ForgePluginHost } from "../../src/core/plugin-host.ts";
import { tanstackRouterPlugin } from "../../src/plugins/tanstack-router.ts";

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
