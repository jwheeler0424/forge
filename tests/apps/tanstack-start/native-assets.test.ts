import { expect, spyOn, test } from "bun:test";
import { existsSync, renameSync, writeFileSync } from "node:fs";
import { cp, mkdtemp, rm, symlink } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { inspect } from "node:util";

import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build.ts";
import { createStartAssets } from "../../../src/plugins/tanstack-start-assets.ts";

test("serves a fingerprinted PNG imported by a real Start browser entry", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-assets-test-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), {
      recursive: true,
    });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aB1sAAAAASUVORK5CYII=",
      "base64",
    );
    await Bun.write(join(root, "src/fixture.png"), png);
    await Bun.write(join(root, "src/note.txt"), "public raw note");
    const safeScript = Buffer.from("\uFEFFexport const value = 42;");
    await Bun.write(join(root, "src/safe.ts"), safeScript);
    await Bun.write(join(root, "src/safe.css"), ".public-probe { color: red; }");
    await Bun.write(
      join(root, "src/client.tsx"),
      `import { StartClient } from "@tanstack/react-start/client";
import { hydrateRoot } from "react-dom/client";
import image from "./fixture.png";
  import note from "./note.txt?raw";
  import source from "./safe.ts?raw";
  import sourceUrl from "./safe.ts?url";
  import stylesheet from "./safe.css?url";
  document.documentElement.dataset.assets = JSON.stringify({ note, source, sourceUrl, stylesheet });
document.documentElement.style.backgroundImage = "url(" + new URL(image, import.meta.url) + ")";
hydrateRoot(document, <StartClient />);`,
    );

    const { serverEntry, clientUrl } = await buildTanStackStart({
      root,
      outdir: "dist",
    });
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const pageUrl = new URL("http://localhost/posts/first");
    const page = await handler.fetch(new Request(pageUrl));
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain("Post: first");
    expect(html).toContain(clientUrl);
    const scriptUrl = new URL(clientUrl, pageUrl);
    const script = await handler.fetch(new Request(scriptUrl));
    expect(script.status).toBe(200);
    const scriptContents = await script.text();
    expect(scriptContents).toContain("public raw note");
    expect(scriptContents).toContain("export const value = 42;");
    const sourcePath = scriptContents.match(/["'](\/_forge\/start\/asset-[\w-]+\.ts)["']/)?.[1];
    expect(sourcePath).toBeDefined();
    expect(
      Buffer.from(
        await (await handler.fetch(new Request(new URL(sourcePath!, scriptUrl)))).arrayBuffer(),
      ),
    ).toEqual(safeScript);
    const cssPath = scriptContents.match(/["'](\/_forge\/start\/asset-[\w-]+\.css)["']/)?.[1];
    expect(cssPath).toBeDefined();
    expect(await (await handler.fetch(new Request(new URL(cssPath!, scriptUrl)))).text()).toContain(
      ".public-probe",
    );
    const imagePath = scriptContents.match(/["'](\/_forge\/start\/asset-[\w-]+\.png)["']/)?.[1];
    expect(imagePath).toBeDefined();
    const imageUrl = new URL(imagePath!, scriptUrl);
    expect(imageUrl.pathname).toMatch(/^\/_forge\/start\/asset-[\w-]+\.png$/);
    const image = await handler.fetch(new Request(imageUrl));
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toBe("image/png");
    expect(image.headers.get("cache-control")).toContain("immutable");
    expect(Buffer.from(await image.arrayBuffer())).toEqual(png);
    const head = await handler.fetch(new Request(imageUrl, { method: "HEAD" }));
    expect(head.status).toBe(200);
    expect(head.headers.get("content-type")).toBe("image/png");
    expect(await head.text()).toBe("");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects server-only assets referenced by a browser CSS URL", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-assets-test-"));
  const secret = "PRIVATE_CSS_URL_DISCLOSURE_MARKER";
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), {
      recursive: true,
    });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(join(root, "src/private.server.txt"), secret);
    await Bun.write(
      join(root, "src/probe.css"),
      'body { background: url("./private.server.txt"); }',
    );
    await Bun.write(
      join(root, "src/client.tsx"),
      'import css from "./probe.css?url"; document.documentElement.dataset.css = css;',
    );
    let error: unknown;
    try {
      await buildTanStackStart({ root, outdir: "dist" });
    } catch (caught) {
      error = caught;
    }
    expect(inspect(error, { depth: 20 })).not.toContain(secret);
    const publicDir = join(root, "dist/public");
    if (existsSync(publicDir)) {
      for await (const asset of new Bun.Glob("**/*").scan({
        cwd: publicDir,
        onlyFiles: true,
      })) {
        const contents = await Bun.file(join(publicDir, asset)).text();
        expect(contents).not.toContain(secret);
        expect(contents).not.toContain(Buffer.from(secret).toString("base64"));
      }
    }
    expect(error).toBeDefined();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Bun CSS build metadata records transitive and inlined assets", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-assets-test-"));
  try {
    await Bun.write(join(root, "entry.css"), '@import "./nested.css";');
    await Bun.write(join(root, "nested.css"), 'body { background: url("./private.server.txt"); }');
    await Bun.write(join(root, "private.server.txt"), "PRIVATE_CSS_METADATA_MARKER");
    const process = Bun.spawn(
      [
        Bun.which("bun")!,
        "build",
        join(root, "entry.css"),
        `--outdir=${join(root, "out")}`,
        `--metafile=${join(root, "meta.json")}`,
        "--abs-paths=metafile",
        "--loader=.txt:file",
      ],
      { stdout: "ignore", stderr: "pipe" },
    );
    const [exit, errors] = await Promise.all([process.exited, new Response(process.stderr).text()]);
    expect([exit, errors]).toEqual([0, ""]);
    const metadata = await Bun.file(join(root, "meta.json")).json();
    expect(Object.keys(metadata.inputs).map((path) => path.replaceAll("\\", "/"))).toContain(
      join(root, "private.server.txt").replaceAll("\\", "/"),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test.each([
  [
    "nested server-only",
    '@import "./nested.css";',
    "src/nested.css",
    'a { background: url("./private.server.txt"); }',
    "src/private.server.txt",
    /server-only file/,
  ],
  [
    "bare server-only stylesheet",
    '@import "private.server.css";',
    "src/private.server.css",
    ".private { content: 'PRIVATE_CSS_GRAPH_MARKER'; }",
    "",
    /server-only file/,
  ],
  [
    "bare traversal outside app",
    '@import "nested/../../../outside.css";',
    "../outside.css",
    ".private { content: 'PRIVATE_CSS_GRAPH_MARKER'; }",
    "",
    /hidden files|outside (?:its boundary|the app)/,
  ],
  [
    "hidden",
    'a { background: url("./.private.txt"); }',
    "src/.private.txt",
    "PRIVATE_CSS_GRAPH_MARKER",
    "",
    /hidden files/,
  ],
  [
    "hidden with query",
    'a { background: url("./.private.txt?v=1"); }',
    "src/.private.txt",
    "PRIVATE_CSS_GRAPH_MARKER",
    "",
    /hidden files/,
  ],
  [
    "outside app",
    'a { background: url("../../outside.txt"); }',
    "../outside.txt",
    "PRIVATE_CSS_GRAPH_MARKER",
    "",
    /outside (?:its boundary|the app)/,
  ],
  [
    "script source",
    'a { background: url("./private.js"); }',
    "src/private.js",
    'import "server-only"; export const secret = "PRIVATE_CSS_GRAPH_MARKER";',
    "",
    /could not build stylesheet/,
  ],
])(
  "rejects %s CSS URL dependencies without disclosing their contents",
  async (_name, css, file, contents, leaf, reason) => {
    const directory = await mkdtemp(join(import.meta.dir, ".native-assets-test-"));
    const root = join(directory, "app");
    const secret = "PRIVATE_CSS_GRAPH_MARKER";
    try {
      await cp(join(import.meta.dir, "src"), join(root, "src"), {
        recursive: true,
      });
      await Bun.write(join(root, "package.json"), '{"type":"module"}');
      await Bun.write(join(root, "src/probe.css"), css);
      await Bun.write(join(root, file), contents);
      if (leaf) await Bun.write(join(root, leaf), secret);
      await Bun.write(
        join(root, "src/client.tsx"),
        'import css from "./probe.css?url"; document.documentElement.dataset.css = css;',
      );
      let error: unknown;
      try {
        await buildTanStackStart({ root, outdir: "dist" });
      } catch (caught) {
        error = caught;
      }
      expect(inspect(error, { depth: 20 })).not.toContain(secret);
      const publicDir = join(root, "dist/public");
      if (existsSync(publicDir)) {
        for await (const asset of new Bun.Glob("**/*").scan({
          cwd: publicDir,
          onlyFiles: true,
        })) {
          const output = await Bun.file(join(publicDir, asset)).text();
          expect(output).not.toContain(secret);
          expect(output).not.toContain(Buffer.from(secret).toString("base64"));
        }
      }
      expect(inspect(error, { depth: 20 })).toMatch(reason);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
);

test.each(["server", "client"])(
  "reports unsupported public root CSS URLs in the %s build",
  async (target) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-assets-test-"));
    try {
      await cp(join(import.meta.dir, "src"), join(root, "src"), {
        recursive: true,
      });
      await Bun.write(join(root, "package.json"), '{"type":"module"}');
      const name = `forge-public-${crypto.randomUUID()}.png`;
      const secret = "PUBLIC_CSS_DIAGNOSTIC_MARKER";
      await Bun.write(join(root, "public", name), secret);
      await Bun.write(join(root, "src/probe.css"), `body { background: url("/${name}"); }`);
      await Bun.write(
        join(root, target === "server" ? "src/server.ts" : "src/client.tsx"),
        target === "server"
          ? 'import css from "./probe.css?url"; export default { fetch() { return new Response(css); } };'
          : 'import css from "./probe.css?url"; document.documentElement.dataset.css = css;',
      );
      let error: unknown;
      try {
        await buildTanStackStart({ root, outdir: "dist" });
      } catch (caught) {
        error = caught;
      }
      const diagnostics = inspect(error, { depth: 20 });
      expect(diagnostics).toMatch(/could not build stylesheet/);
      expect(diagnostics).not.toContain(secret);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

test.each(["?v=1", "#symbol"])("preserves CSS asset URL suffix %s", async (suffix) => {
  const root = await mkdtemp(join(import.meta.dir, ".native-assets-test-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), {
      recursive: true,
    });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"><symbol id="symbol">${" ".repeat(5000)}</symbol></svg>`;
    await Bun.write(join(root, "src/logo.svg"), svg);
    await Bun.write(
      join(root, "src/probe.css"),
      `body { background: url("./logo.svg${suffix}"); }`,
    );
    await Bun.write(
      join(root, "src/client.tsx"),
      'import css from "./probe.css?url"; document.documentElement.dataset.css = css;',
    );
    const { serverEntry, clientUrl } = await buildTanStackStart({
      root,
      outdir: "dist",
    });
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const script = await (
      await handler.fetch(new Request(new URL(clientUrl, "http://localhost")))
    ).text();
    const cssPath = script.match(/(\/_forge\/start\/asset-[\w-]+\.css)/)?.[1];
    expect(cssPath).toBeDefined();
    const cssUrl = new URL(cssPath!, "http://localhost");
    const css = await (await handler.fetch(new Request(cssUrl))).text();
    const reference = css.match(/url\(["']?([^"')]+)["']?\)/)?.[1];
    expect(reference).toBeDefined();
    expect(reference).toEndWith(suffix);
    const image = await handler.fetch(new Request(new URL(reference!, cssUrl)));
    expect(image.status).toBe(200);
    expect(await image.text()).toBe(svg);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test.each(["?v=1", "#x"])(
  "builds CSS URL imports with suffix %s and media metadata",
  async (suffix) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-assets-test-"));
    try {
      await cp(join(import.meta.dir, "src"), join(root, "src"), {
        recursive: true,
      });
      await Bun.write(join(root, "package.json"), '{"type":"module"}');
      await Bun.write(join(root, "src/base.css"), ".suffix-probe { color: red; }");
      await Bun.write(join(root, "src/probe.css"), `@import "./base.css${suffix}" screen;`);
      await Bun.write(
        join(root, "src/client.tsx"),
        'import css from "./probe.css?url"; document.documentElement.dataset.css = css;',
      );
      const { serverEntry, clientUrl } = await buildTanStackStart({ root, outdir: "dist" });
      const { default: handler } = await import(pathToFileURL(serverEntry).href);
      const script = await (
        await handler.fetch(new Request(new URL(clientUrl, "http://localhost")))
      ).text();
      const cssPath = script.match(/(\/_forge\/start\/asset-[\w-]+\.css)/)?.[1];
      expect(cssPath).toBeDefined();
      const css = await (
        await handler.fetch(new Request(new URL(cssPath!, "http://localhost")))
      ).text();
      expect(css).toContain(".suffix-probe");
      expect(css).toMatch(/@media\s+screen/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

test("builds CSS URL bare nested local and package imports", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-assets-test-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(join(root, "src/probe.css"), '@import "nested/base.css";');
    await Bun.write(
      join(root, "src/nested/base.css"),
      '@import "leaf.css"; @import "asset-fixture/theme.css"; @import "other-fixture/theme.css";',
    );
    await Bun.write(join(root, "src/nested/leaf.css"), ".local-leaf { color: red; }");
    await Bun.write(
      join(root, "src/nested/asset-fixture/theme.css"),
      ".local-choice { color: green; }",
    );
    await Bun.write(
      join(root, "node_modules/asset-fixture/package.json"),
      '{"exports":{"./theme.css":"./theme.css"}}',
    );
    await Bun.write(
      join(root, "node_modules/asset-fixture/theme.css"),
      ".package-choice { color: blue; }",
    );
    await Bun.write(
      join(root, "node_modules/other-fixture/package.json"),
      '{"exports":{"./theme.css":"./theme.css"}}',
    );
    await Bun.write(
      join(root, "node_modules/other-fixture/theme.css"),
      ".package-leaf { color: blue; }",
    );
    await Bun.write(
      join(root, "src/client.tsx"),
      'import css from "./probe.css?url"; document.documentElement.dataset.css = css;',
    );
    const direct = await Bun.build({ entrypoints: [join(root, "src/probe.css")] });
    expect(direct.success).toBe(true);
    const directCss = await direct.outputs.find((output) => output.path.endsWith(".css"))!.text();
    const { serverEntry, clientUrl } = await buildTanStackStart({ root, outdir: "dist" });
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const script = await (
      await handler.fetch(new Request(new URL(clientUrl, "http://localhost")))
    ).text();
    const cssPath = script.match(/(\/_forge\/start\/asset-[\w-]+\.css)/)?.[1];
    expect(cssPath).toBeDefined();
    const css = await (
      await handler.fetch(new Request(new URL(cssPath!, "http://localhost")))
    ).text();
    expect(css).toContain(".local-leaf");
    expect(css).toContain(".package-leaf");
    for (const marker of [".local-choice", ".package-choice"]) {
      expect(css.includes(marker)).toBe(directCss.includes(marker));
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test.each([true, false])(
  "matches Bun CSS URL local extension and index precedence (extension exists: %s)",
  async (hasExtension) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-assets-test-"));
    try {
      await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
      await Bun.write(join(root, "package.json"), '{"type":"module"}');
      await Bun.write(join(root, "src/probe.css"), '@import "theme";');
      await Bun.write(join(root, "src/theme/index.css"), ".index-choice { color: red; }");
      if (hasExtension)
        await Bun.write(join(root, "src/theme.css"), ".extension-choice { color: blue; }");
      await Bun.write(
        join(root, "src/client.tsx"),
        'import css from "./probe.css?url"; document.documentElement.dataset.css = css;',
      );
      const direct = await Bun.build({ entrypoints: [join(root, "src/probe.css")] });
      expect(direct.success).toBe(true);
      const directCss = await direct.outputs.find((output) => output.path.endsWith(".css"))!.text();
      expect(directCss).toContain(hasExtension ? ".extension-choice" : ".index-choice");
      const { serverEntry, clientUrl } = await buildTanStackStart({ root, outdir: "dist" });
      const { default: handler } = await import(pathToFileURL(serverEntry).href);
      const script = await (
        await handler.fetch(new Request(new URL(clientUrl, "http://localhost")))
      ).text();
      const cssPath = script.match(/(\/_forge\/start\/asset-[\w-]+\.css)/)?.[1];
      expect(cssPath).toBeDefined();
      const css = await (
        await handler.fetch(new Request(new URL(cssPath!, "http://localhost")))
      ).text();
      for (const marker of [".index-choice", ".extension-choice"]) {
        expect(css.includes(marker)).toBe(directCss.includes(marker));
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

test.each(["app symlink", "package symlink", "package traversal", "package export symlink"])(
  "rejects CSS URL bare imports through %s without disclosure",
  async (kind) => {
    const directory = await mkdtemp(join(import.meta.dir, ".native-assets-test-"));
    const root = join(directory, "app");
    const secret = "PRIVATE_BARE_CSS_BOUNDARY_MARKER";
    try {
      await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
      await Bun.write(join(root, "package.json"), '{"type":"module"}');
      await Bun.write(join(directory, "outside/secret.css"), `.secret { content: "${secret}"; }`);
      const packageRoot = join(root, "node_modules/asset-fixture");
      if (kind === "app symlink") {
        await symlink(join(directory, "outside"), join(root, "src/linked"), "junction");
        await Bun.write(join(root, "src/probe.css"), '@import "linked/secret.css";');
      } else {
        await Bun.write(
          join(packageRoot, "package.json"),
          '{"exports":{"./style.css":"./style.css","./escape.css":"./linked/secret.css"}}',
        );
        await Bun.write(join(root, "src/probe.css"), '@import "asset-fixture/style.css";');
        if (kind === "package export symlink") {
          await Bun.write(join(root, "src/secret.css"), `.secret { content: "${secret}"; }`);
          await symlink(join(root, "src"), join(packageRoot, "linked"), "junction");
          await Bun.write(join(packageRoot, "style.css"), '@import "asset-fixture/escape.css";');
        } else if (kind === "package symlink") {
          await symlink(join(directory, "outside"), join(packageRoot, "linked"), "junction");
          await Bun.write(join(packageRoot, "style.css"), '@import "linked/secret.css";');
        } else {
          await Bun.write(
            join(root, "node_modules/secret.css"),
            `.secret { content: "${secret}"; }`,
          );
          await Bun.write(join(packageRoot, "style.css"), '@import "../secret.css";');
        }
      }
      await Bun.write(
        join(root, "src/client.tsx"),
        'import css from "./probe.css?url"; document.documentElement.dataset.css = css;',
      );
      let error: unknown;
      try {
        await buildTanStackStart({ root, outdir: "dist" });
      } catch (caught) {
        error = caught;
      }
      const diagnostics = inspect(error, { depth: 20 });
      expect(error).toBeDefined();
      expect(diagnostics).toMatch(/outside (?:its boundary|the app|its package)/);
      expect(diagnostics).not.toContain(secret);
      const publicDir = join(root, "dist/public");
      if (existsSync(publicDir)) {
        for await (const asset of new Bun.Glob("**/*").scan({ cwd: publicDir, onlyFiles: true })) {
          const output = await Bun.file(join(publicDir, asset)).text();
          expect(output).not.toContain(secret);
          expect(output).not.toContain(Buffer.from(secret).toString("base64"));
        }
      }
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
);

test.each(["direct", "symlink"])(
  "rejects hidden package CSS URL directories through %s paths without disclosing their contents",
  async (kind) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-assets-test-"));
    const secret = "PRIVATE_PACKAGE_CSS_DIRECTORY_MARKER";
    try {
      await cp(join(import.meta.dir, "src"), join(root, "src"), {
        recursive: true,
      });
      await Bun.write(join(root, "package.json"), '{"type":"module"}');
      await Bun.write(
        join(root, "node_modules/asset-fixture/package.json"),
        '{"exports":{"./style.css":"./style.css"}}',
      );
      await Bun.write(
        join(root, "node_modules/asset-fixture/style.css"),
        `body { background: url("./${kind === "direct" ? ".private" : "visible"}/secret.txt"); }`,
      );
      await Bun.write(join(root, "node_modules/asset-fixture/.private/secret.txt"), secret);
      if (kind === "symlink") {
        await symlink(
          join(root, "node_modules/asset-fixture/.private"),
          join(root, "node_modules/asset-fixture/visible"),
          "junction",
        );
      }
      await Bun.write(
        join(root, "src/client.tsx"),
        'import css from "asset-fixture/style.css?url"; document.documentElement.dataset.css = css;',
      );
      let error: unknown;
      try {
        await buildTanStackStart({ root, outdir: "dist" });
      } catch (caught) {
        error = caught;
      }
      const diagnostics = inspect(error, { depth: 20 });
      expect(diagnostics).not.toContain(secret);
      expect(diagnostics).not.toContain(Buffer.from(secret).toString("base64"));
      const publicDir = join(root, "dist/public");
      if (existsSync(publicDir)) {
        for await (const asset of new Bun.Glob("**/*").scan({
          cwd: publicDir,
          onlyFiles: true,
        })) {
          const output = await Bun.file(join(publicDir, asset)).text();
          expect(output).not.toContain(secret);
          expect(output).not.toContain(Buffer.from(secret).toString("base64"));
        }
      }
      expect(diagnostics).toMatch(/hidden files/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

test("publishes safe package browser targets and CSS URL images", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-assets-test-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), {
      recursive: true,
    });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(
      join(root, "node_modules/asset-fixture/package.json"),
      JSON.stringify({
        type: "module",
        exports: {
          "./browser": "./server.browser.js",
          "./style.css": "./style.css",
        },
      }),
    );
    await Bun.write(
      join(root, "node_modules/asset-fixture/server.browser.js"),
      "export const value = 42;",
    );
    await Bun.write(join(root, "node_modules/asset-fixture/style.css"), '@import "./nested.css";');
    await Bun.write(
      join(root, "node_modules/asset-fixture/nested.css"),
      '@import "other-fixture/theme.css"; body { background: url("./image.png"); } @font-face { font-family: Fixture; src: url("./font.woff2"); }',
    );
    await Bun.write(
      join(root, "node_modules/other-fixture/package.json"),
      '{"exports":{"./theme.css":"./theme.css"}}',
    );
    await Bun.write(
      join(root, "node_modules/other-fixture/theme.css"),
      ".package-theme { color: red; }",
    );
    const image = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aB1sAAAAASUVORK5CYII=",
      "base64",
    );
    await Bun.write(join(root, "node_modules/asset-fixture/image.png"), image);
    const font = Buffer.from("SAFE_FONT_FIXTURE");
    await Bun.write(join(root, "node_modules/asset-fixture/font.woff2"), font);
    await Bun.write(
      join(root, "src/client.tsx"),
      'import source from "asset-fixture/browser?url"; import css from "asset-fixture/style.css?url"; document.documentElement.dataset.assets = JSON.stringify({ source, css });',
    );
    const { serverEntry, clientUrl } = await buildTanStackStart({
      root,
      outdir: "dist",
    });
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const script = await (
      await handler.fetch(new Request(new URL(clientUrl, "http://localhost")))
    ).text();
    const cssPath = script.match(/(\/_forge\/start\/asset-[\w-]+\.css)/)?.[1];
    const sourcePath = script.match(/(\/_forge\/start\/asset-[\w-]+\.js)/)?.[1];
    expect(cssPath).toBeDefined();
    expect(sourcePath).toBeDefined();
    expect(
      await (await handler.fetch(new Request(new URL(sourcePath!, "http://localhost")))).text(),
    ).toBe("export const value = 42;");
    const css = await (
      await handler.fetch(new Request(new URL(cssPath!, "http://localhost")))
    ).text();
    expect(css).toContain(".package-theme");
    const imageReference = css.match(/url\(["']?([^"')]+)["']?\)/)?.[1];
    expect(imageReference).toBeDefined();
    const imageUrl = new URL(imageReference!, new URL(cssPath!, "http://localhost"));
    const response =
      imageUrl.protocol === "data:"
        ? await fetch(imageUrl)
        : await handler.fetch(new Request(imageUrl));
    expect(Buffer.from(await response.arrayBuffer())).toEqual(image);
    const fontReference = [...css.matchAll(/url\(["']?([^"')]+)["']?\)/g)]
      .map((match) => match[1]!)
      .find((reference) => reference.includes(".woff2"));
    expect(fontReference).toBeDefined();
    const fontResponse = await handler.fetch(
      new Request(new URL(fontReference!, new URL(cssPath!, "http://localhost"))),
    );
    expect(Buffer.from(await fontResponse.arrayBuffer())).toEqual(font);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("does not publish asset bytes mutated during the CSS build", async () => {
  const directory = await mkdtemp(join(import.meta.dir, ".native-assets-test-"));
  const root = join(directory, "app");
  const secret = "PRIVATE_CSS_RACE_DISCLOSURE_MARKER";
  const stylesheet = join(root, "entry.css");
  try {
    await Bun.write(join(root, "safe/image.png"), "SAFE_IMAGE");
    await Bun.write(join(root, "secret.png"), secret);
    await Bun.write(stylesheet, 'a { background: url("./safe/image.png"); }');
    await Bun.write(join(root, "entry.js"), 'import css from "./entry.css?url"; console.log(css);');
    const assets = createStartAssets({
      root,
      prefix: "/assets/",
      isServerModule: (path) => /(?:^|\/)server(?:\/|\.|$)|\.server\./.test(path),
      readScriptSource: async (path) => Bun.file(path).text(),
      isSafeScriptSource: async () => true,
    });
    const spawn = Bun.spawn;
    let swapped = false;
    const mock = spyOn(Bun, "spawn").mockImplementation((...args) => {
      if (!Array.isArray(args[0])) throw new Error("Expected spawn arguments");
      swapped = true;
      writeFileSync(stylesheet, 'a { background: url("./secret.png"); }');
      const child = spawn(args[0], args[1] as Bun.Spawn.SpawnOptions<"ignore", "pipe", "pipe">);
      const exited = child.exited.then((code) => {
        writeFileSync(stylesheet, 'a { background: url("./safe/image.png"); }');
        return code;
      });
      return new Proxy(child, {
        get(target, property) {
          return property === "exited" ? exited : Reflect.get(target, property, target);
        },
      });
    });
    try {
      await Bun.build({ entrypoints: [join(root, "entry.js")], plugins: [assets.plugin(true)] });
    } finally {
      mock.mockRestore();
    }
    expect(swapped).toBe(true);
    for (const asset of assets.files.values()) {
      const output = await asset.output.text();
      expect(output).not.toContain(secret);
      expect(output).not.toContain(Buffer.from(secret).toString("base64"));
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("rejects an alias redirected outside the app during the CSS build", async () => {
  const directory = await mkdtemp(join(import.meta.dir, ".native-assets-test-"));
  const root = join(directory, "app");
  const secret = "PRIVATE_CSS_ALIAS_RACE_MARKER";
  const link = join(root, "linked");
  const saved = join(root, "saved-link");
  const attack = join(root, "attack-link");
  try {
    await Bun.write(join(root, "safe/image.png"), "SAFE_IMAGE");
    await Bun.write(join(directory, "outside/image.png"), secret);
    await Bun.write(join(root, "entry.css"), 'a { background: url("./linked/image.png"); }');
    await Bun.write(join(root, "entry.js"), 'import css from "./entry.css?url"; console.log(css);');
    await symlink(join(root, "safe"), link, "junction");
    await symlink(join(directory, "outside"), attack, "junction");
    const assets = createStartAssets({
      root,
      prefix: "/assets/",
      isServerModule: () => false,
      readScriptSource: async (path) => Bun.file(path).text(),
      isSafeScriptSource: async () => true,
    });
    const spawn = Bun.spawn;
    let swapped = false;
    const mock = spyOn(Bun, "spawn").mockImplementation((...args) => {
      if (!Array.isArray(args[0])) throw new Error("Expected spawn arguments");
      swapped = true;
      renameSync(link, saved);
      renameSync(attack, link);
      const child = spawn(args[0], args[1] as Bun.Spawn.SpawnOptions<"ignore", "pipe", "pipe">);
      const exited = child.exited.then((code) => {
        renameSync(link, attack);
        renameSync(saved, link);
        return code;
      });
      return new Proxy(child, {
        get(target, property) {
          return property === "exited" ? exited : Reflect.get(target, property, target);
        },
      });
    });
    let error: unknown;
    try {
      await Bun.build({ entrypoints: [join(root, "entry.js")], plugins: [assets.plugin(true)] });
    } catch (caught) {
      error = caught;
    } finally {
      mock.mockRestore();
    }
    expect(swapped).toBe(true);
    expect(error).toBeDefined();
    expect(inspect(error, { depth: 20 })).not.toContain(secret);
    expect(assets.files.size).toBe(0);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("uses pinned dependency bytes after the source changes", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-assets-test-"));
  const image = join(root, "image.png");
  const secret = "PRIVATE_CSS_DEPENDENCY_RACE_MARKER";
  try {
    await Bun.write(image, "SAFE_IMAGE");
    await Bun.write(join(root, "entry.css"), 'a { background: url("./image.png"); }');
    await Bun.write(join(root, "entry.js"), 'import css from "./entry.css?url"; console.log(css);');
    const assets = createStartAssets({
      root,
      prefix: "/assets/",
      isServerModule: () => false,
      readScriptSource: async (path) => Bun.file(path).text(),
      isSafeScriptSource: async () => true,
    });
    const spawn = Bun.spawn;
    let changed = false;
    const mock = spyOn(Bun, "spawn").mockImplementation((...args) => {
      if (!Array.isArray(args[0])) throw new Error("Expected spawn arguments");
      const options = args[1] as Bun.Spawn.SpawnOptions<"ignore", "pipe", "pipe">;
      const ipc = options.ipc!;
      options.ipc = (message, child) =>
        ipc(
          message,
          new Proxy(child, {
            get(target, property) {
              if (property === "send")
                return (response: { path?: string }) => {
                  if (response.path === image) {
                    changed = true;
                    writeFileSync(image, secret);
                  }
                  return target.send(response);
                };
              return Reflect.get(target, property, target);
            },
          }),
        );
      return spawn(args[0], options);
    });
    try {
      await Bun.build({ entrypoints: [join(root, "entry.js")], plugins: [assets.plugin(true)] });
    } finally {
      mock.mockRestore();
    }
    expect(changed).toBe(true);
    for (const asset of assets.files.values()) {
      const output = await asset.output.text();
      expect(output).not.toContain(secret);
      expect(output).not.toContain(Buffer.from(secret).toString("base64"));
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test.each([
  [".private", /hidden files/],
  ["server", /server-only file/],
])("rejects requested app CSS dependency alias %s", async (alias, reason) => {
  const root = await mkdtemp(join(import.meta.dir, ".native-assets-test-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), {
      recursive: true,
    });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(join(root, "src/visible/image.png"), "SAFE_IMAGE");
    await symlink(join(root, "src/visible"), join(root, "src", alias), "junction");
    await Bun.write(
      join(root, "src/probe.css"),
      `body { background: url("./${alias}/image.png"); }`,
    );
    await Bun.write(
      join(root, "src/client.tsx"),
      'import css from "./probe.css?url"; document.documentElement.dataset.css = css;',
    );
    await expect(buildTanStackStart({ root, outdir: "dist" })).rejects.toThrow(reason);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test.each([
  [".private", /hidden files/],
  ["server", /server-only file/],
])("rejects requested app stylesheet alias %s", async (alias, reason) => {
  const root = await mkdtemp(join(import.meta.dir, ".native-assets-test-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(join(root, "src/visible/style.css"), "body { color: red; }");
    await symlink(join(root, "src/visible"), join(root, "src", alias), "junction");
    await Bun.write(
      join(root, "src/client.tsx"),
      `import css from "./${alias}/style.css?url"; document.documentElement.dataset.css = css;`,
    );
    await expect(buildTanStackStart({ root, outdir: "dist" })).rejects.toThrow(reason);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test.each(["app", "package"])(
  "rejects CSS dependencies that escape the %s boundary through a symlink",
  async (kind) => {
    const directory = await mkdtemp(join(import.meta.dir, ".native-assets-test-"));
    const root = join(directory, "app");
    const secret = "PRIVATE_CSS_SYMLINK_MARKER";
    try {
      await cp(join(import.meta.dir, "src"), join(root, "src"), {
        recursive: true,
      });
      await Bun.write(join(root, "package.json"), '{"type":"module"}');
      const target = kind === "app" ? join(directory, "outside") : join(root, "src/outside");
      await Bun.write(join(target, "private.txt"), secret);
      const parent = kind === "app" ? join(root, "src") : join(root, "node_modules/asset-fixture");
      await Bun.write(
        join(parent, "style.css"),
        'body { background: url("./linked/private.txt"); }',
      );
      if (kind === "package")
        await Bun.write(join(parent, "package.json"), '{"exports":{"./style.css":"./style.css"}}');
      await symlink(target, join(parent, "linked"), "junction");
      const specifier = kind === "app" ? "./style.css?url" : "asset-fixture/style.css?url";
      await Bun.write(
        join(root, "src/client.tsx"),
        `import css from ${JSON.stringify(specifier)}; document.documentElement.dataset.css = css;`,
      );
      let error: unknown;
      try {
        await buildTanStackStart({ root, outdir: "dist" });
      } catch (caught) {
        error = caught;
      }
      expect(inspect(error, { depth: 20 })).not.toContain(secret);
      const publicDir = join(root, "dist/public");
      if (existsSync(publicDir)) {
        for await (const asset of new Bun.Glob("**/*").scan({
          cwd: publicDir,
          onlyFiles: true,
        })) {
          const output = await Bun.file(join(publicDir, asset)).text();
          expect(output).not.toContain(secret);
          expect(output).not.toContain(Buffer.from(secret).toString("base64"));
        }
      }
      expect(error).toBeDefined();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
);

test.each([
  ["browser", "keys.server.js"],
  ["server", "keys.server.js"],
  ["browser", "server/server.browser.js"],
  ["server", "server/server.browser.js"],
])(
  "rejects a server-only package URL imported by the %s build from %s",
  async (environment, target) => {
    const root = await mkdtemp(join(import.meta.dir, ".native-assets-test-"));
    const secret = "123456";
    try {
      await cp(join(import.meta.dir, "src"), join(root, "src"), {
        recursive: true,
      });
      await Bun.write(join(root, "package.json"), '{"type":"module"}');
      await Bun.write(
        join(root, "node_modules/asset-fixture/package.json"),
        JSON.stringify({ type: "module", exports: { "./keys": `./${target}` } }),
      );
      await Bun.write(
        join(root, "node_modules/asset-fixture", target),
        `export const secret = ${secret};`,
      );
      const entry = environment === "browser" ? "client.tsx" : "server.ts";
      await Bun.write(
        join(root, "src", entry),
        environment === "browser"
          ? 'import url from "asset-fixture/keys?url"; document.documentElement.dataset.url = url;'
          : 'import url from "asset-fixture/keys?url"; export default { fetch() { return new Response(url); } };',
      );
      let error: unknown;
      try {
        await buildTanStackStart({ root, outdir: "dist" });
      } catch (caught) {
        error = caught;
      }
      expect(inspect(error, { depth: 20 })).not.toContain(secret);
      const publicDir = join(root, "dist/public");
      if (existsSync(publicDir)) {
        for await (const asset of new Bun.Glob("**/*").scan({
          cwd: publicDir,
          onlyFiles: true,
        })) {
          const contents = await Bun.file(join(publicDir, asset)).text();
          expect(contents).not.toContain(secret);
          expect(contents).not.toContain(Buffer.from(`secret = ${secret}`).toString("base64"));
        }
      }
      expect(error).toBeDefined();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

test("rejects URL publication from the server-only package", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-assets-test-"));
  const secret = "987654321";
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), {
      recursive: true,
    });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(
      join(root, "node_modules/server-only/package.json"),
      '{"exports":"./index.js"}',
    );
    await Bun.write(
      join(root, "node_modules/server-only/index.js"),
      `export const secret = ${secret};`,
    );
    await Bun.write(
      join(root, "src/client.tsx"),
      'import url from "server-only?url"; document.documentElement.dataset.url = url;',
    );
    let error: unknown;
    try {
      await buildTanStackStart({ root, outdir: "dist" });
    } catch (caught) {
      error = caught;
    }
    expect(inspect(error, { depth: 20 })).not.toContain(secret);
    const publicDir = join(root, "dist/public");
    if (existsSync(publicDir)) {
      for await (const asset of new Bun.Glob("**/*").scan({
        cwd: publicDir,
        onlyFiles: true,
      })) {
        expect(await Bun.file(join(publicDir, asset)).text()).not.toContain(secret);
      }
    }
    expect(error).toBeDefined();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("does not include CSS source in child build errors", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-assets-test-"));
  const secret = "PRIVATE_CSS_ERROR_MARKER";
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), {
      recursive: true,
    });
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(join(root, "src/probe.css"), `@import "./missing.css"; /* ${secret} */`);
    await Bun.write(
      join(root, "src/client.tsx"),
      'import css from "./probe.css?url"; document.documentElement.dataset.css = css;',
    );
    let error: unknown;
    try {
      await buildTanStackStart({ root, outdir: "dist" });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeDefined();
    expect(inspect(error, { depth: 20 })).not.toContain(secret);
    const publicDir = join(root, "dist/public");
    if (existsSync(publicDir)) {
      for await (const asset of new Bun.Glob("**/*").scan({
        cwd: publicDir,
        onlyFiles: true,
      })) {
        expect(await Bun.file(join(publicDir, asset)).text()).not.toContain(secret);
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
