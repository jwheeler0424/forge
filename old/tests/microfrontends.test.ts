import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildMicrofrontends, createMicrofrontendFetch } from "../src/build/microfrontends.ts";
import { ForgePluginHost } from "../src/core/plugin-host.ts";

async function writeApp(root: string, name: string) {
  await Promise.all([
    Bun.write(
      join(root, name, "index.html"),
      `<!doctype html>
      <title>${name}</title>
      <link rel="stylesheet" href="./style.css">
      <link rel="preconnect" href="https://cdn.example.test">
      <script type="module" src="./entry.ts"></script>`,
    ),
    Bun.write(
      join(root, name, "entry.ts"),
      `import("./lazy.ts").then(({ marker }) => console.log("${name}-script", marker));`,
    ),
    Bun.write(join(root, name, "lazy.ts"), `export const marker = "${name}-chunk";`),
    Bun.write(
      join(root, name, "style.css"),
      `.${name}-style { background-image: url("./image.svg"); }`,
    ),
    Bun.write(
      join(root, name, "image.svg"),
      `<svg xmlns="http://www.w3.org/2000/svg"><title>${name}-image</title></svg>`,
    ),
    Bun.write(join(root, name, "private.txt"), "not an artifact"),
  ]);
}

test("serves independently emitted pages and assets only under their mount", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-microfrontends-"));
  try {
    await Promise.all([writeApp(root, "shop"), writeApp(root, "account")]);
    const pluginHost = new ForgePluginHost();
    pluginHost.register({
      name: "shop-marker",
      onTransform({ code }) {
        return code.replace("shop-script", "shop-plugin-script");
      },
    });
    const composition = await buildMicrofrontends([
      { prefix: "/shop", root: join(root, "shop"), entry: "index.html", pluginHost },
      { prefix: "/shop/account/", root: join(root, "account"), entry: "index.html" },
    ]);
    const server = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      fetch: createMicrofrontendFetch(composition),
    });
    try {
      for (const [prefix, name, scriptMarker] of [
        ["/shop", "shop", "shop-plugin-script"],
        ["/shop/account/", "account", "account-script"],
      ] as const) {
        const page = await fetch(new URL(prefix, server.url));
        expect(page.status).toBe(200);
        expect(page.headers.get("content-type")).toContain("text/html");
        const html = await page.text();
        expect(html).toContain(`<title>${name}</title>`);
        expect(html).toContain('href="https://cdn.example.test"');

        for (const [tag, attribute, mime, marker] of [
          ["script", "src", "javascript", scriptMarker],
          ['link[rel="stylesheet"]', "href", "text/css", `${name}-style`],
        ] as const) {
          const urls: string[] = [];
          await new HTMLRewriter()
            .on(`${tag}[${attribute}]`, {
              element(element) {
                urls.push(element.getAttribute(attribute)!);
              },
            })
            .transform(new Response(html))
            .text();
          expect(urls).toHaveLength(1);
          const assetURL = new URL(urls[0]!, page.url);
          expect(assetURL.pathname.startsWith(`${prefix.replace(/\/$/, "")}/`)).toBe(true);
          assetURL.search = "?version=1";
          const asset = await fetch(assetURL);
          expect(asset.status).toBe(200);
          expect(asset.headers.get("content-type")).toContain(mime);
          const contents = await asset.text();
          expect(contents).toContain(marker);
          const dependency =
            attribute === "src"
              ? /import\(["']([^"']+)["']\)/.exec(contents)?.[1]
              : /url\(["']?([^"'\s)]+)["']?\)/.exec(contents)?.[1];
          expect(dependency).toBeDefined();
          const dependencyURL = new URL(dependency!, assetURL);
          if (attribute === "src" || dependencyURL.protocol !== "data:") {
            expect(dependencyURL.origin).toBe(server.url.origin);
            expect(dependencyURL.pathname).toStartWith(`${prefix.replace(/\/$/, "")}/`);
          }
          const dependentAsset = await fetch(dependencyURL);
          expect(dependentAsset.status).toBe(200);
          expect(await dependentAsset.text()).toContain(
            `${name}-${attribute === "src" ? "chunk" : "image"}`,
          );
          const head = await fetch(assetURL, { method: "HEAD" });
          expect(head.status).toBe(200);
          expect(head.headers.get("content-length")).toBe(asset.headers.get("content-length"));
          expect(await head.text()).toBe("");
          const missing = await fetch(new URL("missing.js", assetURL), {
            headers: { Accept: "text/html" },
          });
          expect(missing.status).toBe(404);
        }
      }

      for (const pathname of [
        "/shopping",
        "/shop/accounts",
        "/shop/entry.ts",
        "/shop/private.txt",
        "/shop/missing.js",
      ]) {
        expect((await fetch(new URL(pathname, server.url))).status).toBe(404);
      }
    } finally {
      await server.stop(true);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects duplicate or ambiguous mount prefixes before building", async () => {
  const mount = { prefix: "/shop", root: ".", entry: "missing.html" };
  await expect(buildMicrofrontends([mount, { ...mount, prefix: "/shop/" }])).rejects.toThrow(
    "Duplicate",
  );
  for (const prefix of [
    "shop",
    "//shop",
    "/shop//",
    "/shop/..",
    "/shop%2Faccount",
    "/shop/_forge-assets/app",
    "/shop?x",
  ]) {
    await expect(buildMicrofrontends([{ ...mount, prefix }])).rejects.toThrow(
      "Invalid microfrontend mount prefix",
    );
  }
});
