
      import { createMiddleware } from "@tanstack/react-start";
      export const guard = createMiddleware({ type: "function" })
        .client(({ next }) => next())
        .server(async ({ next }) => { await import(123n); return next(); });
    