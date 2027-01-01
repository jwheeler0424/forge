import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build.ts";

test("dispatches file route handlers without publishing private imports", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-handlers-"));
  const runtimeMethod = Symbol.for("forge-runtime-private-handler-method");
  try {
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(
      join(root, "src/router.ts"),
      'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });',
    );
    await Bun.write(
      join(root, "src/routes/__root.tsx"),
      'import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <html><head/><body><Outlet/><Scripts/></body></html> });',
    );
    await Bun.write(
      join(root, "src/private.server.ts"),
      `import { createMiddleware } from "@tanstack/react-start";
       export const secret = "forge-handler-private-marker";
        export const staticItem = "forge-computed-private-marker";
       export const routeLayer = createMiddleware().server(({ next }) =>
         next({ context: { routeLayer: "forge-private-route-middleware" } }));
       export const methodLayer = createMiddleware().server(({ next }) =>
         next({ context: { methodLayer: "forge-private-method-middleware" } }));`,
    );
    await Bun.write(
      join(root, "src/api-private.ts"),
      'globalThis.__forgeApiPrivateMarker = "forge-api-private-side-effect";',
    );
    await Bun.write(
      join(root, "src/api-empty-import.ts"),
      'globalThis.__forgeApiEmptyMarker = "forge-api-empty-side-effect";',
    );
    await Bun.write(
      join(root, "src/api-unused.ts"),
      'globalThis.__forgeApiUnusedMarker = "forge-api-unused-side-effect"; export const unused = "unused";',
    );
    await Bun.write(
      join(root, "src/routes/api-only.ts"),
      `import { createFileRoute } from "@tanstack/react-router";
       import "../api-private";
       import {} from "../api-empty-import";
       import { unused } from "../api-unused";
       export const Route = createFileRoute("/api-only")({
         server: { handlers: { GET: () => new Response("API only") } },
       });`,
    );
    await Bun.write(
      join(root, "src/routes/items.$itemId.tsx"),
      `import { createFileRoute } from "@tanstack/react-router";
       import { methodLayer, routeLayer, secret } from "../private.server";
       function getRouteMiddleware() {
         return [routeLayer];
       }
       const middleware = getRouteMiddleware();
       function readMethod() {
         const method = Reflect.get(globalThis, Symbol.for("forge-runtime-private-handler-method"));
         if (method !== "GET") throw new Error("Runtime method has not been supplied");
         return method;
       }
       const handlers = ({ createHandlers: build }) => {
         const method = readMethod();
         return build({
           [method]: {
             middleware: [methodLayer],
             handler: ({ context, params }) => new Response(
               secret + ":" + params.itemId + ":" + context.routeLayer + ":" + context.methodLayer,
             ),
           },
           HEAD: ({ params }) => new Response(null, { headers: { "x-item-id": params.itemId } }),
           POST: async ({ request }) => new Response(await request.text(), { status: 201 }),
         });
       };
       const server = { middleware, handlers };
       const options = {
         server,
         component: () => <p>Item page</p>,
       };
       export const Route = createFileRoute("/items/$itemId")(options);`,
    );
    await Bun.write(
      join(root, "src/routes/items.special.ts"),
      `import { createFileRoute as fileRoute } from "@tanstack/react-router";
        import { staticItem } from "../private.server";
       const key = "server";
       const optionKey = key;
       const method = "GET";
        const handlers = { [method]: () => new Response(staticItem, { headers: { "x-route": "static" } }) };
       export const Route = fileRoute("/items/special")({
         [optionKey]: { ["handlers"]: handlers },
       });`,
    );
    await Bun.write(
      join(root, "src/routes/mixed.tsx"),
      `import { createFileRoute } from "@tanstack/react-router";
       export const Route = createFileRoute("/mixed")({
         server: { handlers: { GET: ({ next }) => next() } },
         component: () => <p>Mixed page rendered</p>,
       });`,
    );
    const suffix = process.platform === "win32" ? ".exe" : "";
    const rustCompiler = join(
      import.meta.dir,
      `../../../crates/forge-start-compiler/target/debug/forge-start-compiler${suffix}`,
    );
    const result = await buildTanStackStart({ root, outdir: "dist", rustCompiler });
    expect(Reflect.has(globalThis, runtimeMethod)).toBe(false);
    Reflect.set(globalThis, runtimeMethod, "GET");
    const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
    const get = await handler.fetch(new Request("http://localhost/items/example"));
    expect(get.status).toBe(200);
    expect(await get.text()).toBe(
      "forge-handler-private-marker:example:forge-private-route-middleware:forge-private-method-middleware",
    );
    const head = await handler.fetch(
      new Request("http://localhost/items/example", { method: "HEAD" }),
    );
    expect(head.status).toBe(200);
    expect(head.headers.get("x-item-id")).toBe("example");
    expect(await head.text()).toBe("");
    const staticItem = await handler.fetch(new Request("http://localhost/items/special"));
    expect(staticItem.status).toBe(200);
    expect(await staticItem.text()).toBe("forge-computed-private-marker");
    const fallbackHead = await handler.fetch(
      new Request("http://localhost/items/special", { method: "HEAD" }),
    );
    expect(fallbackHead.status).toBe(200);
    expect(fallbackHead.headers.get("x-route")).toBe("static");
    expect(await fallbackHead.text()).toBe("");
    const mixed = await handler.fetch(new Request("http://localhost/mixed"));
    expect(mixed.status).toBe(200);
    expect(mixed.headers.get("content-type")).toContain("text/html");
    expect(await mixed.text()).toContain("Mixed page rendered");
    const post = await handler.fetch(
      new Request("http://localhost/items/example", { method: "POST", body: "posted" }),
    );
    expect(post.status).toBe(201);
    expect(await post.text()).toBe("posted");
    const api = await handler.fetch(new Request("http://localhost/api-only"));
    expect(api.status).toBe(200);
    expect(await api.text()).toBe("API only");
    let publicAssets = 0;
    for await (const asset of new Bun.Glob("**/*").scan({
      cwd: join(root, "dist/public"),
      onlyFiles: true,
    })) {
      publicAssets++;
      const contents = await Bun.file(join(root, "dist/public", asset)).text();
      for (const marker of [
        "forge-handler-private-marker",
        "forge-runtime-private-handler-method",
        "forge-computed-private-marker",
        "forge-private-route-middleware",
        "forge-private-method-middleware",
        "forge-api-private-side-effect",
        "forge-api-empty-side-effect",
        "forge-api-unused-side-effect",
      ]) {
        expect(contents).not.toContain(marker);
      }
    }
    expect(publicAssets).toBeGreaterThan(0);
    const route = join(root, "src/routes/items.$itemId.tsx");
    const source = await Bun.file(route).text();
    await Bun.write(
      route,
      source.replace(
        "component: () => <p>Item page</p>,",
        "component: () => <p>{middleware.length}</p>,",
      ),
    );
    await expect(
      buildTanStackStart({ root, outdir: "escaped-middleware-rejected", rustCompiler }),
    ).rejects.toThrow("unsupported file route handler");
    expect(await Bun.file(join(root, "escaped-middleware-rejected/server.mjs")).exists()).toBe(
      false,
    );
    await Bun.write(route, `${source}\nconst unrelated = { server: true };`);
    await expect(buildTanStackStart({ root, outdir: "rejected", rustCompiler })).rejects.toThrow(
      "unsupported server or environment transform",
    );
    expect(await Bun.file(join(root, "rejected/server.mjs")).exists()).toBe(false);
    await Bun.write(
      route,
      `import { createFileRoute } from "@tanstack/react-router";
      import { secret } from "../private.server";
      export const Route = createFileRoute("/items/$itemId")({
        server: { handlers: { GET: () => new Response(secret) } },
        component: () => <p>{secret}</p>,
      });`,
    );
    await expect(
      buildTanStackStart({ root, outdir: "browser-rejected", rustCompiler }),
    ).rejects.toThrow("server-only file in the browser graph");
    expect(await Bun.file(join(root, "browser-rejected/server.mjs")).exists()).toBe(false);
  } finally {
    Reflect.deleteProperty(globalThis, runtimeMethod);
    await rm(root, { recursive: true, force: true });
  }
}, 15_000);
