
      import { createServerFn as action, createMiddleware as middleware } from "@tanstack/react-start";
      const client = middleware({ type: "function" }).client(({ next }) => { globalThis.__forgeUnstableExecuted; return next(); });
      const server = middleware({ type: "function" }).server(({ next }) => { globalThis.__forgeUnstableExecuted; return next(); });
      const choice = globalThis.__forgeUnstablePredicate && true;
      export const first = action().middleware(choice ? [client, server] : [server]).handler(() => { globalThis.__forgeUnstableExecuted; return "private-first"; });
    