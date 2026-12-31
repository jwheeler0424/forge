import { statSync, watch, type FSWatcher } from "node:fs";
import { resolve } from "node:path";

import type { ForgeConfig } from "../config/types.ts";
import type { Server } from "bun";
import { browserReloadClientPath, type BrowserReload } from "./browser-reload.ts";
import { HmrHub, type HmrPayload } from "./hmr-hub.ts";

type DevSocketData = { id: string; browserReload?: boolean };

export type WatcherEventKind = "change" | "create-or-rename" | "delete-or-rename";

export function classifyWatcherEvent(
  event: "change" | "rename",
  pathExists: boolean,
): WatcherEventKind {
  if (event === "change") return "change";
  return pathExists ? "create-or-rename" : "delete-or-rename";
}

export interface ForgeDevServerOptions {
  config: ForgeConfig;
  root?: string;
  fetch?: (request: Request) => Response | Promise<Response>;
  onChange?: (files: string[]) => Promise<HmrPayload> | HmrPayload;
  allowedOrigins?: readonly string[];
  browserReload?: BrowserReload;
}

export class ForgeDevServer {
  readonly hmr = new HmrHub();
  private server?: Server<DevSocketData>;
  private watcher?: FSWatcher;

  constructor(private readonly options: ForgeDevServerOptions) {}

  async start(): Promise<Server<DevSocketData>> {
    const root = this.options.root ?? process.cwd();
    const port = this.options.config.server?.port ?? 3000;
    const host = this.options.config.server?.host ?? "127.0.0.1";
    const browserReload = this.options.browserReload;

    this.server = Bun.serve<DevSocketData>({
      hostname: host,
      port,
      http1: true,
      http2: false,
      development: true,
      fetch: (request, server) => {
        const url = new URL(request.url);
        if (browserReload && url.pathname === browserReloadClientPath) {
          return browserReload.serveClient(request.method);
        }
        if (url.pathname === "/_hmr") {
          const reloadClient =
            !!browserReload && url.searchParams.get("client") === "forge-browser-reload";
          const origin = request.headers.get("origin");
          if (origin && !this.isAllowedOrigin(origin, reloadClient ? url.origin : undefined)) {
            return new Response("Forbidden", { status: 403 });
          }

          const upgraded = server.upgrade(request, {
            data: { id: crypto.randomUUID(), browserReload: reloadClient },
          });
          return upgraded ? undefined : new Response("WebSocket upgrade failed", { status: 400 });
        }

        return this.options.fetch?.(request) ?? new Response("Not Found", { status: 404 });
      },
      websocket: {
        open: (socket) => {
          if (socket.data.browserReload && browserReload) {
            const send = () => socket.send(JSON.stringify(browserReload.snapshot()));
            this.hmr.addClient(socket.data.id, send);
            send();
          } else {
            this.hmr.addClient(socket.data.id, (payload) => socket.send(JSON.stringify(payload)));
          }
        },
        close: (socket) => {
          this.hmr.removeClient(socket.data.id);
        },
        message: (_socket, message) => {
          if (String(message) === "ping") this.hmr.broadcast({ type: "update", paths: [] });
        },
      },
    });

    let pendingFiles = new Set<string>();
    let watchTimer: ReturnType<typeof setTimeout> | undefined;

    try {
      this.watcher = watch(root, { recursive: true }, (event, filename) => {
        if (!filename) return;
        pendingFiles.add(filename.replaceAll("\\", "/"));
        if (watchTimer) clearTimeout(watchTimer);
        watchTimer = setTimeout(async () => {
          const changed = [...pendingFiles];
          pendingFiles = new Set<string>();
          const kinds = changed.map((file) => {
            let exists = false;
            try {
              statSync(resolve(root, file)).isFile();
              exists = true;
            } catch {}
            return classifyWatcherEvent(event, exists);
          });
          const payload =
            (await this.options.onChange?.(changed)) ??
            (kinds.some((kind) => kind !== "change")
              ? { type: "restart" as const, paths: changed }
              : { type: "update" as const, paths: changed });
          if (payload) {
            browserReload?.record(payload);
            this.hmr.broadcast(payload);
          }
        }, 25);
      });
      this.watcher.on("error", () => {
        this.watcher?.close();
        this.watcher = undefined;
      });
    } catch {
      this.watcher = undefined;
    }

    return this.server;
  }

  async stop(force = false): Promise<void> {
    this.watcher?.close();
    this.watcher = undefined;
    await this.server?.stop(force);
    this.server = undefined;
  }

  private isAllowedOrigin(origin: string, requestOrigin?: string): boolean {
    if (!this.options.allowedOrigins || this.options.allowedOrigins.length === 0) {
      const serverOrigin = requestOrigin ?? this.server?.url.origin;
      return !serverOrigin || origin === serverOrigin;
    }
    return this.options.allowedOrigins.includes(origin);
  }
}
