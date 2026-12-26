import { expect, test } from "bun:test";
import { mkdtemp, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

import { BrowserReload } from "../src/dev/browser-reload.ts";
import { ForgeDevServer } from "../src/dev/server.ts";

function nextSnapshot(socket: WebSocket): Promise<ReturnType<BrowserReload["snapshot"]>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.removeEventListener("message", onMessage);
      reject(new Error("Timed out waiting for browser reload snapshot"));
    }, 2500);
    function onMessage({ data }: MessageEvent<string>) {
      clearTimeout(timer);
      resolve(JSON.parse(data));
    }
    socket.addEventListener("message", onMessage, { once: true });
  });
}

test("escapes the nonce on both injected scripts without changing CSP", async () => {
  const browserReload = new BrowserReload();
  const policy = "script-src 'nonce-test' 'strict-dynamic'";
  const response = browserReload.injectResponse(
    new Response("<html><head></head><body>page</body></html>", {
      headers: { "content-type": "text/html", "content-security-policy": policy },
    }),
    "version",
    "/refresh.js",
    undefined,
    `a&"'<>`,
  );
  const html = await response.text();
  expect(response.headers.get("content-security-policy")).toBe(policy);
  expect(html.match(/nonce="a&amp;&quot;&#39;&lt;&gt;"/g)).toHaveLength(2);
  expect(html).toContain('src="/refresh.js"');
  expect(html).toContain("/_forge/browser-reload.js?v=version");
});

test("finalizes injected responses with immutable headers without changing the stream", async () => {
  class ImmutableHeaders extends Headers {
    override set(): void {
      throw new TypeError("immutable");
    }
    override delete(): void {
      throw new TypeError("immutable");
    }
  }
  const response = new Response("injected", { status: 203, statusText: "Test" });
  Object.defineProperty(response, "headers", {
    value: new ImmutableHeaders({
      "cache-control": "public, max-age=600",
      etag: '"stale"',
      "last-modified": "Wed, 21 Oct 2015 07:28:00 GMT",
      "content-digest": "sha-256=:stale:",
      digest: "stale",
      "content-md5": "stale",
      "content-length": "8",
      vary: "Accept-Language",
    }),
  });
  const result = new BrowserReload().finalizeInjectedResponse(response);
  expect(result.body).toBe(response.body);
  expect(result.status).toBe(203);
  expect(result.statusText).toBe("Test");
  expect(result.headers.get("vary")).toBe("Accept-Language");
  expect(result.headers.get("cache-control")).toBe("no-store");
  for (const header of [
    "etag",
    "last-modified",
    "content-digest",
    "digest",
    "content-md5",
    "content-length",
  ]) {
    expect(result.headers.has(header)).toBe(false);
  }
  expect(await result.text()).toBe("injected");
});

test("protects final HTML responses without changing other assets", async () => {
  const browserReload = new BrowserReload();
  for (const [status, type] of [
    [200, "text/html; charset=utf-8"],
    [304, "text/html"],
  ] as const) {
    const response = new Response(null, {
      status,
      headers: {
        ...(type ? { "content-type": type } : {}),
        "cache-control": "public, max-age=600",
        etag: '"stale"',
        "last-modified": "Wed, 21 Oct 2015 07:28:00 GMT",
      },
    });
    const result = browserReload.finalizeHtmlResponse(response);
    expect(result.status).toBe(status);
    expect(result.body).toBeNull();
    expect(result.headers.get("cache-control")).toBe("no-store");
    expect(result.headers.has("etag")).toBe(false);
    expect(result.headers.has("last-modified")).toBe(false);
  }
  for (const status of [200, 304]) {
    const asset = new Response(null, {
      status,
      headers: { "content-type": "text/javascript", "cache-control": "public", etag: '"asset"' },
    });
    expect(browserReload.finalizeHtmlResponse(asset)).toBe(asset);
  }
  const untypedAsset = new Response(null, {
    status: 304,
    headers: { "cache-control": "public, max-age=600", etag: '"asset"' },
  });
  const result = browserReload.finalizeHtmlResponse(untypedAsset);
  expect(result).toBe(untypedAsset);
  expect(result.headers.get("cache-control")).toBe("public, max-age=600");
  expect(result.headers.get("etag")).toBe('"asset"');
});

test("canceling a rewritten response cancels its original stream", async () => {
  const canceled = Promise.withResolvers<unknown>();
  const source = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("<html><head></head><body>"));
    },
    cancel(reason) {
      canceled.resolve(reason);
    },
  });
  const browserReload = new BrowserReload();
  const response = browserReload.injectResponse(
    new Response(source, { headers: { "content-type": "text/html" } }),
    "version",
    "/refresh.js",
    undefined,
    "nonce",
  );
  const transformed = new Response(response.body!.pipeThrough(new TransformStream()), {
    headers: response.headers,
  });
  await browserReload.finalizeHtmlResponse(transformed).body!.cancel("test cancellation");
  expect(await Promise.race([canceled.promise, Bun.sleep(1000).then(() => "timeout")])).not.toBe(
    "timeout",
  );
});

test("serves a reload client only when browser reload is enabled", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-browser-reload-"));
  try {
    for (const browserReload of [undefined, new BrowserReload()]) {
      const dev = new ForgeDevServer({ config: { server: { port: 0 } }, root, browserReload });
      try {
        const { url } = await dev.start();
        const client = await fetch(new URL("/_forge/browser-reload.js", url));
        expect(client.status).toBe(browserReload ? 200 : 404);
      } finally {
        await dev.stop(true);
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("keeps the last good build on rename, then publishes recovery to reconnecting tabs", async () => {
  const root = await mkdtemp(join(tmpdir(), "forge-browser-reload-"));
  const entry = join(root, "index.html");
  const source = join(root, "entry.js");
  const moved = join(root, "moved.js");
  const browserReload = new BrowserReload();
  async function buildPage() {
    const result = await Bun.build({ entrypoints: [entry], target: "browser", throw: false });
    const page = result.outputs.find((output) => output.type.startsWith("text/html"));
    if (!result.success || !page) throw new Error("Browser build failed");
    return page;
  }

  let page: Blob;
  const dev = new ForgeDevServer({
    config: { server: { port: 0 } },
    root,
    browserReload,
    async fetch() {
      return new Response(await browserReload.injectHtml(page), {
        headers: { "content-type": "text/html" },
      });
    },
    async onChange(paths) {
      try {
        page = await buildPage();
        return { type: "update", paths };
      } catch (error) {
        return { type: "error", paths, message: (error as Error).message };
      }
    },
  });
  const sockets: WebSocket[] = [];

  try {
    await Bun.write(
      entry,
      '<!doctype html><title>Forge fixture</title><script type="module" src="./entry.js"></script>',
    );
    await Bun.write(source, 'console.log("initial build");');
    page = await buildPage();
    const { url } = await dev.start();
    const socketUrl = new URL("/_hmr?client=forge-browser-reload", url);
    expect((await fetch(socketUrl, { headers: { Origin: "https://other.test" } })).status).toBe(
      403,
    );
    socketUrl.protocol = "ws:";
    function connect() {
      const socket = new WebSocket(socketUrl);
      sockets.push(socket);
      return socket;
    }

    const socket = connect();
    const initial = await nextSnapshot(socket);
    const initialHtml = await (await fetch(url)).text();
    expect(initialHtml).toContain(`/_forge/browser-reload.js?v=${initial.version}`);

    const failed = nextSnapshot(socket);
    await rename(source, moved);
    expect(await failed).toEqual({ ...initial, error: "Browser build failed" });
    expect(await (await fetch(url)).text()).toBe(initialHtml);

    socket.close();
    const duringError = connect();
    expect(await nextSnapshot(duringError)).toEqual({ ...initial, error: "Browser build failed" });
    const recovered = nextSnapshot(duringError);
    await rename(moved, source);
    const successful = await recovered;
    expect(successful.version).not.toBe(initial.version);
    expect(successful.error).toBeUndefined();
    expect(await nextSnapshot(connect())).toEqual(successful);
    expect(await (await fetch(url)).text()).toContain(
      `/_forge/browser-reload.js?v=${successful.version}`,
    );
  } finally {
    for (const socket of sockets) socket.close();
    await dev.stop(true);
    await rm(root, { recursive: true, force: true });
  }
});

test("the served client reports errors and reloads once after missing a successful build", async () => {
  const origin = "https://forge.test";
  const browserReload = new BrowserReload();
  const { version } = browserReload.snapshot();
  const sockets: EventTarget[] = [];
  const retries: Array<() => void> = [];
  const errors: string[] = [];
  let reloads = 0;
  class BrowserSocket extends EventTarget {
    constructor(url: URL) {
      super();
      expect(url.href).toBe("wss://forge.test/_hmr?client=forge-browser-reload");
      sockets.push(this);
    }
  }

  runInNewContext(await browserReload.serveClient("GET").text(), {
    URL,
    WebSocket: BrowserSocket,
    document: { currentScript: { src: `${origin}/_forge/browser-reload.js?v=${version}` } },
    location: { href: origin, protocol: "https:", reload: () => reloads++ },
    console: { error: (message: string) => errors.push(message) },
    setTimeout: (callback: () => void) => retries.push(callback),
  });
  function send(socket: EventTarget) {
    socket.dispatchEvent(
      new MessageEvent("message", { data: JSON.stringify(browserReload.snapshot()) }),
    );
  }

  send(sockets[0]!);
  browserReload.record({ type: "error", message: "Browser build failed" });
  send(sockets[0]!);
  send(sockets[0]!);
  expect(errors).toEqual(["[Forge] Browser build failed"]);
  expect(reloads).toBe(0);

  sockets[0]!.dispatchEvent(new Event("close"));
  retries.shift()?.();
  send(sockets[1]!);
  expect(reloads).toBe(0);

  sockets[1]!.dispatchEvent(new Event("close"));
  browserReload.record({ type: "update" });
  retries.shift()?.();
  send(sockets[2]!);
  send(sockets[2]!);
  sockets[2]!.dispatchEvent(new Event("close"));
  expect(reloads).toBe(1);
  expect(retries).toHaveLength(0);
});
