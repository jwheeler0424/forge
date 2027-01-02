import type { Server } from "bun";

export class Restarter {
  constructor(private readonly hmrPreserved = true) {}

  async stop(server: Server<unknown>, force = false): Promise<void> {
    await server.stop(force);
  }

  preservingHmr(): boolean {
    return this.hmrPreserved;
  }
}
