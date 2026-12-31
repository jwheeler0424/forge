import { createServerFn, createMiddleware } from "@tanstack/react-start";
         const client = createMiddleware({ type: "function" }).client(({ next }) => next());
         const group = createMiddleware({ type: "function" }).middleware(globalThis.__forgeDynamicImportExecuted ? [client] : []);
         export const first = createServerFn().middleware([group]).handler(async () => (await import("./actions")).first === first);
         export const second = createServerFn().middleware([group]).handler(() => 2);