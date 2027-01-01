import { expect, test } from "bun:test";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build.ts";

test("forwards Start's preload Link header option to the built server handler", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-preload-hints-test-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
    await rm(join(root, "src/server.ts"));
    await Bun.write(join(root, "package.json"), '{"type":"module"}');

    const { serverEntry, clientUrl } = await buildTanStackStart({ root, outdir: "dist" });
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const pageUrl = new URL("http://localhost/posts/first");
    const page = await handler.fetch(new Request(pageUrl), { responseLinkHeader: true });
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("Post: first");
    expect(page.headers.get("link")).toContain(`<${clientUrl}>; rel=modulepreload`);

    const ordinaryPage = await handler.fetch(new Request(pageUrl));
    expect(ordinaryPage.headers.get("link")).toBeNull();
    await ordinaryPage.text();

    const client = await handler.fetch(new Request(new URL(clientUrl, pageUrl)));
    expect(client.status).toBe(200);
    expect(client.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
