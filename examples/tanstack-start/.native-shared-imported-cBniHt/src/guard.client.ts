import { createMiddleware } from "@tanstack/react-start";
       export const guard = createMiddleware({ type: "function" })
         .client(({ next }) => next({ sendContext: { trace: "browser:" } }))
         .server(({ next }) => next({ context: { trace: "private-browser-sentinel" } }));