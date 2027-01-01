import { expect, test } from "bun:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { servePublicFile } from "../../../src/plugins/tanstack-start-assets.ts";
import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build.ts";

const router =
  'import { createRouter } from "@tanstack/react-router"; import { routeTree } from "virtual:tanstack-route-tree"; export const getRouter = () => createRouter({ routeTree });';
const document =
  'import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router"; export const Route = createRootRoute({ component: () => <html><head><HeadContent/></head><body><Outlet/><Scripts/></body></html> });';
const binaries = ["jpg", "jpeg", "gif", "avif", "ico", "mp4", "woff2", "pdf"] as const;
const types: Record<(typeof binaries)[number], string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  avif: "image/avif",
  ico: "image/x-icon",
  mp4: "video/mp4",
  woff2: "font/woff2",
  pdf: "application/pdf",
};

async function withApp(files: Record<string, string>, run: (root: string) => Promise<void>) {
  const root = await mkdtemp(join(import.meta.dir, ".native-public-"));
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

test("imports assets with identical URLs in SSR and client, including ?url and ?raw", async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><!--logo--></svg>';
  const background = `<svg xmlns="http://www.w3.org/2000/svg"><!--${"b".repeat(200_000)}--></svg>`;
  await withApp(
    {
      "tsconfig.json": '{"compilerOptions":{"paths":{"~/*":["./src/*"]}}}',
      "src/assets/logo.svg": svg,
      "src/assets/background.svg": background,
      "src/assets/note.txt": 'raw note "quoted"',
      "src/assets/app.css": ".probe { background: url(./background.svg); }",
      "src/assets/server-only.pdf": "imported by server code only",
      ...Object.fromEntries(binaries.map((ext) => [`src/assets/file.${ext}`, `bytes-${ext}`])),
      "src/routes/index.tsx": `
        import { createFileRoute } from "@tanstack/react-router";
        import logo from "../assets/logo.svg";
        import logoUrl from "~/assets/logo.svg?url";
        import note from "../assets/note.txt?raw";
        import appCss from "../assets/app.css?url";
        ${binaries.map((ext) => `import ${ext}File from "../assets/file.${ext}";`).join("\n")}
        export const Route = createFileRoute("/")({
          head: () => ({ links: [{ rel: "stylesheet", href: appCss }] }),
          component: () => (
            <pre id="assets">{JSON.stringify({ logo, logoUrl, note, appCss, ${binaries.map((ext) => `${ext}: ${ext}File`).join(", ")} })}</pre>
          ),
        });
      `,
    },
    async (root) => {
      const { serverEntry, clientEntry } = await buildTanStackStart({ root, outdir: "dist" });
      const { default: handler } = await import(pathToFileURL(serverEntry).href);
      const get = (path: string, method = "GET") =>
        handler.fetch(new Request(new URL(path, "http://localhost"), { method }));
      const page = await get("/");
      expect(page.status).toBe(200);
      const html = await page.text();
      const rendered = JSON.parse(
        html.match(/<pre id="assets">(.*?)<\/pre>/s)![1]!.replaceAll("&quot;", '"'),
      ) as Record<string, string>;
      const client = await Bun.file(clientEntry).text();

      expect(rendered.note).toBe('raw note "quoted"');
      expect(rendered.logoUrl).toBe(rendered.logo);
      for (const [name, url] of Object.entries(rendered)) {
        if (name === "note") continue;
        expect(url).toMatch(/^\/_forge\/start\/asset-[\w-]+\.\w+$/);
        expect(client).toContain(url);
      }
      for (const ext of binaries) {
        const response = await get(rendered[ext]!);
        expect(response.status).toBe(200);
        expect(response.headers.get("content-type")).toBe(types[ext]);
        expect(await response.text()).toBe(`bytes-${ext}`);
        expect(await (await get(rendered[ext]!, "HEAD")).text()).toBe("");
      }
      const image = await get(rendered.logo!);
      expect(image.headers.get("content-type")).toBe("image/svg+xml");
      expect(await image.text()).toBe(svg);

      expect(html).toMatch(
        new RegExp(`<link rel="stylesheet" href="${rendered.appCss!.replaceAll(".", "\\.")}"`),
      );
      const sheet = await get(rendered.appCss!);
      expect(sheet.headers.get("content-type")).toStartWith("text/css");
      const nested = (await sheet.text()).match(/url\(["']?(\.\/[^"')]+)/)![1]!;
      const nestedResponse = await get(
        new URL(nested, `http://localhost${rendered.appCss}`).pathname,
      );
      expect(await nestedResponse.text()).toBe(background);
    },
  );
}, 60_000);

test("publishes assets that only server code imports", async () => {
  await withApp(
    {
      "src/manual.pdf": "server referenced",
      "src/routes/index.tsx": `
        import { createFileRoute } from "@tanstack/react-router";
        export const Route = createFileRoute("/")({ component: () => <p>Home</p> });
      `,
      "src/server.ts": `
        import handler from "@tanstack/react-start/server-entry";
        import manual from "./manual.pdf?url";
        export default { fetch: (request) => new URL(request.url).pathname === "/manual-url" ? new Response(manual) : handler.fetch(request) };
      `,
    },
    async (root) => {
      const { serverEntry } = await buildTanStackStart({ root, outdir: "dist" });
      const { default: handler } = await import(pathToFileURL(serverEntry).href);
      const url = await (await handler.fetch(new Request("http://localhost/manual-url"))).text();
      const response = await handler.fetch(new Request(new URL(url, "http://localhost")));
      expect(await response.text()).toBe("server referenced");
    },
  );
}, 60_000);

test("does not publish server-only files imported by server code", async () => {
  await withApp(
    {
      "src/keys.server.txt": "secret",
      "src/routes/index.tsx": `
        import { createFileRoute } from "@tanstack/react-router";
        export const Route = createFileRoute("/")({ component: () => <p>Home</p> });
      `,
      "src/server.ts": `
        import handler from "@tanstack/react-start/server-entry";
        import keys from "./keys.server.txt";
        export default { fetch: (request) => keys ? handler.fetch(request) : new Response() };
      `,
    },
    async (root) => {
      await expect(buildTanStackStart({ root, outdir: "dist" })).rejects.toThrow(
        "server-only file",
      );
    },
  );
}, 60_000);

test.each([
  ["../../.env.example?raw", "hidden files"],
  ["../data.server.txt?raw", "server-only file in the browser graph"],
  ["../.private/note.txt?raw", "hidden files"],
  ["../actions.ts?raw", "would expose server code"],
  ["../actions.ts?url", "would expose server code"],
  ["../../../package.json?raw", "outside the app"],
])(
  "rejects the unsafe asset import %s",
  async (specifier, message) => {
    await withApp(
      {
        ".env.example": "SECRET=1",
        "src/data.server.txt": "secret",
        "src/.private/note.txt": "secret",
        "src/actions.ts": 'export const load = createServerFn().handler(() => "secret");',
        "src/routes/index.tsx": `
        import { createFileRoute } from "@tanstack/react-router";
        import value from "${specifier}";
        export const Route = createFileRoute("/")({ component: () => <p>{value}</p> });
      `,
      },
      async (root) => {
        await expect(buildTanStackStart({ root, outdir: "dist" })).rejects.toThrow(message);
      },
    );
  },
  60_000,
);

test("serves and copies public/ without allowing traversal", async () => {
  await withApp(
    {
      "public/robots.txt": "User-agent: *",
      "public/nested/hello world.json": '{"public":true}',
      "secret.txt": "top-secret-marker",
      "src/routes/index.tsx": `
        import { createFileRoute } from "@tanstack/react-router";
        export const Route = createFileRoute("/")({ component: () => <p>Home</p> });
      `,
    },
    async (root) => {
      const { serverEntry } = await buildTanStackStart({ root, outdir: "dist" });
      expect(await Bun.file(join(root, "dist/public/robots.txt")).text()).toBe("User-agent: *");
      const { default: handler } = await import(pathToFileURL(serverEntry).href);
      const robots = await handler.fetch(new Request("http://localhost/robots.txt"));
      expect(robots.headers.get("content-type")).toStartWith("text/plain");
      expect(await robots.text()).toBe("User-agent: *");
      const nested = await handler.fetch(new Request("http://localhost/nested/hello%20world.json"));
      expect(await nested.json()).toEqual({ public: true });
      const live = await servePublicFile(root, "/", new Request("http://localhost/robots.txt"));
      expect(await live!.text()).toBe("User-agent: *");

      for (const path of [
        "/..%2fsecret.txt",
        "/nested/..%2f..%2fsecret.txt",
        "/nested%5c..%5c..%5csecret.txt",
        "/..%2fserver.mjs",
        "/%00",
        "/%E0%A4%A",
      ]) {
        const request = new Request(`http://localhost${path}`);
        expect(await servePublicFile(root, "/", request)).toBeUndefined();
        const response = await handler.fetch(request);
        expect(await response.text()).not.toContain("top-secret-marker");
      }

      await Bun.write(join(root, "private/secret.txt"), "top-secret-marker");
      await symlink(join(root, "private"), join(root, "public/escape"), "junction");
      expect(
        await servePublicFile(root, "/", new Request("http://localhost/escape/secret.txt")),
      ).toBeUndefined();
      await expect(buildTanStackStart({ root, outdir: "dist" })).rejects.toThrow(
        "links outside public/",
      );
    },
  );
}, 60_000);
