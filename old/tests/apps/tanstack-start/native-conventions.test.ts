import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build.ts";

const suffix = process.platform === "win32" ? ".exe" : "";
const rustCompiler = join(
  import.meta.dir,
  "../../../crates/forge-start-compiler/target/debug",
  `forge-start-compiler${suffix}`,
);
const router =
  'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });';
const document =
  'import { createRootRoute, Outlet, Scripts } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <html><head/><body><Outlet/><Scripts/></body></html> });';

async function withApp(files: Record<string, string>, run: (root: string) => Promise<void>) {
  const root = await mkdtemp(join(import.meta.dir, ".native-conventions-"));
  try {
    for (const [file, contents] of Object.entries({
      "package.json": '{"type":"module"}',
      "src/router.ts": router,
      "src/routes/__root.tsx": document,
      ...files,
    }))
      await Bun.write(join(root, file), contents);
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}

async function load(serverEntry: string) {
  const { default: handler } = await import(pathToFileURL(serverEntry).href);
  return (path: string, method = "GET") =>
    handler.fetch(new Request(new URL(path, "http://localhost"), { method })) as Promise<Response>;
}

test("dispatches ANY server route handlers after explicit methods", async () => {
  await withApp(
    {
      "src/secret.server.ts": 'export const secret = "forge-any-private-marker";',
      "src/routes/api.mixed.ts": `
        import { createFileRoute } from "@tanstack/react-router";
        import { secret } from "../secret.server";
        export const Route = createFileRoute("/api/mixed")({
          server: { handlers: {
            GET: () => new Response("get:" + secret),
            ANY: ({ request }) => new Response("any:" + request.method),
          } },
        });
      `,
      "src/routes/api.any.ts": `
        import { createFileRoute } from "@tanstack/react-router";
        export const Route = createFileRoute("/api/any")({
          server: { handlers: { ANY: ({ request }) => new Response("only:" + request.method) } },
        });
      `,
    },
    async (root) => {
      const { serverEntry } = await buildTanStackStart({ root, outdir: "dist", rustCompiler });
      const request = await load(serverEntry);
      expect(await (await request("/api/mixed")).text()).toBe("get:forge-any-private-marker");
      for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"])
        expect(await (await request("/api/mixed", method)).text()).toBe(`any:${method}`);
      expect((await request("/api/mixed", "HEAD")).status).toBe(200);
      expect(await (await request("/api/any")).text()).toBe("only:GET");
      expect(await (await request("/api/any", "DELETE")).text()).toBe("only:DELETE");
      for await (const file of new Bun.Glob("**/*.js").scan(join(root, "dist/public")))
        expect(await Bun.file(join(root, "dist/public", file)).text()).not.toContain(
          "forge-any-private-marker",
        );
    },
  );
}, 60_000);

test("lowers server functions from dotted, $param, .js and .jsx source files", async () => {
  const action = (name: string) => `
    import { createServerFn } from "@tanstack/react-start";
    export const ${name} = createServerFn({ method: "GET" }).handler(() => "${name}-private-marker".toUpperCase());
  `;
  await withApp(
    {
      "src/actions/user.$id.functions.js": action("first"),
      "src/actions/report.v2.functions.jsx": action("second"),
      "src/routes/index.tsx": `
        import { createFileRoute } from "@tanstack/react-router";
        import { first } from "../actions/user.$id.functions.js";
        import { second } from "../actions/report.v2.functions.jsx";
        export const Route = createFileRoute("/")({
          loader: async () => (await first()) + " " + (await second()),
          component: Page,
        });
        function Page() { return <p>{Route.useLoaderData()}</p>; }
      `,
    },
    async (root) => {
      const { serverEntry } = await buildTanStackStart({
        root,
        outdir: "dist",
        rustCompiler,
        serverFunctionModules: [
          "src/actions/user.$id.functions.js",
          "src/actions/report.v2.functions.jsx",
        ],
      });
      const request = await load(serverEntry);
      expect(await (await request("/")).text()).toContain(
        "FIRST-PRIVATE-MARKER SECOND-PRIVATE-MARKER",
      );
      for await (const file of new Bun.Glob("**/*.js").scan(join(root, "dist/public")))
        expect(await Bun.file(join(root, "dist/public", file)).text()).not.toContain(
          "private-marker",
        );
    },
  );
}, 60_000);

const generatedImport = {
  "src/router.ts":
    'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "./routeTree.gen"; export const getRouter = () => createRouter({ routeTree });',
  "src/routes/index.tsx": `
    import { createFileRoute } from "@tanstack/react-router";
    export const Route = createFileRoute("/")({ component: () => <p>generated tree page</p> });
  `,
};

test("generates a missing routeTree.gen import", async () => {
  await withApp(generatedImport, async (root) => {
    const tree = join(root, "src/routeTree.gen.ts");
    const { serverEntry } = await buildTanStackStart({ root, outdir: "dist" });
    expect(await (await (await load(serverEntry))("/")).text()).toContain("generated tree page");
    const generated = await Bun.file(tree).text();
    expect(generated).toStartWith("// Generated by Forge TanStack Router.");
    expect(generated).toContain("./routes/index");

    await Bun.write(
      join(root, "src/routes/added.tsx"),
      'import { createFileRoute } from "@tanstack/react-router"; export const Route = createFileRoute("/added")({ component: () => <p>added page</p> });',
    );
    const next = await buildTanStackStart({ root, outdir: "next" });
    expect(await (await (await load(next.serverEntry))("/added")).text()).toContain("added page");
    expect(await Bun.file(tree).text()).toContain("./routes/added");
  });
}, 60_000);

test("leaves an upstream-generated routeTree.gen untouched and does not use its stale tree", async () => {
  const upstream =
    "// This file was automatically generated by TanStack Router.\nexport const routeTree = undefined;\n";
  await withApp({ ...generatedImport, "src/routeTree.gen.ts": upstream }, async (root) => {
    const { serverEntry } = await buildTanStackStart({ root, outdir: "dist" });
    expect(await (await (await load(serverEntry))("/")).text()).toContain("generated tree page");
    expect(await Bun.file(join(root, "src/routeTree.gen.ts")).text()).toBe(upstream);
  });
}, 60_000);
