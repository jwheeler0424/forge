
      import { createMiddleware as middleware, createServerFn } from "@tanstack/react-start";
      const guard = middleware({ type: "function" }).server(async ({ data, next }) => {
        if (data === "blocked") throw new Error("forge-private-middleware-denial");
        return next({ context: { prefix: "guarded:" } });
      });
      export const guarded = createServerFn({ method: "POST" }).middleware([guard]).handler(({ data, context }) => context.prefix + data);
    