import { createServerFn, createMiddleware } from "@tanstack/react-start";
       import { guard } from "./guard";
       const choice = globalThis.__forgeSharedImportedChoice;
       const group = createMiddleware({ type: "function" }).middleware(choice ? [guard] : []);
       export const first = createServerFn().middleware([group]).handler(({ context }) => context.trace + "private-first");
       export const second = createServerFn().middleware([group]).handler(({ context }) => context.trace + "private-second");