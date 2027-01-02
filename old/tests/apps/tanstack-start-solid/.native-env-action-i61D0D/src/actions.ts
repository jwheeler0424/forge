
      import { createMiddleware, createServerFn, createIsomorphicFn } from "@tanstack/solid-start";
      const middleware = createMiddleware({ type: "function" }).client(({ next }) =>
        createIsomorphicFn().client(() => next()).server(() => next({ context: { secret: "private-middleware" } }))());
      export const action = createServerFn().middleware([middleware]).handler(() => "private-action");
    