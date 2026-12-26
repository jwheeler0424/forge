import { createMiddleware } from "@tanstack/react-start";
       export const guard = createMiddleware({ type: "function" })
         .client(({ next }) => next({ sendContext: { prefix: "mapped-client:" } }));