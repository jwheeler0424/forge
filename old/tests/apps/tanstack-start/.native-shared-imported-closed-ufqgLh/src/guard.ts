import { createMiddleware } from "@tanstack/react-start"; 
      export const guard = createMiddleware({ type: "function" })
        .client(({ next }) => next({ sendContext: { trace: "ssr:" } }))
        .server(({ context, next }) => { globalThis.__forgeUnexpectedEffect = true; return next({ context: { trace: context.trace + "private-server:" } }); });