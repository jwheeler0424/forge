import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../src/plugins/tanstack-start-build.ts";

test("dispatches file route handlers without publishing private imports", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-handlers-"));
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
      'export const secret = "forge-handler-private-marker";',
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
       import { secret } from "../private.server";
       export const Route = createFileRoute("/items/$itemId")({
         server: { handlers: {
           GET: ({ params }) => new Response(secret + ":" + params.itemId),
           HEAD: ({ params }) => new Response(null, { headers: { "x-item-id": params.itemId } }),
           POST: async ({ request }) => new Response(await request.text(), { status: 201 }),
         } },
         component: () => <p>Item page</p>,
       });`,
    );
    await Bun.write(
      join(root, "src/routes/items.special.ts"),
      `import { createFileRoute } from "@tanstack/react-router";
       export const Route = createFileRoute("/items/special")({
         server: { handlers: { GET: () => new Response("static item", { headers: { "x-route": "static" } }) } },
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
      `../../crates/forge-start-compiler/target/debug/forge-start-compiler${suffix}`,
    );
    const result = await buildTanStackStart({ root, outdir: "dist", rustCompiler });
    const { default: handler } = await import(pathToFileURL(result.serverEntry).href);
    const get = await handler.fetch(new Request("http://localhost/items/example"));
    expect(get.status).toBe(200);
    expect(await get.text()).toBe("forge-handler-private-marker:example");
    const head = await handler.fetch(
      new Request("http://localhost/items/example", { method: "HEAD" }),
    );
    expect(head.status).toBe(200);
    expect(head.headers.get("x-item-id")).toBe("example");
    expect(await head.text()).toBe("");
    const staticItem = await handler.fetch(new Request("http://localhost/items/special"));
    expect(staticItem.status).toBe(200);
    expect(await staticItem.text()).toBe("static item");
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
      expect(await Bun.file(join(root, "dist/public", asset)).text()).not.toContain(
        "forge-handler-private-marker",
      );
      expect(await Bun.file(join(root, "dist/public", asset)).text()).not.toContain(
        "forge-api-private-side-effect",
      );
      expect(await Bun.file(join(root, "dist/public", asset)).text()).not.toContain(
        "forge-api-empty-side-effect",
      );
      expect(await Bun.file(join(root, "dist/public", asset)).text()).not.toContain(
        "forge-api-unused-side-effect",
      );
    }
    expect(publicAssets).toBeGreaterThan(0);
    const route = join(root, "src/routes/items.$itemId.tsx");
    await Bun.write(route, `${await Bun.file(route).text()}\nconst unrelated = { server: true };`);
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
    await rm(root, { recursive: true, force: true });
  }
}, 15_000);
