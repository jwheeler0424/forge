import type { HmrPayload, HmrReactRefresh, HmrStylesheet } from "./hmr-hub.ts";

export const browserReloadClientPath = "/_forge/browser-reload.js";

const clientSource = String.raw`(() => {
  let version = new URL(document.currentScript.src).searchParams.get("v");
  const url = new URL("/_hmr?client=forge-browser-reload", location.href);
  url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  let reloading = false;
  let lastError;
  let applying;
  let staleStyles;
  const obsoleteStyles = new Set();
  const styles = () => [...document.querySelectorAll('link[rel~="stylesheet"]')];

  function reload() {
    if (reloading) return;
    reloading = true;
    location.reload();
  }

  function swapStylesheet(state) {
    const { from, to } = state.stylesheet;
    const oldHref = new URL(from, location.href).href;
    const newHref = new URL(to, location.href).href;
    const matches = styles().filter(link => link.href === oldHref);
    const old = matches[0];
    if (new URL(newHref).origin !== location.origin || matches.length !== 1 ||
      old.rel !== "stylesheet" || old.disabled || !old.sheet || old.integrity ||
        styles().some(link => link.href === newHref)) return reload();

    applying = state.version;
    const replacement = old.cloneNode();
    replacement.href = newHref;
    replacement.media = "not all";
    const timeout = setTimeout(reload, 5000);
    replacement.addEventListener("error", () => {
      clearTimeout(timeout);
      reload();
    }, { once: true });
    replacement.addEventListener("load", () => {
      clearTimeout(timeout);
      if (reloading) return;
      if (!old.isConnected || old.nextSibling !== replacement || old.href !== oldHref ||
        replacement.href !== newHref || old.disabled || old.rel !== "stylesheet" ||
        styles().filter(link => link.href === oldHref).length !== 1) return reload();
      if (old.hasAttribute("media")) replacement.media = old.media;
      else replacement.removeAttribute("media");
      old.remove();
      obsoleteStyles.add(oldHref);
      if (!staleStyles) {
        staleStyles = new MutationObserver(() => {
          if (styles().some(link => obsoleteStyles.has(link.href))) reload();
        });
        staleStyles.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["href", "rel"] });
      }
      version = state.version;
      applying = undefined;
    }, { once: true });
    old.after(replacement);
  }

  async function refreshReact(state) {
    applying = state.version;
    const timeout = setTimeout(reload, 5000);
    try {
      const patch = state.reactRefresh;
      if (!/^\x2f_forge\x2fstart\x2f[\w-]+\.js$/.test(patch.url) ||
          !await globalThis.__forgeStartRefresh?.(patch)) return reload();
      version = state.version;
      applying = undefined;
    } catch {
      reload();
    } finally {
      clearTimeout(timeout);
    }
  }

  function connect() {
    const socket = new WebSocket(url);
    socket.addEventListener("message", ({ data }) => {
      let state;
      try { state = JSON.parse(data); } catch { return; }
      if (reloading || state?.type !== "browser-reload") return;
      if (state.error && state.error !== lastError) console.error("[Forge] " + state.error);
      lastError = state.error;
      if (state.version !== version) {
        if (applying === state.version) return;
        if (!applying && state.stylesheet?.previousVersion === version) return swapStylesheet(state);
        if (!applying && state.reactRefresh?.previousVersion === version) return refreshReact(state);
        return reload();
      }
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
  private stylesheet: (HmrStylesheet & { previousVersion: string }) | undefined;
  private reactRefresh: (HmrReactRefresh & { previousVersion: string }) | undefined;

  async injectHtml(page: Blob): Promise<string> {
    const script = this.script(this.version);
    return `${await page.text()}\n${script}\n`;
  }

  injectResponse(response: Response, version: string, refreshBootstrap?: string): Response {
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
      .on("head", {
        element(head) {
          if (refreshBootstrap)
            head.prepend(`<script src="${refreshBootstrap}"></script>`, { html: true });
        },
      })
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
      this.stylesheet = payload.stylesheet && {
        ...payload.stylesheet,
        previousVersion: this.version,
      };
      this.reactRefresh = payload.reactRefresh && {
        ...payload.reactRefresh,
        previousVersion: this.version,
      };
      this.version = crypto.randomUUID();
      this.error = undefined;
    } else if (payload.type === "error") {
      this.error = payload.message || "Forge browser build failed";
    }
  }

  snapshot() {
    return {
      type: "browser-reload",
      version: this.version,
      error: this.error,
      stylesheet: this.stylesheet,
      reactRefresh: this.reactRefresh,
    } as const;
  }
}
