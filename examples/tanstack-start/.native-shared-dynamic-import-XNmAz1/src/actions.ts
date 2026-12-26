import { createServerFn, createMiddleware } from "@tanstack/react-start";
       import { join as serverJoin } from "node:path";
       const client = createMiddleware({ type: "function" }).client(({ next }) => next());
       const group = createMiddleware({ type: "function" }).middleware(globalThis.__forgeDynamicImportExecuted ? [client] : []);
       export const first = createServerFn().middleware([group]).handler(() => serverJoin("private-first", "value"));
       export const second = createServerFn().middleware([group]).handler(() => serverJoin("private-second", "value"));