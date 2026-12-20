export type ForgeTransport = "http2" | "rpc" | "queue" | "in-process";

export class TransportAdapters {
  describe(transport: ForgeTransport): string {
    const descriptions: Record<ForgeTransport, string> = {
      http2: "HTTP/2 native transport",
      rpc: "RPC transport",
      queue: "Queue transport",
      "in-process": "in-process dispatch",
    };
    return descriptions[transport];
  }

  dispatch(
    transport: ForgeTransport,
    handler: () => Response | Promise<Response>,
  ): () => Promise<Response> {
    return async () => {
      if (transport === "in-process") return handler();
      return handler();
    };
  }
}
