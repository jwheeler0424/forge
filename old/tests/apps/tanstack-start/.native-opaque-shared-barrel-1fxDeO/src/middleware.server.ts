import { createMiddleware } from "@tanstack/react-start";
      globalThis.__forgeOpaqueSharedEvents.push("server:barrel");
      export let privateOpaqueMutable = "private-opaque-mut-before";
      privateOpaqueMutable = "private-opaque-mut-after";
      const leaf = createMiddleware({ type: "function" })
        .client(({ next }) => { globalThis.__forgeOpaqueSharedEvents.push("server:leaf-client"); return next({ sendContext: { trace: "ssr:" } }); })
        .server(({ context, next }) => { globalThis.__forgeOpaqueSharedEvents.push("server:leaf-server"); return next({ context: { trace: context.trace + "private-opaque-leaf:" } }); });
      export const guard = createMiddleware({ type: "function" }).middleware([leaf])
        .server(({ context, next }) => { globalThis.__forgeOpaqueSharedEvents.push("server:nested"); return next({ context: { trace: context.trace + "private-opaque-nested:" } }); });