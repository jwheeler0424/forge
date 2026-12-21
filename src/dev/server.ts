import { watch, type FSWatcher } from "node:fs";

import type { ForgeConfig } from "../config/types.ts";
import type { Server } from "bun";
import { HmrHub, type HmrPayload } from "./hmr-hub.ts";

export interface ForgeDevServerOptions {
  config: ForgeConfig;
  root?: string;
  fetch?: (request: Request) => Response | Promise<Response>;
  onChange?: (files: string[]) => Promise<HmrPayload> | HmrPayload;
  allowedOrigins?: readonly string[];
}

export class ForgeDevServer {
  readonly hmr = new HmrHub();
  private server?: Server<{ id: string }>;
  private watcher?: FSWatcher;

  constructor(private readonly options: ForgeDevServerOptions) {}

  async start(): Promise<Server<{ id: string }>> {
    const root = this.options.root ?? process.cwd();
    const port = this.options.config.server?.port ?? 3000;
    const host = this.options.config.server?.host ?? "127.0.0.1";

    this.server = Bun.serve<{ id: string }>({
      hostname: host,
      port,
      http1: true,
      http2: false,
      development: true,
      fetch: (request, server) => {
        const url = new URL(request.url);
        if (url.pathname === "/_hmr") {
          const origin = request.headers.get("origin");
          if (origin && !this.isAllowedOrigin(origin)) {
            return new Response("Forbidden", { status: 403 });
          }

          const upgraded = server.upgrade(request, { data: { id: crypto.randomUUID() } });
          return upgraded ? undefined : new Response("WebSocket upgrade failed", { status: 400 });
        }

        return this.options.fetch?.(request) ?? new Response("Not Found", { status: 404 });
      },
      websocket: {
        open: (socket) => {
          this.hmr.addClient(socket.data.id, (payload) => socket.send(JSON.stringify(payload)));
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
      this.watcher = watch(root, { recursive: true }, (_event, filename) => {
        if (!filename) return;
        pendingFiles.add(filename.replaceAll("\\", "/"));
        if (watchTimer) clearTimeout(watchTimer);
        watchTimer = setTimeout(async () => {
          const changed = [...pendingFiles];
          pendingFiles = new Set<string>();
          const payload = await this.options.onChange?.(changed);
          if (payload) this.hmr.broadcast(payload);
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

  private isAllowedOrigin(origin: string): boolean {
    if (!this.options.allowedOrigins || this.options.allowedOrigins.length === 0) {
      const serverOrigin = this.server?.url.origin;
      return !serverOrigin || origin === serverOrigin;
    }
    return this.options.allowedOrigins.includes(origin);
  }
}
