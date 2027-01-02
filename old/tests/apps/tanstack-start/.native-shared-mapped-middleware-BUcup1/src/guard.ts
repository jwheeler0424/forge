import { createMiddleware } from "@tanstack/react-start";
       export const guard = createMiddleware({ type: "function" })
         .client(({ next }) => next({ sendContext: { prefix: "mapped-client:" } }))
         .server(({ context, next }) => next({ context: { trace: context.prefix + "private-mapped-server:" } }));