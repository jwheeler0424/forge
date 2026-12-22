export interface HmrStylesheet {
  from: string;
  to: string;
}

export interface HmrReactRefresh {
  id: string;
  url: string;
}

export interface HmrPayload {
  type: "update" | "restart" | "error";
  paths?: string[];
  message?: string;
  stylesheet?: HmrStylesheet;
  reactRefresh?: HmrReactRefresh;
}

export type HmrClient = (payload: HmrPayload) => void;

export class HmrHub {
  private readonly clients = new Map<string, HmrClient>();

  addClient(id: string, client: HmrClient): void {
    this.clients.set(id, client);
  }

  removeClient(id: string): void {
    this.clients.delete(id);
  }

  broadcast(payload: HmrPayload): void {
    for (const client of this.clients.values()) {
      client(payload);
    }
  }

  clientCount(): number {
    return this.clients.size;
  }
}
