
      import { createMiddleware as middleware, createServerFn } from "@tanstack/react-start";
      const browserContext = middleware({ type: "function" }).client(async ({ data, next }) => {
        if (typeof window === "undefined") throw new Error("client middleware ran on the server");
        if (data === "client-blocked") throw new Error("forge-browser-middleware-denial");
        return next({ sendContext: { browserPrefix: "chrome:" } });
      }).server(async ({ context, next }) => {
        return next({ context: { prefix: (context.browserPrefix ?? "") + "first:" }, privateValue: "forge-private-nested-middleware" });
      });
      const enrich = middleware({ type: "function" }).server(async ({ context, next }) => {
        return next({ context: { prefix: context.prefix + "second:" }, privateValue: "forge-private-second-middleware" });
      });
      const guard = middleware({ type: "function" }).middleware([browserContext]).server(async ({ data, next }) => {
        if (data === "blocked") throw new Error("forge-private-middleware-denial");
        return next();
      });
      function normalize(input: unknown) {
        if (typeof input !== "string" || !input.trim()) throw new Error("forge-private-guard-validator");
        return input.trim().toLowerCase();
      }
      export const guarded = createServerFn({ method: "POST" }).middleware([guard, enrich]).validator(normalize).handler(({ data, context }) => {
        globalThis.forgeStartGuardedResult = context.prefix + data;
        return globalThis.forgeStartGuardedResult;
      });
    