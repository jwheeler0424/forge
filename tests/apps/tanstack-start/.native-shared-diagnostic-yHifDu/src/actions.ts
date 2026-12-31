import { createMiddleware, createServerFn } from "@tanstack/react-start";
    import { guard } from "./guard.server.ts";
    const client = createMiddleware({ type: "function" }).client(({ next }) => next());
    const group = createMiddleware({ type: "function" }).middleware(globalThis.flip ? [client] : []);
    export const first = createServerFn().middleware([group]).handler(() => guard());
    export const second = createServerFn().middleware([group]).handler(() => 2);