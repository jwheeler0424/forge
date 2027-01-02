import type { HmrPayload, HmrReactRefresh, HmrStylesheetUpdate } from "./hmr-hub.ts";

export const browserReloadClientPath = "/_forge/browser-reload.js";

const clientSource = String.raw`(() => {
  let version = new URL(document.currentScript.src).searchParams.get("v");
  const url = new URL("/_hmr?client=forge-browser-reload", location.href);
  url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  let reloading = false;
  let lastError;
  let applying;
  let cancelStyles;
  let staleStyles;
  const obsoleteStyles = new Set();
  const styles = () => [...document.querySelectorAll('link[rel~="stylesheet"]')];
  const flightSheet = url => /^\/_forge\/start\/dev-[a-f0-9]{32}\/([\w-]+\.css)$/.exec(url.pathname)?.[1];

  function reload() {
    if (reloading) return;
    reloading = true;
    cancelStyles?.();
    location.reload();
  }

  function swapStylesheets(state) {
    const links = styles();
    const pairs = state.stylesheet.replacements ?? [state.stylesheet];
    const pending = new Map();
    const destinations = new Set();
    for (const { from, to } of pairs) {
      const source = new URL(from, location.href);
      const target = new URL(to, location.href);
      const flightName = flightSheet(source);
      const matches = links.filter(link => {
        if (link.href === source.href) return true;
        const url = new URL(link.href, location.href);
        return flightName && flightName === flightSheet(target) && flightName === flightSheet(url) &&
          url.origin === location.origin && !url.search && !url.hash && !obsoleteStyles.has(url.href);
      });
      const old = matches[0];
      if (source.origin !== location.origin || target.origin !== location.origin || matches.length !== 1 ||
          old.rel !== "stylesheet" || old.disabled || !old.sheet || old.integrity || pending.has(old) ||
          destinations.has(target.href) || links.some(link => link.href === target.href)) return reload();
      const replacement = old.cloneNode();
      replacement.media = "not all";
      replacement.href = target.href;
      destinations.add(target.href);
      pending.set(old, { replacement, source: source.href, href: old.href, target: target.href, media: old.getAttribute("media") });
    }
    if (!pending.size) return reload();

    applying = state.version;
    const timeout = setTimeout(reload, 5000);
    const staged = new Set([...pending.values()].map(({ replacement }) => replacement));
    cancelStyles = () => {
      clearTimeout(timeout);
      for (const link of staged) link.remove();
    };
    let remaining = pending.size;
    function loaded() {
      if (reloading || --remaining) return;
      clearTimeout(timeout);
      const current = styles().filter(link => !staged.has(link));
      if (current.length !== links.length || current.some((link, index) => link !== links[index])) return reload();
      for (const [old, { replacement, href, target, media }] of pending) {
        if (old.nextSibling !== replacement || old.href !== href || old.disabled || old.integrity ||
            old.rel !== "stylesheet" || old.getAttribute("media") !== media ||
            replacement.href !== target || replacement.rel !== "stylesheet" || replacement.disabled ||
            replacement.media !== "not all" || !replacement.sheet ||
            current.some(link => link !== old && (link.href === href || link.href === target))) return reload();
      }
      cancelStyles = undefined;
      for (const [old, { replacement, source, href, media }] of pending) {
        if (media === null) replacement.removeAttribute("media");
        else replacement.media = media;
        old.remove();
        obsoleteStyles.add(source);
        obsoleteStyles.add(href);
      }
      if (!staleStyles) {
        staleStyles = new MutationObserver(() => {
          if (styles().some(link => obsoleteStyles.has(link.href))) reload();
        });
        staleStyles.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["href", "rel"] });
      }
      version = state.version;
      applying = undefined;
    }
    for (const [old, { replacement }] of pending) {
      replacement.addEventListener("error", reload, { once: true });
      replacement.addEventListener("load", loaded, { once: true });
      old.after(replacement);
    }
  }

  async function refreshReact(state) {
    applying = state.version;
    const timeout = setTimeout(reload, 5000);
    try {
      const patch = state.reactRefresh;
      const valid = patch.flightToken === undefined
        ? /^\x2f_forge\x2fstart\x2f[\w-]+\.js$/.test(patch.url)
        : /^forge:flight-[a-f0-9]{24}$/.test(patch.flightToken) &&
          /^\x2f_forge\x2fstart\x2fdev-[a-f0-9]{32}\x2fflight-[a-f0-9]{24}\.js\?forge-refresh-from=%2F_forge%2Fstart%2Fdev-[a-f0-9]{32}%2F$/.test(patch.url);
      if (!valid ||
          !await globalThis.__forgeStartRefresh?.(patch)) return reload();
      version = state.version;
      applying = undefined;
    } catch {
      reload();
    } finally {
      clearTimeout(timeout);
    }
  }

  async function refreshFlight(state) {
    applying = state.version;
    const lifetime = new AbortController();
    const timeout = setTimeout(() => { lifetime.abort(); reload(); }, 5000);
    try {
      const { url } = state.flightRevision;
      if (!/^\x2f_forge\x2fstart\x2fdev-[a-f0-9]{32}\x2fflight\?forge-revision=[a-f0-9]{32}$/.test(url) ||
          !await globalThis.__forgeApplyFlightRevision?.(url, lifetime.signal)) return reload();
      if (reloading) return;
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
        if (!applying && state.stylesheet?.previousVersion === version) return swapStylesheets(state);
        if (!applying && state.reactRefresh?.previousVersion === version) return refreshReact(state);
        if (!applying && state.flightRevision?.previousVersion === version) return refreshFlight(state);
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
  private stylesheet: (HmrStylesheetUpdate & { previousVersion: string }) | undefined;
  private reactRefresh: (HmrReactRefresh & { previousVersion: string }) | undefined;
  private flightRevision: { url: string; previousVersion: string } | undefined;

  async injectHtml(page: Blob): Promise<string> {
    const script = this.script(this.version);
    return `${await page.text()}\n${script}\n`;
  }

  injectResponse(
    response: Response,
    version: string,
    refreshBootstrap?: string,
    flightRevision?: string,
    nonce?: string,
    onInjected?: () => void,
  ): Response {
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
    const prepared = this.finalizeInjectedResponse(response);
    const nonceAttribute =
      nonce === undefined
        ? ""
        : ` nonce="${nonce
            .replaceAll("&", "&amp;")
            .replaceAll('"', "&quot;")
            .replaceAll("'", "&#39;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")}"`;
    const script = this.script(version, flightRevision, nonceAttribute);
    const injected = new HTMLRewriter()
      .on("head", {
        element(head) {
          if (refreshBootstrap)
            head.prepend(`<script${nonceAttribute} src="${refreshBootstrap}"></script>`, {
              html: true,
            });
        },
      })
      .on("body", {
        element(body) {
          body.append(script, { html: true });
        },
      })
      .transform(prepared);
    onInjected?.();
    return injected;
  }

  finalizeHtmlResponse(response: Response): Response {
    const type = response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
    if (type !== "text/html") return response;
    return this.finalizeInjectedResponse(response);
  }

  finalizeInjectedResponse(response: Response): Response {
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
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  private script(version: string, flightRevision?: string, nonceAttribute = ""): string {
    const revision = flightRevision ? ` data-forge-flight-revision="${flightRevision}"` : "";
    return `<script${nonceAttribute} defer src="${browserReloadClientPath}?v=${encodeURIComponent(version)}"${revision}></script>`;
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
      this.flightRevision = payload.flightRevision
        ? { url: payload.flightRevision, previousVersion: this.version }
        : undefined;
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
      flightRevision: this.flightRevision,
    } as const;
  }
}
