import { createMiddleware } from "@tanstack/react-start";
      globalThis.__forgeOpaqueSharedEvents ??= [];
      globalThis.__forgeOpaqueSharedEvents.push("browser:barrel");
      export const guard = createMiddleware({ type: "function" })
        .client(({ next }) => { globalThis.__forgeOpaqueSharedEvents.push("browser:leaf"); return next({ sendContext: { trace: "browser:" } }); });