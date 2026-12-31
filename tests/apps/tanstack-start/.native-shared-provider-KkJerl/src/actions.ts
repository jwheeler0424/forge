
      import { createServerFn, createMiddleware } from "@tanstack/react-start";
      
      const client = createMiddleware({ type: "function" }).client(({ next }) => next());
      const selected = createMiddleware({ type: "function" }).server(({ next }) => next({ context: { selected: "private-selected" } }));
      const alternate = createMiddleware({ type: "function" }).server(({ next }) => next({ context: { selected: "private-alternate" } }));
      const choice = globalThis.__forgeSharedChoice;
      const group = createMiddleware({ type: "function" }).middleware(choice ? [client, selected] : [alternate]);
      export const first = createServerFn().middleware([group]).handler(({ context }) => { globalThis.__forgeSharedValue = false; return context.selected + "" + ":first"; });
      export const second = createServerFn().middleware([group]).handler(({ context }) => context.selected + ":second");
    