import { createServerFn, createMiddleware } from "@tanstack/react-start";
       import { guard } from "./guard";
       const group = createMiddleware({ type: "function" }).middleware(globalThis.__forgeMappedChoice ? [guard] : []);
       export const first = createServerFn().middleware([group]).handler(({ context }) => context.trace + "private-mapped-first");
       export const second = createServerFn().middleware([group]).handler(({ context }) => context.trace + "private-mapped-second");