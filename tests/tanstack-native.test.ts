import { expect, test } from "bun:test";
import { mkdtemp, rename, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildProject } from "../src/build/bundler.ts";
import { ForgePluginHost } from "../src/core/plugin-host.ts";
import { tanstackStartPlugin } from "../src/plugins/tanstack-start.ts";
import { tanstackRouterPlugin } from "../src/plugins/tanstack-router.ts";

async function buildMetadata(root: string, pluginHost: ForgePluginHost) {
  const result = await buildProject({
    entrypoints: [join(root, "src/entry.ts")],
    outdir: join(root, "dist"),
    root,
    pluginHost,
    write: false,
  });
  expect(result.success).toBe(true);
  expect(result.outputs).toHaveLength(1);
  const code = await result.outputs[0]!.text();
  const { forgePlugin, forgeRoutes } = await import(
    `data:text/javascript,${encodeURIComponent(code)}`
  );
  return { forgePlugin, forgeRoutes };
}

test("links file route exports into a nested TanStack Router tree", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-tanstack-router-"));
  const pluginHost = new ForgePluginHost();
  pluginHost.register(tanstackRouterPlugin);
  try {
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(
      join(root, "src/entry.ts"),
      'export { routeTree } from "virtual:tanstack-route-tree";',
    );
    await Bun.write(
      join(root, "src/route-contract.ts"),
      `export function route(name) {
      return { name, update(options) { this.options = options; return this; },
        lazy(load) { this.loadLazy = load; return this; },
        _addFileChildren(children) { this.children = Object.values(children); return this; } };
    }`,
    );
    for (const [file, name] of [
      ["__root", "root"],
      ["index", "home"],
      ["posts.route", "posts"],
      ["posts.index", "posts-index"],
      ["posts.$postId", "post"],
      ["posts.$postId.{-$tab}", "post-tab"],
      ["posts.$postId.{-$tab}.asset-{$asset}-preview", "post-asset"],
    ]) {
      await Bun.write(
        join(root, `src/routes/${file}.ts`),
        `import { route } from "../route-contract"; export const Route = route(${JSON.stringify(name)});`,
      );
    }
    await Bun.write(
      join(root, "src/routes/posts.$postId.lazy.ts"),
      'export const Route = { name: "post-details" };',
    );
    await Bun.write(
      join(root, "src/routes/posts.$postId.{-$tab}.lazy.ts"),
      'export const Route = { name: "tab-details" };',
    );
    const result = await buildProject({
      entrypoints: [join(root, "src/entry.ts")],
      outdir: join(root, "dist"),
      root,
      pluginHost,
      write: false,
    });
    const { routeTree } = await import(
      `data:text/javascript,${encodeURIComponent(await result.outputs[0]!.text())}`
    );
    expect(routeTree.children.map((route: { name: string }) => route.name)).toEqual([
      "home",
      "posts",
    ]);
    const posts = routeTree.children[1];
    expect(posts.options.path).toBe("/posts");
    expect(
      posts.children.map((route: { options: { path: string } }) => route.options.path),
    ).toEqual(["/", "/$postId"]);
    expect(posts.children[0].options.getParentRoute()).toBe(posts);
    expect(await posts.children[1].loadLazy()).toEqual({ name: "post-details" });
    const [tab] = posts.children[1].children;
    expect(tab.options).toMatchObject({ id: "/{-$tab}", path: "/{-$tab}" });
    expect(tab.options.getParentRoute()).toBe(posts.children[1]);
    expect(await tab.loadLazy()).toEqual({ name: "tab-details" });
    expect(tab.children[0].options).toMatchObject({
      id: "/asset-{$asset}-preview",
      path: "/asset-{$asset}-preview",
    });
    expect(tab.children[0].options.getParentRoute()).toBe(tab);
    const rootLazy = join(root, "src/routes/__root.lazy.ts");
    await Bun.write(rootLazy, "export const Route = {};");
    const virtual = await pluginHost.runResolve({
      id: "virtual:tanstack-route-tree",
      importer: join(root, "src/entry.ts"),
    });
    expect(virtual).not.toBeNull();
    await expect(pluginHost.runLoad(virtual!.id)).rejects.toThrow(
      "unsupported route file convention: src/routes/__root.lazy.ts",
    );
    await rm(rootLazy);
    await Bun.write(join(root, "src/routes/_layout.child.ts"), "export const Route = {};");
    await expect(
      buildProject({
        entrypoints: [join(root, "src/entry.ts")],
        outdir: join(root, "dist"),
        root,
        pluginHost,
        write: false,
      }),
    ).rejects.toThrow();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("keeps route groups and non-nested suffixes in IDs but not URL paths", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-tanstack-naming-"));
  const pluginHost = new ForgePluginHost();
  pluginHost.register(tanstackRouterPlugin);
  try {
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    const entry = join(root, "src/entry.ts");
    await Bun.write(entry, 'export { routeTree, forgeRoutes } from "virtual:tanstack-route-tree";');
    for (const file of [
      "__root",
      "(marketing)/index",
      "(marketing)/(public)/about",
      "posts",
      "posts.$postId",
      "posts.(editor).new",
      "posts_.$postId.edit",
      "posts_.$postId.edit.history",
    ]) {
      await Bun.write(
        join(root, `src/routes/${file}.ts`),
        `export const Route = {
          update(options) { this.options = options; return this; },
          _addFileChildren(children) { this.children = Object.values(children); return this; },
        };`,
      );
    }
    const result = await buildProject({
      entrypoints: [entry],
      outdir: join(root, "dist"),
      root,
      pluginHost,
      write: false,
    });
    expect(result.success).toBe(true);
    const { routeTree, forgeRoutes } = await import(
      `data:text/javascript,${encodeURIComponent(await result.outputs[0]!.text())}`
    );
    const [home, about, posts, edit] = routeTree.children;
    expect(about.options).toMatchObject({ id: "/(marketing)/(public)/about", path: "/about" });
    expect(home.options).toMatchObject({ id: "/(marketing)/", path: "/" });
    expect(about.options.getParentRoute()).toBe(routeTree);
    const [post, createPost] = posts.children;
    expect(createPost.options).toMatchObject({ id: "/(editor)/new", path: "/new" });
    expect(createPost.options.getParentRoute()).toBe(posts);
    expect(post.options.path).toBe("/$postId");
    expect(edit.options).toMatchObject({ id: "/posts_/$postId/edit", path: "/posts/$postId/edit" });
    expect(edit.options.getParentRoute()).toBe(routeTree);
    expect(edit.children[0].options).toMatchObject({ id: "/history", path: "/history" });
    expect(edit.children[0].options.getParentRoute()).toBe(edit);
    expect(forgeRoutes).toContain("/posts_/$postId/edit/history");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("reports leaf URL collisions across route IDs without rejecting branch indexes", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-tanstack-collision-"));
  const pluginHost = new ForgePluginHost();
  pluginHost.register(tanstackRouterPlugin);
  try {
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    for (const file of [
      "__root",
      "posts",
      "posts.index",
      "(staff)/_auth",
      "(staff)/_auth.posts.edit",
    ]) {
      await Bun.write(join(root, `src/routes/${file}.ts`), "export const Route = {};");
    }
    const virtual = await pluginHost.runResolve({
      id: "virtual:tanstack-route-tree",
      importer: join(root, "src/entry.ts"),
    });
    expect(virtual).not.toBeNull();
    expect(await pluginHost.runLoad(virtual!.id)).toContain('"/posts/"');

    await Bun.write(join(root, "src/routes/posts_.edit.ts"), "export const Route = {};");
    await expect(pluginHost.runLoad(virtual!.id)).rejects.toThrow(
      "duplicate leaf URL /posts/edit: src/routes/(staff)/_auth.posts.edit.ts and src/routes/posts_.edit.ts",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test.each(["loader", "component", "errorComponent", "pendingComponent", "notFoundComponent"])(
  "synthesizes bases and rejects duplicate TanStack Router %s pieces",
  async (piece) => {
    const root = await mkdtemp(join(tmpdir(), "forge-tanstack-pieces-"));
    const pluginHost = new ForgePluginHost();
    pluginHost.register(tanstackRouterPlugin);
    try {
      await Bun.write(join(root, "package.json"), '{"type":"module"}');
      await Bun.write(join(root, "src/routes/__root.ts"), "export const Route = {};");
      const source = `export const ${piece} = () => {};`;
      await Bun.write(join(root, `src/routes/posts.${piece}.ts`), source);
      const virtual = await pluginHost.runResolve({
        id: "virtual:tanstack-route-tree",
        importer: join(root, "src/entry.ts"),
      });
      const generated = await pluginHost.runLoad(virtual!.id);
      expect(generated).toContain('createFileRoute("/posts")({})');
      expect(generated).toContain(`src/routes/posts.${piece}.ts`);

      await Bun.write(join(root, "src/routes/posts.ts"), "export const Route = {};");
      await Bun.write(join(root, `src/routes/posts.${piece}.js`), source);
      await expect(pluginHost.runLoad(virtual!.id)).rejects.toThrow(
        `duplicate route /posts: src/routes/posts.${piece}.js and src/routes/posts.${piece}.ts`,
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

test("uses the package's configured TanStack Router directory and tokens", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-tanstack-config-"));
  const pluginHost = new ForgePluginHost();
  pluginHost.register(tanstackRouterPlugin);
  try {
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(join(root, "src/entry.ts"), 'export * from "virtual:tanstack-route-tree";');
    const config = {
      routesDirectory: "app/pages",
      indexToken: { regex: "^(home|default)$", flags: "i" },
      routeToken: "layout+",
    };
    const configPath = join(root, "tsr.config.json");
    await Bun.write(configPath, JSON.stringify(config));
    await Bun.write(join(root, "src/routes/ignored.ts"), 'throw new Error("wrong directory");');
    const route = `export const Route = {
      update() { return this; },
      lazy() { return this; },
      _addFileChildren() { return this; },
    };`;
    for (const file of [
      "__root",
      "HOME",
      "index",
      "posts/layout+",
      "posts.default",
      "posts.route",
      "posts.layout+.lazy",
    ]) {
      await Bun.write(join(root, `app/pages/${file}.ts`), route);
    }
    expect(await buildMetadata(root, pluginHost)).toEqual({
      forgePlugin: "tanstack-router",
      forgeRoutes: ["/", "/index", "/posts", "/posts/", "/posts/route"],
    });
    await Bun.write(
      configPath,
      JSON.stringify({ ...config, routesDirectory: join(root, "app/other") }),
    );
    await Bun.write(join(root, "app/other/__root.ts"), route);
    await Bun.write(join(root, "app/other/health.ts"), route);
    expect((await buildMetadata(root, pluginHost)).forgeRoutes).toEqual(["/health"]);
    await Bun.write(configPath, JSON.stringify({ ...config, routesDirectory: "app/missing" }));
    const virtual = await pluginHost.runResolve({
      id: "virtual:tanstack-route-tree",
      importer: join(root, "src/entry.ts"),
    });
    expect(virtual).not.toBeNull();
    await expect(pluginHost.runLoad(virtual!.id)).rejects.toThrow(
      "TanStack Router: expected app/missing/__root to export Route",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("applies TanStack Router filename filters before parsing route IDs and companions", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-tanstack-filename-filters-"));
  const pluginHost = new ForgePluginHost();
  pluginHost.register(tanstackRouterPlugin);
  try {
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(join(root, "src/entry.ts"), 'export * from "virtual:tanstack-route-tree";');
    const configPath = join(root, "tsr.config.json");
    const config = {
      routeFilePrefix: "r-",
      routeFileIgnorePrefix: "r-skip",
      routeFileIgnorePattern: String.raw`\.test(?:\.lazy)?\.ts$|^r-private$`,
    };
    await Bun.write(configPath, JSON.stringify(config));
    const route = `export const Route = {
      update() { return this; },
      lazy() { return this; },
      _addFileChildren() { return this; },
    };`;
    for (const file of [
      "r-__root.ts",
      "r-index.ts",
      "r-posts/r-route.ts",
      "r-posts/r-detail.ts",
      "r-posts/r-detail.lazy.ts",
      "r-posts/r-extra-r-page.ts",
      "r-posts/plain.ts",
      "plain/r-hidden.ts",
      "r-skip-file.ts",
      "r-skip-dir/r-hidden.ts",
      "r-private/r-hidden.ts",
      "r-first.test.ts",
      "r-second.test.ts",
      "r-orphan.test.lazy.ts",
    ]) {
      await Bun.write(join(root, "src/routes", file), route);
    }
    expect((await buildMetadata(root, pluginHost)).forgeRoutes).toEqual([
      "/",
      "/posts",
      "/posts/detail",
      "/posts/extra-page",
    ]);

    await Bun.write(join(root, "src/routes/__root.ts"), route);
    await Bun.write(join(root, "src/routes/plain.ts"), route);
    await Bun.write(join(root, "src/routes/-draft.ts"), route);
    await Bun.write(join(root, "src/routes/.hidden.ts"), route);
    const routeFileIgnorePattern = "^r-|^plain$";
    await Bun.write(configPath, JSON.stringify({ routeFileIgnorePattern }));
    expect((await buildMetadata(root, pluginHost)).forgeRoutes).toEqual(["/plain"]);
    await Bun.write(
      configPath,
      JSON.stringify({ routeFileIgnorePattern, routeFileIgnorePrefix: "" }),
    );
    expect((await buildMetadata(root, pluginHost)).forgeRoutes).toEqual(["/-draft", "/plain"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("discovers standalone TanStack Router configs in precedence order and refreshes on rebuild", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-tanstack-standalone-config-"));
  const pluginHost = new ForgePluginHost();
  pluginHost.register(tanstackRouterPlugin);
  try {
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    const entry = join(root, "src/entry.ts");
    await Bun.write(entry, 'export * from "virtual:tanstack-route-tree";');
    const route = `export const Route = {
      update() { return this; },
      _addFileChildren() { return this; },
    };`;
    for (const name of ["default", "json", "typescript", "updated", "javascript"]) {
      const directory = name === "default" ? "src/routes" : `pages/${name}`;
      await Bun.write(join(root, directory, "__root.ts"), route);
      await Bun.write(join(root, directory, `${name}.ts`), route);
    }
    const json = join(root, "tsr.config.json");
    const ts = join(root, "tsr.config.ts");
    const js = join(root, "tsr.config.js");
    const helper = join(root, "directory.ts");
    await Bun.write(json, '{"routesDirectory":"pages/json"}');
    await Bun.write(ts, 'throw new Error("JSON must win");');
    await Bun.write(js, 'export default { routesDirectory: "pages/javascript" };');
    expect((await buildMetadata(root, pluginHost)).forgeRoutes).toEqual(["/json"]);

    await rm(json);
    await Bun.write(helper, 'export const directory: string = "pages/typescript";');
    await Bun.write(
      ts,
      'import { directory } from "./directory.ts"; export default { routesDirectory: directory };',
    );
    expect((await buildMetadata(root, pluginHost)).forgeRoutes).toEqual(["/typescript"]);
    await Bun.write(helper, 'export const directory: string = "pages/updated";');
    expect((await buildMetadata(root, pluginHost)).forgeRoutes).toEqual(["/updated"]);

    await Bun.write(ts, "export const unrelated = {};");
    const virtual = await pluginHost.runResolve({
      id: "virtual:tanstack-route-tree",
      importer: entry,
    });
    await expect(pluginHost.runLoad(virtual!.id)).rejects.toThrow(
      "expected a default export in tsr.config.ts",
    );
    await rm(ts);
    expect((await buildMetadata(root, pluginHost)).forgeRoutes).toEqual(["/javascript"]);
    await rm(js);
    expect((await buildMetadata(root, pluginHost)).forgeRoutes).toEqual(["/default"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("links inline TanStack virtual routes using declared paths and parents", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-tanstack-virtual-"));
  const pluginHost = new ForgePluginHost();
  pluginHost.register(tanstackRouterPlugin);
  try {
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    const entry = join(root, "src/entry.ts");
    await Bun.write(entry, 'export { routeTree, forgeRoutes } from "./routeTree.gen";');
    const configPath = join(root, "tsr.config.json");
    const config = {
      routesDirectory: "app/pages",
      forgeRouteTypes: true,
      virtualRouteConfig: {
        type: "root",
        file: "shell.ts",
        children: [
          { type: "route", path: "/account/help", file: "legacy/help.ts" },
          {
            type: "route",
            path: "/account",
            file: "account-view.ts",
            children: [
              { type: "index", file: "welcome.ts" },
              {
                type: "layout",
                id: "signed-in",
                file: "auth-guard.ts",
                children: [{ type: "route", path: "_details_/$id", file: "record.ts" }],
              },
            ],
          },
        ],
      },
    };
    await Bun.write(configPath, JSON.stringify(config));
    for (const file of [
      "shell",
      "legacy/help",
      "account-view",
      "welcome",
      "auth-guard",
      "record",
    ]) {
      await Bun.write(
        join(root, `app/pages/${file}.ts`),
        `export const Route = {
          name: ${JSON.stringify(file)},
          update(options) { this.options = options; return this; },
          _addFileChildren(children) { this.children = Object.values(children); return this; },
        };`,
      );
    }
    await Bun.write(join(root, "app/pages/unlisted.ts"), 'throw new Error("unlisted");');
    const result = await buildProject({
      entrypoints: [entry],
      outdir: join(root, "dist"),
      root,
      pluginHost,
      write: false,
    });
    expect(result.success).toBe(true);
    const { routeTree, forgeRoutes } = await import(
      `data:text/javascript,${encodeURIComponent(await result.outputs[0]!.text())}`
    );
    expect(forgeRoutes).toEqual([
      "/account",
      "/account/",
      "/account/_signed-in",
      "/account/_signed-in/_details_/$id",
      "/account/help",
    ]);
    expect(routeTree.name).toBe("shell");
    const [account, help] = routeTree.children;
    expect(help.name).toBe("legacy/help");
    expect(help.options.getParentRoute()).toBe(routeTree);
    expect(help.options.path).toBe("/account/help");
    const [welcome, layout] = account.children;
    expect(welcome.options.path).toBe("/");
    expect(layout.options).toMatchObject({ id: "/_signed-in" });
    expect(layout.options.path).toBeUndefined();
    expect(layout.children[0].options.path).toBe("/_details_/$id");
    expect(layout.children[0].options.getParentRoute()).toBe(layout);
    const generated = await Bun.file(join(root, "src/routeTree.gen.ts")).text();
    expect(generated).toContain('from "../app/pages/record"');
    expect(generated).toContain('fullPath: "/account/_details_/$id"');

    const [helpConfig] = config.virtualRouteConfig.children;
    helpConfig!.path = "/support";
    await Bun.write(configPath, JSON.stringify(config));
    expect((await buildMetadata(root, pluginHost)).forgeRoutes).toContain("/support");
    expect(await Bun.file(join(root, "src/routeTree.gen.ts")).text()).not.toContain(
      '"/account/help"',
    );

    const virtual = await pluginHost.runResolve({
      id: "virtual:tanstack-route-tree",
      importer: entry,
    });
    expect(virtual).not.toBeNull();
    helpConfig!.path = "/account";
    await Bun.write(configPath, JSON.stringify(config));
    await expect(pluginHost.runLoad(virtual!.id)).rejects.toThrow("duplicate route /account:");
    await Bun.write(configPath, '{"virtualRouteConfig":"./routes.ts"}');
    await expect(pluginHost.runLoad(virtual!.id)).rejects.toThrow(
      "could not load virtualRouteConfig module ./routes.ts",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("refreshes a TanStack virtual route module and its imports on rebuild", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-tanstack-module-"));
  const pluginHost = new ForgePluginHost();
  pluginHost.register(tanstackRouterPlugin);
  try {
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(join(root, "src/entry.ts"), 'export * from "virtual:tanstack-route-tree";');
    const configPath = join(root, "tsr.config.json");
    await Bun.write(
      configPath,
      '{"forgeRouteTypes":true,"virtualRouteConfig":"./config/virtual routes.ts"}',
    );
    const route = `export const Route = {
      update() { return this; },
      _addFileChildren() { return this; },
    };`;
    await Bun.write(join(root, "src/routes/shell.ts"), route);
    await Bun.write(join(root, "src/routes/page.ts"), route);
    const configModule = join(root, "config/virtual routes.ts");
    const helper = join(root, "config/path.ts");
    await Bun.write(helper, 'export const path: string = "/first";');
    const moduleSource = (file: string) => `
      import { path } from "./path.ts";
      export default { type: "root", file: ${JSON.stringify(file)},
        children: [{ type: "route", path, file: "page.ts" }] };
    `;
    await Bun.write(configModule, moduleSource("shell.ts"));
    expect((await buildMetadata(root, pluginHost)).forgeRoutes).toEqual(["/first"]);
    await Bun.write(helper, 'export const path: string = "/other";');
    expect((await buildMetadata(root, pluginHost)).forgeRoutes).toEqual(["/other"]);
    expect(await Bun.file(join(root, "src/routeTree.gen.ts")).text()).not.toContain('"/first"');

    const virtual = await pluginHost.runResolve({
      id: "virtual:tanstack-route-tree",
      importer: join(root, "src/entry.ts"),
    });
    await Bun.write(configModule, 'export default { type: "route" };');
    await expect(pluginHost.runLoad(virtual!.id)).rejects.toThrow(
      'expected a node with type "root" in virtualRouteConfig (./config/virtual routes.ts)',
    );

    const jsModule = join(root, "config/routes.js");
    await Bun.write(configPath, '{"virtualRouteConfig":"config/routes.js"}');
    await Bun.write(
      jsModule,
      moduleSource("shell.ts").replace("export default", "export const routes =") +
        '\nexport default null; console.log("project config log");',
    );
    expect((await buildMetadata(root, pluginHost)).forgeRoutes).toEqual(["/other"]);
    await Bun.write(jsModule, "export const unrelated = {};");
    await expect(pluginHost.runLoad(virtual!.id)).rejects.toThrow(
      "expected a routes or default export in virtualRouteConfig (config/routes.js)",
    );
    await Bun.write(jsModule, 'throw new Error("broken config");');
    await expect(pluginHost.runLoad(virtual!.id)).rejects.toThrow(
      "could not load virtualRouteConfig module config/routes.js",
    );
    for (const specifier of ["../routes.ts", jsModule, "@scope/routes", "node_modules/routes.js"]) {
      await Bun.write(configPath, JSON.stringify({ virtualRouteConfig: specifier }));
      await expect(pluginHost.runLoad(virtual!.id)).rejects.toThrow(
        "expected a project-relative TS/JS file for virtualRouteConfig",
      );
    }
    const outside = await mkdtemp(join(tmpdir(), "forge-tanstack-outside-"));
    try {
      await Bun.write(
        join(outside, "routes.ts"),
        'export default { type: "root", file: "shell.ts" };',
      );
      await symlink(outside, join(root, "linked"), "junction");
      await Bun.write(configPath, '{"virtualRouteConfig":"linked/routes.ts"}');
      await expect(pluginHost.runLoad(virtual!.id)).rejects.toThrow(
        "expected a project-relative TS/JS file for virtualRouteConfig",
      );
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects conflicting inline TanStack physical mounts", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-tanstack-mount-conflict-"));
  const pluginHost = new ForgePluginHost();
  pluginHost.register(tanstackRouterPlugin);
  try {
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(join(root, "src/routes/legacy/item.ts"), "export const Route = {};");
    const configPath = join(root, "tsr.config.json");
    const mount = (pathPrefix: string, directory = "legacy") => ({
      type: "physical",
      pathPrefix,
      directory,
    });
    const configure = (children: unknown[]) =>
      Bun.write(
        configPath,
        JSON.stringify({
          virtualRouteConfig: { type: "root", file: "shell.ts", children },
        }),
      );
    const virtual = await pluginHost.runResolve({
      id: "virtual:tanstack-route-tree",
      importer: join(root, "src/entry.ts"),
    });
    await configure([mount("/docs"), { type: "route", path: "/docs/item", file: "other.ts" }]);
    await expect(pluginHost.runLoad(virtual!.id)).rejects.toThrow("duplicate route /docs/item:");
    await configure([mount("/docs"), mount("/other")]);
    await expect(pluginHost.runLoad(virtual!.id)).rejects.toThrow(
      "route file src/routes/legacy/item.ts is shared by /docs/item and /other/item",
    );
    await configure([mount("", "missing")]);
    await expect(pluginHost.runLoad(virtual!.id)).rejects.toThrow(
      "physical subtree directory does not exist: missing",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("opts in to generating a React route tree from the native Router build", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-tanstack-types-"));
  const pluginHost = new ForgePluginHost();
  pluginHost.register(tanstackRouterPlugin);
  try {
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(join(root, "src/entry.ts"), 'export * from "virtual:tanstack-route-tree";');
    const configPath = join(root, "tsr.config.json");
    const generated = Bun.file(join(root, "src/routeTree.gen.ts"));
    const route = `export const Route = {
      update() { return this; },
      _addFileChildren() { return this; },
    };`;
    for (const file of ["__root", "_layout", "_layout.posts", "_layout.posts.$postId"]) {
      await Bun.write(join(root, `src/routes/${file}.ts`), route);
    }
    const routes = ["/_layout", "/_layout/posts", "/_layout/posts/$postId"];
    expect((await buildMetadata(root, pluginHost)).forgeRoutes).toEqual(routes);
    expect(await generated.exists()).toBe(false);

    await Bun.write(configPath, '{"forgeRouteTypes":true}');
    expect((await buildMetadata(root, pluginHost)).forgeRoutes).toEqual(routes);
    const source = await generated.text();
    expect(source).toContain('from "./routes/_layout.posts.$postId"');
    expect(source).toContain('declare module "@tanstack/react-router"');
    expect(source).toContain('"/_layout/posts/$postId": {');
    expect(source).toContain('fullPath: "/posts/$postId"');

    await Bun.write(join(root, "src/entry.ts"), 'export * from "./routeTree.gen";');
    await rm(join(root, "src/routeTree.gen.ts"));
    expect((await buildMetadata(root, pluginHost)).forgeRoutes).toEqual(routes);
    expect(await generated.text()).toBe(source);
    await rename(
      join(root, "src/routes/_layout.posts.$postId.ts"),
      join(root, "src/routes/_layout.posts.$slug.ts"),
    );
    expect((await buildMetadata(root, pluginHost)).forgeRoutes).toEqual([
      "/_layout",
      "/_layout/posts",
      "/_layout/posts/$slug",
    ]);
    expect(await generated.text()).not.toContain("$postId");
    expect(await generated.text()).toContain('fullPath: "/posts/$slug"');

    await Bun.write(join(root, "src/routeTree.gen.ts"), "export const userTree = true;");
    const virtual = await pluginHost.runResolve({
      id: "./routeTree.gen.ts",
      importer: join(root, "src/entry.ts"),
    });
    await expect(pluginHost.runLoad(virtual!.id)).rejects.toThrow("refusing to overwrite");
    expect(await generated.text()).toBe("export const userTree = true;");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

const routerExample = join(import.meta.dir, "../examples/tanstack-router");
const hasReactRouter = await Bun.file(
  join(routerExample, "node_modules/@tanstack/react-router/package.json"),
).exists();

test.skipIf(!hasReactRouter)(
  "runs synthetic split-piece bases in physical and mounted routes",
  async () => {
    for (const mounted of [false, true]) {
      const root = await mkdtemp(join(routerExample, ".forge-piece-only-"));
      const pluginHost = new ForgePluginHost();
      pluginHost.register(tanstackRouterPlugin);
      try {
        const prefix = mounted ? "/mounted" : "";
        const directory = mounted ? "src/routes/legacy" : "src/routes";
        await Bun.write(join(root, "package.json"), '{"type":"module"}');
        await Bun.write(
          join(root, "tsr.config.json"),
          JSON.stringify({
            forgeRouteTypes: true,
            ...(mounted && {
              virtualRouteConfig: {
                type: "root",
                file: "__root.ts",
                children: [{ type: "physical", pathPrefix: prefix, directory: "legacy" }],
              },
            }),
          }),
        );
        await Bun.write(
          join(root, "src/routes/__root.ts"),
          'import { createRootRoute } from "@tanstack/react-router"; export const Route = createRootRoute();',
        );
        await Bun.write(
          join(root, directory, "posts.$postId.loader.ts"),
          "export const loader = ({ params }: { params: { postId: string } }) => params.postId.toUpperCase();",
        );
        await Bun.write(
          join(root, directory, "index.loader.ts"),
          'export const loader = () => "index";',
        );
        await Bun.write(
          join(root, directory, "combined.loader.ts"),
          'export const loader = () => "combined";',
        );
        await Bun.write(
          join(root, directory, "combined.component.ts"),
          "export const component = () => null;",
        );
        await Bun.write(
          join(root, directory, "posts.$postId.details.ts"),
          `import { createFileRoute } from "@tanstack/react-router";
          export const Route = createFileRoute(${JSON.stringify(`${prefix}/posts/$postId/details`)})({});`,
        );
        const componentPieces = [
          "component",
          "errorComponent",
          "pendingComponent",
          "notFoundComponent",
        ];
        for (const piece of componentPieces) {
          await Bun.write(
            join(root, directory, `${piece}.${piece}.tsx`),
            `Reflect.set(globalThis, ${JSON.stringify(piece)}, true);
            export const ${piece} = () => ${JSON.stringify(piece)};`,
          );
        }
        await Bun.write(
          join(root, directory, "lazy.lazy.ts"),
          `import { createLazyFileRoute } from "@tanstack/react-router";
          export const Route = createLazyFileRoute(${JSON.stringify(`${prefix}/lazy`)})({ component: () => null });`,
        );
        await Bun.write(
          join(root, directory, "real.ts"),
          `import { createFileRoute } from "@tanstack/react-router";
          export const Route = createFileRoute(${JSON.stringify(`${prefix}/real`)})({});`,
        );
        await Bun.write(
          join(root, directory, "real.loader.ts"),
          'export const loader = () => "real";',
        );
        const entry = join(root, "src/router.ts");
        const virtual = await pluginHost.runResolve({
          id: "virtual:tanstack-route-tree",
          importer: entry,
        });
        const generated = await pluginHost.runLoad(virtual!.id);
        expect(generated).toContain(
          `createFileRoute(${JSON.stringify(`${prefix}/posts/$postId`)})({})`,
        );
        expect(generated).not.toContain(`createFileRoute(${JSON.stringify(`${prefix}/real`)})({})`);
        const source = `
          import { createMemoryHistory, createRouter } from "@tanstack/react-router";
          import { routeTree, forgeRoutes } from "./routeTree.gen";
          const prefix = ${JSON.stringify(prefix)};
          const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [prefix + "/posts/one/details"] }) });
          declare module "@tanstack/react-router" { interface Register { router: typeof router } }
          const location = router.buildLocation({ to: ${JSON.stringify(`${prefix}/posts/$postId/details`)}, params: { postId: "one" } });
          if (location.pathname !== prefix + "/posts/one/details") throw new Error(location.pathname);
          await router.load();
          const parent = router.state.matches.find((match) => match.routeId === prefix + "/posts/$postId");
          if (parent?.loaderData !== "ONE") throw new Error("Synthetic loader did not run");
          for (const [path, expected] of [["/", "index"], ["/combined", "combined"]]) {
            const pathname = prefix && path === "/" ? prefix : prefix + path;
            const pieceRouter = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [pathname] }) });
            await pieceRouter.load();
            if (pieceRouter.state.matches.at(-1)?.loaderData !== expected) throw new Error("Loader failed for " + path + ": " + JSON.stringify(pieceRouter.state.matches));
            if (path === "/combined" && !Reflect.get(pieceRouter.routesById, prefix + path).options.component) {
              throw new Error("Combined component missing");
            }
          }
          for (const piece of ${JSON.stringify(componentPieces)}) {
            if (Reflect.get(globalThis, piece)) throw new Error(piece + " imported eagerly");
            const component = Reflect.get(Reflect.get(router.routesById, prefix + "/" + piece).options, piece);
            if (typeof component?.preload !== "function") throw new Error("Missing " + piece);
            await component.preload();
            if (!Reflect.get(globalThis, piece)) throw new Error(piece + " did not load");
          }
          const lazyRouter = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [prefix + "/lazy"] }) });
          await lazyRouter.load();
          if (!Reflect.get(lazyRouter.routesById, prefix + "/lazy").options.component) throw new Error("Lazy route did not load");
          if (!forgeRoutes.includes(prefix + "/real")) throw new Error("Missing real route");
        `;
        await Bun.write(entry, source);
        const virtualEntry = join(root, "src/router.virtual.ts");
        await Bun.write(
          virtualEntry,
          source.replace("./routeTree.gen", "virtual:tanstack-route-tree"),
        );
        const build = await buildProject({
          entrypoints: [virtualEntry],
          outdir: join(root, "dist"),
          root,
          pluginHost,
          splitting: true,
        });
        expect(build.success).toBe(true);
        const bundledEntry = build.outputs.find((output) => output.kind === "entry-point");
        expect(bundledEntry).toBeDefined();
        for (const file of [entry, bundledEntry!.path]) {
          const runtime = Bun.spawnSync({
            cmd: [process.execPath, "--no-install", file],
            cwd: root,
          });
          expect(runtime.exitCode, `${mounted ? "mounted" : "physical"}: ${runtime.stderr}`).toBe(
            0,
          );
        }
        const check = Bun.spawnSync({
          cmd: [
            process.execPath,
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
            "--jsx",
            "react-jsx",
            entry,
          ],
          cwd: root,
        });
        expect(check.exitCode, check.stdout.toString() + check.stderr.toString()).toBe(0);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    }
  },
  15_000,
);

test.skipIf(!hasReactRouter)(
  "runs and typechecks a native React lazy-only route with a child",
  async () => {
    const root = await mkdtemp(join(routerExample, ".forge-lazy-only-"));
    const pluginHost = new ForgePluginHost();
    pluginHost.register(tanstackRouterPlugin);
    try {
      await Bun.write(join(root, "package.json"), '{"type":"module"}');
      await Bun.write(join(root, "tsr.config.json"), '{"forgeRouteTypes":true}');
      await Bun.write(
        join(root, "src/routes/__root.ts"),
        'import { createRootRoute } from "@tanstack/react-router"; export const Route = createRootRoute();',
      );
      await Bun.write(
        join(root, "src/routes/posts.$postId.lazy.ts"),
        `import { createLazyFileRoute } from "@tanstack/react-router";
        Reflect.set(globalThis, "lazyOnlyLoaded", true);
        const component = () => Route.useParams().postId.toUpperCase();
        export const Route = createLazyFileRoute("/posts/$postId")({ component });`,
      );
      await Bun.write(
        join(root, "src/routes/posts.$postId.details.ts"),
        `import { createFileRoute } from "@tanstack/react-router";
        export const Route = createFileRoute("/posts/$postId/details")({
          loader: ({ params }) => params.postId.toUpperCase(),
        });`,
      );
      await Bun.write(
        join(root, "src/routes/-ignored.lazy.ts"),
        'throw new Error("Ignored lazy route imported");',
      );
      const source = `
        import { createMemoryHistory, createRouter } from "@tanstack/react-router";
        import { forgeRoutes, routeTree } from "./routeTree.gen";
        const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ["/posts/one/details"] }) });
        declare module "@tanstack/react-router" { interface Register { router: typeof router } }
        const location = router.buildLocation({ to: "/posts/$postId/details", params: { postId: "one" } });
        if (location.pathname !== "/posts/one/details") throw new Error(location.pathname);
        if (String(forgeRoutes) !== "/posts/$postId,/posts/$postId/details") throw new Error(String(forgeRoutes));
        if (Reflect.get(globalThis, "lazyOnlyLoaded")) throw new Error("Lazy route imported eagerly");
        await router.load();
        const [, parent, child] = router.state.matches;
        if (parent?.routeId !== "/posts/$postId" || child?.routeId !== "/posts/$postId/details" ||
            child.loaderData !== "ONE" || !router.routesById["/posts/$postId"].options.component ||
            !Reflect.get(globalThis, "lazyOnlyLoaded")) throw new Error("Lazy route did not load");
      `;
      const entry = join(root, "src/router.ts");
      const virtualEntry = join(root, "src/router.virtual.ts");
      await Bun.write(entry, source);
      await Bun.write(
        virtualEntry,
        source.replace("./routeTree.gen", "virtual:tanstack-route-tree"),
      );
      const build = await buildProject({
        entrypoints: [virtualEntry],
        outdir: join(root, "dist"),
        root,
        pluginHost,
        splitting: true,
      });
      expect(build.success).toBe(true);
      const bundledEntry = build.outputs.find((output) => output.kind === "entry-point");
      expect(bundledEntry).toBeDefined();
      for (const file of [entry, bundledEntry!.path]) {
        const runtime = Bun.spawnSync({ cmd: [process.execPath, "--no-install", file], cwd: root });
        expect(runtime.exitCode, runtime.stderr.toString()).toBe(0);
      }
      const check = () =>
        Bun.spawnSync({
          cmd: [
            process.execPath,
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
      const positive = check();
      expect(positive.exitCode, positive.stdout.toString() + positive.stderr.toString()).toBe(0);
      await Bun.write(
        entry,
        `${source}
        router.buildLocation({ to: "/missing-route" });
        router.buildLocation({ to: "/posts/$postId", params: { wrongParam: "one" } });`,
      );
      const negative = check();
      const diagnostics = negative.stdout.toString() + negative.stderr.toString();
      expect(negative.exitCode).not.toBe(0);
      expect(diagnostics).toContain("Type '\"/missing-route\"' is not assignable");
      expect(diagnostics).toContain("'wrongParam' does not exist");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  15_000,
);

test.skipIf(!hasReactRouter)(
  "runs inline fileless TanStack virtual parents and physical mounts",
  async () => {
    const root = await mkdtemp(join(routerExample, ".forge-fileless-"));
    const pluginHost = new ForgePluginHost();
    pluginHost.register(tanstackRouterPlugin);
    try {
      await Bun.write(join(root, "package.json"), '{"type":"module"}');
      await Bun.write(
        join(root, "tsr.config.json"),
        JSON.stringify({
          forgeRouteTypes: true,
          indexToken: "welcome",
          routeToken: "shell",
          virtualRouteConfig: {
            type: "root",
            file: "shell.ts",
            children: [
              {
                type: "route",
                path: "/account",
                children: [
                  { type: "index", file: "welcome.ts" },
                  {
                    type: "route",
                    path: "team/settings",
                    children: [{ type: "route", path: "$id", file: "record.ts" }],
                  },
                  { type: "physical", pathPrefix: "/_legacy_", directory: "legacy" },
                ],
              },
            ],
          },
        }),
      );
      await Bun.write(
        join(root, "src/routes/shell.ts"),
        `
      import { createRootRoute } from "@tanstack/react-router";
      export const Route = createRootRoute();
    `,
      );
      for (const [file, id] of [
        ["welcome", "/account/"],
        ["record", "/account/team/settings/$id"],
        ["legacy/tasks.shell", "/account/_legacy_/tasks"],
        ["legacy/tasks.welcome", "/account/_legacy_/tasks/"],
        ["legacy/tasks.$taskId", "/account/_legacy_/tasks/$taskId"],
      ]) {
        await Bun.write(
          join(root, `src/routes/${file}.ts`),
          `
        import { createFileRoute } from "@tanstack/react-router";
        export const Route = createFileRoute(${JSON.stringify(id)})({});
      `,
        );
      }
      await Bun.write(
        join(root, "src/routes/legacy/__root.ts"),
        'throw new Error("mounted root imported");',
      );
      await Bun.write(
        join(root, "src/routes/legacy/tasks.$taskId.loader.ts"),
        `
        export const loader = ({ params }: { params: { taskId: string } }) => params.taskId.toUpperCase();
      `,
      );
      const entry = join(root, "src/router.ts");
      const virtual = await pluginHost.runResolve({
        id: "virtual:tanstack-route-tree",
        importer: entry,
      });
      expect(await pluginHost.runLoad(virtual!.id)).toContain("createRoute(");

      const router = `
      import { createMemoryHistory, createRouter } from "@tanstack/react-router";
      import { forgeRoutes, routeTree } from "./routeTree.gen";
      const history = createMemoryHistory({ initialEntries: ["/account/team/settings/first"] });
      const router = createRouter({ routeTree, history });
      declare module "@tanstack/react-router" { interface Register { router: typeof router } }
      const location = router.buildLocation({ to: "/account/team/settings/$id", params: { id: "first" } });
      if (location.pathname !== "/account/team/settings/first") throw new Error(location.pathname);
      await router.load();
      const match = router.state.matches.at(-1);
      const expected = [
        "/account", "/account/", "/account/_legacy_/tasks", "/account/_legacy_/tasks/",
        "/account/_legacy_/tasks/$taskId", "/account/team/settings", "/account/team/settings/$id",
      ];
      if (String(forgeRoutes) !== String(expected)) throw new Error(String(forgeRoutes));
      const matches = router.state.matches.slice(1).map((match) => match.routeId);
      if (String(matches) !== String([expected[0], expected[5], expected[6]]) ||
          !match || !("id" in match.params) || match.params.id !== "first") {
        throw new Error(JSON.stringify(matches));
      }
      const index = router.matchRoutes("/account/").at(-1);
      if (index?.routeId !== "/account/") throw new Error(String(index?.routeId));
      const mountedLocation = router.buildLocation({ to: "/account/_legacy_/tasks/$taskId", params: { taskId: "one" } });
      const mounted = router.matchRoutes(mountedLocation.pathname).slice(1).map((match) => match.routeId);
      if (String(mounted) !== String([expected[0], expected[2], expected[4]])) throw new Error(String(mounted));
      const mountedIndex = router.matchRoutes("/account/_legacy_/tasks/").at(-1);
      if (mountedIndex?.routeId !== expected[3]) throw new Error(String(mountedIndex?.routeId));
      const mountedRouter = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [mountedLocation.pathname] }) });
      await mountedRouter.load();
      const loaded = mountedRouter.state.matches.at(-1);
      if (loaded?.loaderData !== "ONE") throw new Error(String(loaded?.loaderData));
    `;
      await Bun.write(entry, router);
      const virtualEntry = join(root, "src/router.virtual.ts");
      await Bun.write(
        virtualEntry,
        router.replace("./routeTree.gen", "virtual:tanstack-route-tree"),
      );
      const build = await buildProject({
        entrypoints: [virtualEntry],
        outdir: join(root, "dist"),
        root,
        pluginHost,
        splitting: true,
      });
      expect(build.success).toBe(true);
      const bundledEntry = build.outputs.find((output) => output.kind === "entry-point");
      expect(bundledEntry).toBeDefined();
      for (const file of [entry, bundledEntry!.path]) {
        const runtime = Bun.spawnSync({
          cmd: [process.execPath, "--no-install", file],
          cwd: root,
          stderr: "pipe",
        });
        expect(runtime.exitCode, `${file}: ${runtime.stderr}`).toBe(0);
      }
      const check = Bun.spawnSync({
        cmd: [
          process.execPath,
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
        stderr: "pipe",
      });
      expect(check.exitCode, check.stdout.toString() + check.stderr.toString()).toBe(0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  15_000,
);

test.skipIf(!hasReactRouter)(
  "typechecks the generated tree against installed React TanStack Router",
  async () => {
    const root = await mkdtemp(join(routerExample, ".forge-typecheck-"));
    const pluginHost = new ForgePluginHost();
    pluginHost.register(tanstackRouterPlugin);
    try {
      await Bun.write(join(root, "package.json"), '{"type":"module"}');
      await Bun.write(join(root, "tsr.config.json"), '{"forgeRouteTypes":true}');
      await Bun.write(
        join(root, "src/routes/__root.ts"),
        `
      import { createRootRoute } from "@tanstack/react-router";
      export const Route = createRootRoute();
    `,
      );
      for (const [file, id] of [
        ["_layout", "/_layout"],
        ["_layout.posts", "/_layout/posts"],
        ["_layout.posts.index", "/_layout/posts/"],
        ["_layout.posts.$postId", "/_layout/posts/$postId"],
      ]) {
        await Bun.write(
          join(root, `src/routes/${file}.ts`),
          `
        import { createFileRoute } from "@tanstack/react-router";
        export const Route = createFileRoute(${JSON.stringify(id)})({});
      `,
        );
      }
      await Bun.write(
        join(root, "src/routes/_layout.posts.$postId.lazy.ts"),
        `
      import { createLazyFileRoute } from "@tanstack/react-router";
      export const Route = createLazyFileRoute("/_layout/posts/$postId")({});
    `,
      );
      await Bun.write(
        join(root, "src/routes/_layout.posts.$postId.loader.ts"),
        `Reflect.set(globalThis, "splitLoaderLoaded", true);
        export const loader = ({ params }: { params: { postId: string } }) =>
          params.postId.toUpperCase();`,
      );
      const componentPieces = [
        ["_layout.posts.$postId", "/_layout/posts/$postId", "component"],
        ["_layout/posts/$postId", "/_layout/posts/$postId", "errorComponent"],
        ["_layout.posts.$postId", "/_layout/posts/$postId", "pendingComponent"],
        ["_layout.posts.$postId", "/_layout/posts/$postId", "notFoundComponent"],
        ["__root", "__root__", "notFoundComponent"],
      ];
      for (const [file, id, piece] of componentPieces) {
        const marker = `${id}:${piece}`;
        await Bun.write(
          join(root, `src/routes/${file}.${piece}.tsx`),
          `Reflect.set(globalThis, ${JSON.stringify(marker)}, true);
          export const ${piece} = () => ${JSON.stringify(marker)};`,
        );
      }
      const virtual = await pluginHost.runResolve({
        id: "virtual:tanstack-route-tree",
        importer: join(root, "src/router.ts"),
      });
      expect(await pluginHost.runLoad(virtual!.id)).toContain("/_layout/posts/$postId");

      const router = `
      import { createFileRoute, createMemoryHistory, createRouter } from "@tanstack/react-router";
      import { forgeRoutes, routeTree } from "./routeTree.gen";
      const { createElement } = await import(Bun.resolveSync("react", import.meta.dir));
      const { renderToStaticMarkup } = await import(Bun.resolveSync("react-dom/server", import.meta.dir));
      const history = createMemoryHistory({ initialEntries: ["/posts/first"] });
      const router = createRouter({ routeTree, history });
      declare module "@tanstack/react-router" {
        interface Register { router: typeof router }
      }
      const location = router.buildLocation({ to: "/posts/$postId", params: { postId: "first" } });
      if (location.pathname !== "/posts/first") throw new Error(location.pathname);
      if (forgeRoutes.length !== 4) throw new Error("Unexpected route IDs: " + forgeRoutes);
      if (Reflect.get(globalThis, "splitLoaderLoaded")) throw new Error("Loader imported eagerly");
      const pieces = ${JSON.stringify(componentPieces)} as const;
      for (const [, id, piece] of pieces) {
        if (Reflect.get(globalThis, id + ":" + piece)) throw new Error(piece + " imported eagerly");
      }
      await router.load();
      const match = router.state.matches.find((match) => match.routeId === "/_layout/posts/$postId");
      if (match?.loaderData !== "FIRST") throw new Error("Unexpected loader data: " + match?.loaderData);
      for (const [, id, piece] of pieces) {
        const component = Reflect.get(router.routesById[id].options, piece);
        const marker = id + ":" + piece;
        if (typeof component !== "function") throw new Error("Missing lazy option: " + marker);
        const preload = Reflect.get(component, "preload");
        if (typeof preload !== "function") throw new Error("Missing lazy option: " + marker);
        await Reflect.apply(preload, component, []);
        if (renderToStaticMarkup(createElement(component)) !== marker) {
          throw new Error("Unexpected rendered companion: " + marker);
        }
      }
    `;
      await Bun.write(
        join(root, "src/virtual-contract.ts"),
        `/// <reference path="../../src/virtual-route-tree.d.ts" />
        import { forgePlugin, forgeRoutes, routeTree } from "virtual:tanstack-route-tree";
        const plugin: "tanstack-router" = forgePlugin;
        const routes: string[] = forgeRoutes;
        const tree: import("@tanstack/react-router").AnyRoute = routeTree;
        void [plugin, routes, tree];`,
      );
      const check = () =>
        Bun.spawnSync({
          cmd: [
            process.execPath,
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
            "--jsx",
            "react-jsx",
            "src/router.ts",
            "src/virtual-contract.ts",
          ],
          cwd: root,
          stderr: "pipe",
        });
      await Bun.write(join(root, "src/router.ts"), router);
      const positive = check();
      expect(positive.exitCode, positive.stdout.toString() + positive.stderr.toString()).toBe(0);
      const virtualEntry = join(root, "src/router.virtual.ts");
      await Bun.write(
        virtualEntry,
        router.replace("./routeTree.gen", "virtual:tanstack-route-tree"),
      );
      const build = await buildProject({
        entrypoints: [virtualEntry],
        outdir: join(root, "dist"),
        root,
        pluginHost,
        splitting: true,
      });
      expect(build.success).toBe(true);
      const chunks = await Promise.all(
        build.outputs.filter((output) => output.kind === "chunk").map((output) => output.text()),
      );
      expect(chunks.some((chunk) => chunk.includes("splitLoaderLoaded"))).toBe(true);
      for (const [, id, piece] of componentPieces) {
        expect(chunks.some((chunk) => chunk.includes(`${id}:${piece}`))).toBe(true);
      }
      const bundledEntry = build.outputs.find((output) => output.kind === "entry-point");
      expect(bundledEntry).toBeDefined();
      for (const entry of ["src/router.ts", bundledEntry!.path]) {
        const runtime = Bun.spawnSync({
          cmd: [process.execPath, "--no-install", entry],
          cwd: root,
          stderr: "pipe",
        });
        expect(runtime.exitCode, `${entry}: ${runtime.stderr}`).toBe(0);
      }

      await Bun.write(
        join(root, "src/router.ts"),
        `${router}
      createFileRoute("/_layout/unknown")({});
      createFileRoute("/_layout/posts/$postId")({ loader: ({ params }) => params.wrongParam });
      router.buildLocation({ to: "/unknown-destination" });
    `,
      );
      const negative = check();
      const diagnostics = negative.stdout.toString() + negative.stderr.toString();
      expect(negative.exitCode).not.toBe(0);
      expect(diagnostics).toContain("Argument of type '\"/_layout/unknown\"'");
      expect(diagnostics).toContain("Property 'wrongParam' does not exist");
      expect(diagnostics).toContain("Type '\"/unknown-destination\"' is not assignable");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  15_000,
);

test("keeps bracket-escaped filename syntax literal in TanStack Router paths", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-tanstack-escapes-"));
  const pluginHost = new ForgePluginHost();
  pluginHost.register(tanstackRouterPlugin);
  try {
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    const entry = join(root, "src/entry.ts");
    await Bun.write(entry, 'export { routeTree, forgeRoutes } from "virtual:tanstack-route-tree";');
    const route = `export const Route = {
      update(options) { this.options = options; return this; },
      lazy(load) { this.loadLazy = load; return this; },
      _addFileChildren(children) { this.children = Object.values(children); return this; },
    };`;
    for (const file of [
      "__root",
      "index",
      "[index]",
      "[route]",
      "sitemap[.]xml",
      "[_]docs",
      "_layout.docs[_]",
      "_layout",
      "[_]docs/[lazy]",
    ]) {
      await Bun.write(join(root, `src/routes/${file}.ts`), route);
    }
    await Bun.write(
      join(root, "src/routes/[_]docs/[lazy].lazy.ts"),
      'export const Route = "lazy";',
    );
    const result = await buildProject({
      entrypoints: [entry],
      outdir: join(root, "dist"),
      root,
      pluginHost,
      write: false,
    });
    expect(result.success).toBe(true);
    const { routeTree, forgeRoutes } = await import(
      `data:text/javascript,${encodeURIComponent(await result.outputs[0]!.text())}`
    );
    expect(forgeRoutes).toEqual([
      "/",
      "/_docs",
      "/_docs/lazy",
      "/_layout",
      "/_layout/docs_",
      "/index",
      "/route",
      "/sitemap.xml",
    ]);
    expect(
      routeTree.children.map((route: { options: { path?: string } }) => route.options.path),
    ).toEqual(["/", "/_docs", undefined, "/index", "/route", "/sitemap.xml"]);
    const [, docs, layout] = routeTree.children;
    expect(layout.children[0].options.path).toBe("/docs_");
    expect(docs.children[0].options).toMatchObject({ id: "/lazy", path: "/lazy" });
    expect(docs.children[0].options.getParentRoute()).toBe(docs);
    expect(await docs.children[0].loadLazy()).toBe("lazy");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("bundles TanStack Start file-route metadata and rescans it on rebuild", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-tanstack-native-"));
  const pluginHost = new ForgePluginHost();
  pluginHost.register(tanstackStartPlugin);
  try {
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(join(root, "src/entry.ts"), 'export * from "virtual:tanstack-start-entry";');
    for (const file of [
      "posts/$postId.tsx",
      "posts/route.tsx",
      "posts.index.tsx",
      "posts.$postId.lazy.tsx",
      "posts.$postId.loader.ts",
      "files.$.jsx",
      "index.tsx",
      "loader.ts",
      "__root.tsx",
      "-internal/settings.ts",
      "(group)/unsupported.tsx",
      "readme.md",
    ]) {
      await Bun.write(join(root, "src/routes", file), 'throw new Error("not a runtime import");');
    }

    expect(await buildMetadata(root, pluginHost)).toEqual({
      forgePlugin: "tanstack-start",
      forgeRoutes: ["/", "/files/$", "/loader", "/posts", "/posts/$postId"],
    });

    await rename(join(root, "src/routes/files.$.jsx"), join(root, "src/routes/assets.$.jsx"));
    await rm(join(root, "src/routes/index.tsx"));
    expect((await buildMetadata(root, pluginHost)).forgeRoutes).toEqual([
      "/assets/$",
      "/loader",
      "/posts",
      "/posts/$postId",
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("does not borrow routes from a parent package when src/routes is missing", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-tanstack-empty-"));
  const pluginHost = new ForgePluginHost();
  pluginHost.register(tanstackStartPlugin);
  try {
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(join(root, "src/routes/parent.tsx"), "export {};");
    const child = join(root, "apps/child");
    await Bun.write(join(child, "package.json"), '{"type":"module"}');
    await Bun.write(join(child, "src/entry.ts"), 'export * from "virtual:tanstack-start-entry";');
    expect(await buildMetadata(child, pluginHost)).toEqual({
      forgePlugin: "tanstack-start",
      forgeRoutes: [],
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
