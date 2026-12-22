import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../src/plugins/tanstack-start-build.ts";

test("runs shared nested middleware in each Rust-compiled action's order during React SSR", async () => {
  const root = await mkdtemp(
    join(import.meta.dir, ".native-multi-middleware-"),
  );
  try {
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(
      join(root, "src/router.ts"),
      `
      import { createRouter } from "@tanstack/react-router";
      import { routeTree } from "virtual:tanstack-route-tree";
      export const getRouter = () => createRouter({ routeTree });
    `,
    );
    await Bun.write(
      join(root, "src/routes/__root.tsx"),
      `
      import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router";
      export const Route = createRootRoute({ component: () => <html><head/><body><Outlet/><Scripts/></body></html> });
    `,
    );
    const actions = "src/actions.ts";
    await Bun.write(
      join(root, actions),
      `
      import { createServerFn as action, createMiddleware as middleware } from "@tanstack/react-start";
      const leaf = middleware({ type: "function" })
        .client(({ next }) => next({ sendContext: { prefix: "forge-multi-client:" } }))
        .server(({ context, next }) => next({ context: { trace: (context.trace ?? context.prefix) + "leaf:" } }));
      const branch = middleware({ type: "function" }).middleware([leaf])
        .server(({ context, next }) => next({ context: { trace: context.trace + "private-branch:" } }));
      const tail = middleware({ type: "function" })
        .server(({ context, next }) => next({ context: { trace: (context.trace ?? context.prefix) + "private-tail:" } }));
      export const first = action().middleware([branch, tail]).handler(({ context }) => context.trace + "private-first");
      export const second = action().middleware([tail, branch]).handler(({ context }) => context.trace + "private-second");
    `,
    );
    await Bun.write(
      join(root, "src/routes/index.tsx"),
      `
      import { createFileRoute } from "@tanstack/react-router";
      import { first, second } from "../actions";
      export const Route = createFileRoute("/")({
        loader: async () => ({ first: await first(), second: await second() }),
        component: Page,
      });
      function Page() {
        const { first, second } = Route.useLoaderData();
        return <><p>{first}</p><p>{second}</p></>;
      }
    `,
    );
    const suffix = process.platform === "win32" ? ".exe" : "";
    const rustCompiler = join(
      import.meta.dir,
      `../../crates/forge-start-compiler/target/debug/forge-start-compiler${suffix}`,
    );
    const result = await buildTanStackStart({
      root,
      outdir: "dist",
      rustCompiler,
      serverFunctionModules: [actions],
    });
    let hasClientMiddleware = false;
    for await (const asset of new Bun.Glob("**/*.js").scan({
      cwd: join(root, "dist/public"),
    })) {
      const source = await Bun.file(join(root, "dist/public", asset)).text();
      hasClientMiddleware ||= source.includes("forge-multi-client:");
      expect(source).not.toMatch(/private-(branch|tail|first|second)/);
    }
    expect(hasClientMiddleware).toBe(true);
    const { default: handler } = await import(
      pathToFileURL(result.serverEntry).href
    );
    const response = await handler.fetch(new Request("http://localhost/"));
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain(
      "<p>forge-multi-client:leaf:private-branch:private-tail:private-first</p>",
    );
    expect(html).toContain(
      "<p>forge-multi-client:private-tail:leaf:private-branch:private-second</p>",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 15_000);
