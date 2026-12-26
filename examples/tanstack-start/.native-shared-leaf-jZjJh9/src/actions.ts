import { createServerFn, createMiddleware } from "@tanstack/react-start";
       import { secret } from "./leaf.server";
       const client = createMiddleware({ type: "function" }).client(({ next }) => next());
       const group = createMiddleware({ type: "function" }).middleware(globalThis.__forgeSharedChoice ? [client] : []);
       export const first = createServerFn().middleware([group]).handler(() => secret("first"));
       export const second = createServerFn().middleware([group]).handler(() => secret("second"));