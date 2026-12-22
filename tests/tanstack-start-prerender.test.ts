import { expect, test } from "bun:test";
import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { prerenderStartPaths } from "../src/plugins/tanstack-start-prerender.ts";

async function withOutput(run: (outdir: string) => Promise<void>) {
  const outdir = await mkdtemp(join(tmpdir(), "forge-start-prerender-"));
  try {
    await run(outdir);
  } finally {
    await rm(outdir, { recursive: true, force: true });
  }
}

function html(body: string) {
  return new Response(body, {
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

test("prerenders only explicit paths through a built default fetch handler", async () => {
  await withOutput(async (outdir) => {
    const serverEntry = join(outdir, "server.mjs");
    await writeFile(
      serverEntry,
      `export default {
      prefix: "<!doctype html>",
      async fetch(request) {
        const { pathname } = new URL(request.url);
        return new Response(this.prefix + pathname, {
          headers: { "content-type": request.method === "GET" &&
            request.headers.get("accept") === "text/html" ? "text/html; charset=utf-8" : "text/plain" },
        });
      },
    };`,
    );
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    await mkdir(join(outdir, "public"));
    await writeFile(join(outdir, "public", "client.js"), "client asset");

    await prerenderStartPaths({ outdir, handler, paths: ["/", "/posts/42/"] });

    expect(await readFile(join(outdir, "public", "index.html"), "utf8")).toBe(
      "<!doctype html>/",
    );
    expect(
      await readFile(
        join(outdir, "public", "posts", "42", "index.html"),
        "utf8",
      ),
    ).toBe("<!doctype html>/posts/42/");
    expect(await readFile(join(outdir, "public", "client.js"), "utf8")).toBe(
      "client asset",
    );
    await expect(
      access(join(outdir, "public", "posts", "index.html")),
    ).rejects.toThrow();
  });
});

test("rejects unsafe and colliding paths before calling the handler", async () => {
  await withOutput(async (outdir) => {
    const handler = {
      fetch: () => {
        throw new Error("unexpected fetch");
      },
    };
    for (const path of [
      "",
      "relative",
      "https://example.test/",
      "//example.test/",
      "/a//b",
      "/a/../b",
      "/a/./b",
      "/%2e%2e/escape",
      "/foo%2fbar",
      "/a\\b",
      "/a?query",
      "/a#hash",
      "/posts/$id",
      "/trail.",
      "/NUL.txt",
      "/C:drive",
      "/a\n",
    ]) {
      await expect(
        prerenderStartPaths({ outdir, handler, paths: ["/valid", path] }),
      ).rejects.toThrow("Invalid Start prerender path");
    }
    for (const paths of [
      ["/posts", "/posts/"],
      ["/Posts", "/posts"],
      ["/", "/index.html/nested"],
    ]) {
      await expect(
        prerenderStartPaths({ outdir, handler, paths }),
      ).rejects.toThrow("collision");
    }
    await expect(access(join(outdir, "public"))).rejects.toThrow();
  });
});

test("does not write redirects, non-200 responses, or non-HTML bodies", async () => {
  await withOutput(async (outdir) => {
    for (const [response, reason] of [
      [
        new Response(null, {
          status: 302,
          headers: { location: "/elsewhere" },
        }),
        "redirect (302)",
      ],
      [new Response(null, { status: 304 }), "HTTP 304"],
      [new Response(null, { status: 204 }), "HTTP 204"],
      [new Response("not found", { status: 404 }), "HTTP 404"],
      [new Response("broken", { status: 500 }), "HTTP 500"],
      [Response.json({ ok: true }), "expected text/html"],
      [
        new Response("wrong type", {
          headers: { "content-type": "text/html-extra" },
        }),
        "expected text/html",
      ],
    ] as const) {
      const handler = { fetch: () => response };
      await expect(
        prerenderStartPaths({ outdir, handler, paths: ["/requested"] }),
      ).rejects.toThrow(reason);
    }
    await expect(
      access(join(outdir, "public", "requested", "index.html")),
    ).rejects.toThrow();
    await expect(
      access(join(outdir, "public", "elsewhere", "index.html")),
    ).rejects.toThrow();
  });
});

test("protects existing files and refuses symlinked output directories", async () => {
  await withOutput(async (outdir) => {
    const publicDir = join(outdir, "public");
    const outsidePublic = join(outdir, "other-output");
    await mkdir(publicDir);
    await mkdir(outsidePublic);
    await writeFile(join(publicDir, "index.html"), "existing page");
    await writeFile(join(publicDir, "asset"), "existing asset");
    await symlink(outsidePublic, join(publicDir, "linked"), "junction");

    const handler = {
      fetch: () => {
        throw new Error("unexpected fetch");
      },
    };
    for (const path of ["/", "/asset", "/linked/page"]) {
      await expect(
        prerenderStartPaths({ outdir, handler, paths: ["/valid", path] }),
      ).rejects.toThrow("Start prerender output");
    }
    expect(await readFile(join(publicDir, "index.html"), "utf8")).toBe(
      "existing page",
    );
    expect(await readFile(join(publicDir, "asset"), "utf8")).toBe(
      "existing asset",
    );
    await expect(access(join(outsidePublic, "page"))).rejects.toThrow();
  });
});

test("does not overwrite a file created after output preflight", async () => {
  await withOutput(async (outdir) => {
    const publicDir = join(outdir, "public");
    const dest = join(publicDir, "index.html");
    await mkdir(publicDir);
    const handler = {
      async fetch() {
        await writeFile(dest, "late asset");
        return html("prerendered page");
      },
    };

    await expect(
      prerenderStartPaths({ outdir, handler, paths: ["/"] }),
    ).rejects.toThrow("Start prerender output");
    expect(await readFile(dest, "utf8")).toBe("late asset");
  });
});
