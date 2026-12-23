import { expect, jest, test } from "bun:test";
import { access, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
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

test("rejects and cancels oversized streamed responses", async () => {
  await withOutput(async (outdir) => {
    let cancelled = false;
    let request: Request | undefined;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(8 * 1024 * 1024 + 1));
      },
      cancel() {
        cancelled = true;
      },
    });
    const handler = {
      fetch(received: Request) {
        request = received;
        return new Response(body, {
          headers: { "content-type": "text/html", "content-length": "1" },
        });
      },
    };
    await expect(prerenderStartPaths({ outdir, handler, paths: ["/"] })).rejects.toThrow(
      "response body exceeds",
    );
    expect(cancelled).toBe(true);
    expect(request?.signal.aborted).toBe(true);
    await expect(access(join(outdir, "public", "index.html"))).rejects.toThrow();
  });
});

test("accepts a response exactly at the byte limit across chunks", async () => {
  await withOutput(async (outdir) => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(4 * 1024 * 1024).fill(65));
        controller.enqueue(new Uint8Array(4 * 1024 * 1024).fill(66));
        controller.close();
      },
    });
    const handler = {
      fetch: () => new Response(body, { headers: { "content-type": "text/html" } }),
    };
    await prerenderStartPaths({ outdir, handler, paths: ["/"] });
    const output = await readFile(join(outdir, "public", "index.html"));
    expect(output.byteLength).toBe(8 * 1024 * 1024);
    expect(output[0]).toBe(65);
    expect(output[output.length - 1]).toBe(66);
  });
});

test("bounds the work of reading tiny response chunks", async () => {
  await withOutput(async (outdir) => {
    let cancelled = false;
    let chunks = 0;
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          if (chunks++ < 16_385) controller.enqueue(new Uint8Array(1));
          else controller.close();
        },
        cancel() {
          cancelled = true;
        },
      },
      { highWaterMark: 0 },
    );
    const handler = {
      fetch: () => new Response(body, { headers: { "content-type": "text/html" } }),
    };
    await expect(prerenderStartPaths({ outdir, handler, paths: ["/"] })).rejects.toThrow(
      "response chunks exceeds",
    );
    expect(cancelled).toBe(true);
    await expect(access(join(outdir, "public", "index.html"))).rejects.toThrow();
  });
});

test("rejects excessive collected links even when they are duplicates", async () => {
  await withOutput(async (outdir) => {
    const handler = {
      fetch: () => html('<a href="/same">link</a>'.repeat(10_001)),
    };
    await expect(
      prerenderStartPaths({ outdir, handler, paths: ["/"], crawlLinks: true }),
    ).rejects.toThrow("collected links exceeds");
    await expect(access(join(outdir, "public", "index.html"))).rejects.toThrow();
  });
});

test("times out handlers and cancels responses that arrive late", async () => {
  await withOutput(async (outdir) => {
    jest.useFakeTimers();
    try {
      const started = Promise.withResolvers<Request>();
      const pending = Promise.withResolvers<Response>();
      const handler = {
        fetch(request: Request) {
          started.resolve(request);
          return pending.promise;
        },
      };
      const operation = prerenderStartPaths({ outdir, handler, paths: ["/"] });
      const assertion = expect(operation).rejects.toThrow("timed out");
      const request = await started.promise;
      await jest.advanceTimersByTimeAsync(30_000);
      await assertion;
      expect(request.signal.aborted).toBe(true);
      let cancelled = false;
      pending.resolve(
        new Response(
          new ReadableStream({
            cancel() {
              cancelled = true;
            },
          }),
        ),
      );
      await Promise.resolve();
      await Promise.resolve();
      expect(cancelled).toBe(true);
      await expect(access(join(outdir, "public", "index.html"))).rejects.toThrow();
    } finally {
      jest.useRealTimers();
    }
  });
});

test("times out and cancels stalled response bodies without waiting for cancellation", async () => {
  await withOutput(async (outdir) => {
    jest.useFakeTimers();
    try {
      const started = Promise.withResolvers<void>();
      let cancelled = false;
      let request: Request | undefined;
      const body = new ReadableStream<Uint8Array>(
        {
          pull() {
            started.resolve();
          },
          cancel() {
            cancelled = true;
            return new Promise<void>(() => {});
          },
        },
        { highWaterMark: 0 },
      );
      const handler = {
        fetch(received: Request) {
          request = received;
          return new Response(body, {
            headers: { "content-type": "text/html" },
          });
        },
      };
      const operation = prerenderStartPaths({ outdir, handler, paths: ["/"] });
      const assertion = expect(operation).rejects.toThrow("timed out");
      await started.promise;
      await jest.advanceTimersByTimeAsync(30_000);
      await assertion;
      expect(request?.signal.aborted).toBe(true);
      expect(cancelled).toBe(true);
      await expect(access(join(outdir, "public", "index.html"))).rejects.toThrow();
    } finally {
      jest.useRealTimers();
    }
  });
});

test("cancels discarded redirect and error response bodies", async () => {
  for (const status of [302, 404, 200]) {
    await withOutput(async (outdir) => {
      let cancelled = false;
      const body = new ReadableStream<Uint8Array>({
        cancel() {
          cancelled = true;
          return new Promise<void>(() => {});
        },
      });
      const handler = {
        fetch: () =>
          new Response(body, {
            status,
            headers: {
              location: "https://outside.test/",
              "content-type": "text/plain",
            },
          }),
      };
      await expect(
        prerenderStartPaths({
          outdir,
          handler,
          paths: ["/"],
          crawlLinks: true,
        }),
      ).rejects.toThrow();
      expect(cancelled).toBe(true);
      await expect(access(join(outdir, "public", "index.html"))).rejects.toThrow();
    });
  }
});

test("crawls same-origin HTML anchors in deterministic order", async () => {
  await withOutput(async (outdir) => {
    const visited: string[] = [];
    const handler = {
      fetch(request: Request) {
        const path = new URL(request.url).pathname;
        visited.push(path);
        return html(
          path === "/"
            ? `<link rel="stylesheet" href="/styles.css"><a href="/z#part">Z</a><a href='/a?x=1&amp;y=2'>A</a><a href="https://other.test/no">offsite</a><script>"<a href='/fake'>"</script>`
            : "<p>page</p>",
        );
      },
    };

    await prerenderStartPaths({
      outdir,
      handler,
      paths: ["/"],
      crawlLinks: true,
    });

    expect(visited).toEqual(["/", "/a", "/z"]);
    expect(await readFile(join(outdir, "public", "a", "index.html"), "utf8")).toBe("<p>page</p>");
  });
});

test("follows bounded same-origin redirects and resolves links from the final URL", async () => {
  await withOutput(async (outdir) => {
    const visited: string[] = [];
    const handler = {
      fetch(request: Request) {
        const path = new URL(request.url).pathname;
        visited.push(path);
        if (path === "/start")
          return new Response(null, {
            status: 302,
            headers: { location: "/dir/page" },
          });
        return html(path === "/dir/page" ? '<a href="child">child</a>' : path);
      },
    };
    await prerenderStartPaths({
      outdir,
      handler,
      paths: ["/start"],
      crawlLinks: true,
    });
    expect(visited).toEqual(["/start", "/dir/page", "/dir/child"]);
    expect(await readFile(join(outdir, "public", "start", "index.html"), "utf8")).toBe(
      '<a href="child">child</a>',
    );
  });
});

test("rejects unsafe, cyclic, and excessive redirects without leaving the origin", async () => {
  for (const [location, reason] of [
    ["https://outside.test/escape", "redirect"],
    ["/%2e%2e/escape", "redirect"],
    ["/start", "redirect"],
  ] as const) {
    await withOutput(async (outdir) => {
      let calls = 0;
      const handler = {
        fetch() {
          calls++;
          return new Response(null, { status: 302, headers: { location } });
        },
      };
      await expect(
        prerenderStartPaths({
          outdir,
          handler,
          paths: ["/start"],
          crawlLinks: true,
        }),
      ).rejects.toThrow(reason);
      expect(calls).toBe(1);
    });
  }
  await withOutput(async (outdir) => {
    let calls = 0;
    const handler = {
      fetch() {
        return new Response(null, {
          status: 302,
          headers: { location: `/next${++calls}` },
        });
      },
    };
    await expect(
      prerenderStartPaths({
        outdir,
        handler,
        paths: ["/"],
        crawlLinks: true,
        maxRedirects: 2,
      }),
    ).rejects.toThrow("redirect");
    expect(calls).toBe(3);
  });
});

test("bounds seeds and discovered pages and reports output collisions", async () => {
  await withOutput(async (outdir) => {
    const handler = {
      fetch: () => html('<a href="/one">one</a><a href="/two">two</a>'),
    };
    await expect(
      prerenderStartPaths({
        outdir,
        handler,
        paths: ["/a", "/b"],
        maxPages: 1,
      }),
    ).rejects.toThrow("maxPages");
    await expect(
      prerenderStartPaths({
        outdir,
        handler,
        paths: ["/"],
        crawlLinks: true,
        maxPages: 2,
      }),
    ).rejects.toThrow("maxPages");
  });
  await withOutput(async (outdir) => {
    const handler = {
      fetch: () => html('<a href="/One">one</a><a href="/one">other</a>'),
    };
    await expect(
      prerenderStartPaths({ outdir, handler, paths: ["/"], crawlLinks: true }),
    ).rejects.toThrow("collision");
  });
});

test("ignores unsafe links and deduplicates canonical trailing-slash aliases", async () => {
  await withOutput(async (outdir) => {
    const visited: string[] = [];
    const handler = {
      fetch(request: Request) {
        const path = new URL(request.url).pathname;
        visited.push(path);
        return html(
          path === "/"
            ? `<a href="/ok">ok</a><a href="/ok/">again</a>
          <a href="/%2e%2e/escape">escape</a><a href="/a%2fb">slash</a>
          <a href="//outside.test/no">offsite</a><a href="/CON">device</a>
          <a href="/screen.css">stylesheet</a><a href="mailto:test@example.test">mail</a>`
            : "ok",
        );
      },
    };
    await prerenderStartPaths({
      outdir,
      handler,
      paths: ["/"],
      crawlLinks: true,
    });
    expect(visited).toEqual(["/", "/ok"]);
  });
});

test("decodes HTML character references and rejects noncanonical absolute paths", async () => {
  await withOutput(async (outdir) => {
    const visited: string[] = [];
    const handler = {
      fetch(request: Request) {
        const path = new URL(request.url).pathname;
        visited.push(path);
        return html(
          path === "/"
            ? `<a href="/caf&#101;">entity</a>
          <a href="/nested/../escape">noncanonical</a>`
            : "ok",
        );
      },
    };
    await prerenderStartPaths({
      outdir,
      handler,
      paths: ["/"],
      crawlLinks: true,
    });
    expect(visited).toEqual(["/", "/cafe"]);
  });
});

test("resolves links against the first HTML base without leaving the origin", async () => {
  for (const [base, expected] of [
    ["/docs/", ["/", "/docs/child", "/local"]],
    ["https://outside.test/docs/", ["/", "/local"]],
  ] as const) {
    await withOutput(async (outdir) => {
      const visited: string[] = [];
      const handler = {
        fetch(request: Request) {
          const path = new URL(request.url).pathname;
          visited.push(path);
          return html(
            path === "/"
              ? `<base href="${base}"><base href="/ignored/">
            <a href="child">child</a><a href="http://localhost/local">local</a>`
              : "ok",
          );
        },
      };
      await prerenderStartPaths({
        outdir,
        handler,
        paths: ["/"],
        crawlLinks: true,
      });
      expect(visited).toEqual([...expected]);
    });
  }
});

test("validates limits before fetching and refuses discovered output conflicts", async () => {
  await withOutput(async (outdir) => {
    let calls = 0;
    const handler = {
      fetch() {
        calls++;
        return html('<a href="/index.html/child">collision</a>');
      },
    };
    for (const options of [
      { maxPages: 0 },
      { maxPages: Infinity },
      { maxRedirects: -1 },
      { maxRedirects: 0.5 },
    ]) {
      await expect(
        prerenderStartPaths({ outdir, handler, paths: ["/"], ...options }),
      ).rejects.toThrow("Start prerender max");
    }
    expect(calls).toBe(0);
    await expect(
      prerenderStartPaths({ outdir, handler, paths: ["/"], crawlLinks: true }),
    ).rejects.toThrow("collision");
    await expect(access(join(outdir, "public", "index.html"))).rejects.toThrow();
  });
  await withOutput(async (outdir) => {
    await mkdir(join(outdir, "public", "taken"), { recursive: true });
    await writeFile(join(outdir, "public", "taken", "index.html"), "existing");
    const handler = { fetch: () => html('<a href="/taken">taken</a>') };
    await expect(
      prerenderStartPaths({ outdir, handler, paths: ["/"], crawlLinks: true }),
    ).rejects.toThrow("already exists");
    expect(await readFile(join(outdir, "public", "taken", "index.html"), "utf8")).toBe("existing");
  });
});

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

    expect(await readFile(join(outdir, "public", "index.html"), "utf8")).toBe("<!doctype html>/");
    expect(await readFile(join(outdir, "public", "posts", "42", "index.html"), "utf8")).toBe(
      "<!doctype html>/posts/42/",
    );
    expect(await readFile(join(outdir, "public", "client.js"), "utf8")).toBe("client asset");
    await expect(access(join(outdir, "public", "posts", "index.html"))).rejects.toThrow();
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
      await expect(prerenderStartPaths({ outdir, handler, paths })).rejects.toThrow("collision");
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
      await expect(prerenderStartPaths({ outdir, handler, paths: ["/requested"] })).rejects.toThrow(
        reason,
      );
    }
    await expect(access(join(outdir, "public", "requested", "index.html"))).rejects.toThrow();
    await expect(access(join(outdir, "public", "elsewhere", "index.html"))).rejects.toThrow();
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
    expect(await readFile(join(publicDir, "index.html"), "utf8")).toBe("existing page");
    expect(await readFile(join(publicDir, "asset"), "utf8")).toBe("existing asset");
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

    await expect(prerenderStartPaths({ outdir, handler, paths: ["/"] })).rejects.toThrow(
      "Start prerender output",
    );
    expect(await readFile(dest, "utf8")).toBe("late asset");
  });
});
