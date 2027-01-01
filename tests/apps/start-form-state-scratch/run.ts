import assert from "node:assert/strict";
import { cp, mkdtemp, readdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "../tanstack-flight-proof/node_modules/playwright-core";
import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build";

const root = await mkdtemp(join(tmpdir(), "forge-start-form-state-"));
const pinned = join(import.meta.dir, "../tanstack-flight-proof");
try {
  await Promise.all([
    cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true }),
    cp(join(import.meta.dir, "decoder.ts"), join(root, "decoder.ts")),
    cp(join(pinned, "package.json"), join(root, "package.json")),
    symlink(join(pinned, "node_modules"), join(root, "node_modules"), "junction"),
  ]);
  const decoder = await Bun.build({
    entrypoints: [join(root, "decoder.ts")],
    outdir: join(root, "codec"),
    target: "node",
    conditions: ["react-server"],
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assert(decoder.success);
  const codec = await import(pathToFileURL(decoder.outputs[0]!.path).href);
  Object.assign(globalThis, { scratchDecode: codec.decode });

  const output = await buildTanStackStart({ root, outdir: "dist" });
  const { default: handler } = await import(pathToFileURL(output.serverEntry).href);
  const posts: string[] = [];
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch(request) {
      if (request.method === "POST") posts.push(new URL(request.url).pathname);
      return handler.fetch(request);
    },
  });
  try {
    console.log("Forge artifacts:", await readdir(join(root, "dist")));
    const initial = await fetch(server.url);
    const html = await initial.text();
    assert.equal(initial.status, 200);
    assert.match(html, /<output id="state">0<\/output>/);
    assert.match(html, /\$ACTION_REF_/);
    assert.match(html, /\$_TSR/);
    console.log("GET: ReactDOM form metadata and Router dehydration present");

    const browser = await chromium.launch({ channel: "chrome", timeout: 10_000 });
    try {
      const page = await browser.newPage();
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      // Skip hydration only on the initial GET to exercise a native form navigation.
      await page.route("**/_forge/start/**", (route) => route.abort());
      await page.goto(server.url.href);
      await page.unroute("**/_forge/start/**");
      errors.length = 0;
      const pending = page.waitForResponse((response) => response.request().method() === "POST");
      await page.getByRole("button", { name: "Increment" }).click();
      const response = await pending;
      assert.equal(response.status(), 200);
      const posted = await response.text();
      assert.match(posted, /<output id="state">1<\/output>/);
      assert.match(posted, /"trace":\["dispatch","decode","loader","render"\]/);
      assert.match(posted, /\$_TSR/);
      await page.waitForFunction(() => document.getElementById("hydrated")?.textContent === "yes");
      assert.equal(await page.locator("#state").textContent(), "1");
      assert.equal(await page.locator("#trace").textContent(), "dispatch,decode,loader");
      assert.deepEqual(posts, ["/"]);
      assert.equal(codec.mutations(), 1);
      assert.deepEqual(errors, []);
      console.log(
        "POST 200: dispatch,decode,loader,render; HTML state 1; hydrated state 1; 1 POST; 1 mutation; no browser errors",
      );
    } finally {
      await browser.close();
    }
  } finally {
    await server.stop(true);
  }
} finally {
  await rm(root, { recursive: true, force: true });
}
