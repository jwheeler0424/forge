import { createMiddleware } from "@tanstack/react-start";
      import "./bridge";
       export const guard = createMiddleware({ type: "function" })
         .client(({ next }) => next({ sendContext: { trace: "ssr:" } }))
         .server(({ context, next }) => {  return next({ context: { trace: context.trace + "private-guard:" } }); });