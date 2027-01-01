import { expect, test } from "bun:test";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build.ts";

test("serves a fingerprinted PNG imported by a real Start browser entry", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-assets-test-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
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

    const { serverEntry, clientUrl } = await buildTanStackStart({ root, outdir: "dist" });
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
