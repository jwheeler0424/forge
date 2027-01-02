import { createMiddleware } from "@tanstack/react-start";
      import { first } from "./actions";
       export const guard = createMiddleware({ type: "function" })
         .client(({ next }) => next({ sendContext: { trace: "ssr:" } }))
         .server(({ context, next }) => { void first; return next({ context: { trace: context.trace + "private-guard:" } }); });