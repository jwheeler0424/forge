import type { HmrPayload } from "./hmr-hub.ts";

export const browserReloadClientPath = "/_forge/browser-reload.js";

const clientSource = `(() => {
  const version = new URL(document.currentScript.src).searchParams.get("v");
  const url = new URL("/_hmr?client=forge-browser-reload", location.href);
  url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  let reloading = false;
  let lastError;

  function connect() {
    const socket = new WebSocket(url);
    socket.addEventListener("message", ({ data }) => {
      let state;
      try { state = JSON.parse(data); } catch { return; }
      if (reloading || state?.type !== "browser-reload") return;
      if (state.version !== version) {
        reloading = true;
        location.reload();
        return;
      }
      if (state.error && state.error !== lastError) console.error("[Forge] " + state.error);
      lastError = state.error;
    });
    socket.addEventListener("close", () => {
      if (!reloading) setTimeout(connect, 1000);
    });
  }

  connect();
})();`;

export class BrowserReload {
  private version = crypto.randomUUID();
  private error: string | undefined;

  async injectHtml(page: Blob): Promise<string> {
    const script = this.script(this.version);
    return `${await page.text()}\n${script}\n`;
  }

  injectResponse(response: Response, version: string): Response {
    if (
      !response.body ||
      response.status < 200 ||
      (response.status >= 300 && response.status < 400) ||
      response.status === 206 ||
      response.headers.has("content-encoding") ||
      response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() !== "text/html"
    ) {
      return response;
    }
    const headers = new Headers(response.headers);
    for (const header of [
      "content-length",
      "etag",
      "last-modified",
      "content-digest",
      "digest",
      "content-md5",
    ]) {
      headers.delete(header);
    }
    headers.set("cache-control", "no-store");
    const script = this.script(version);
    return new HTMLRewriter()
      .on("body", {
        element(body) {
          body.append(script, { html: true });
        },
      })
      .transform(
        new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers,
        }),
      );
  }

  private script(version: string): string {
    return `<script defer src="${browserReloadClientPath}?v=${encodeURIComponent(version)}"></script>`;
  }

  serveClient(method: string): Response {
    if (method !== "GET" && method !== "HEAD") {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    return new Response(method === "HEAD" ? null : clientSource, {
      headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" },
    });
  }

  record(payload: HmrPayload): void {
    if (payload.type === "update") {
      this.version = crypto.randomUUID();
      this.error = undefined;
    } else if (payload.type === "error") {
      this.error = payload.message || "Forge browser build failed";
    }
  }

  snapshot() {
    return { type: "browser-reload", version: this.version, error: this.error } as const;
  }
}
