import { createServerFn, createMiddleware } from "@tanstack/react-start";
      import { guard } from "./middleware";
      const choice = globalThis.__forgeOpaqueSharedEnabled;
      const group = createMiddleware({ type: "function" }).middleware(choice ? [guard] : []);
      export const first = createServerFn().middleware([group]).handler(({ context }) => context.trace + "private-opaque-first");
      export const second = createServerFn().middleware([group]).handler(({ context }) => context.trace + "private-opaque-second");