
      import { createServerFn as action, createMiddleware as middleware } from "@tanstack/react-start";
      const leaf = middleware({ type: "function" })
        .client(({ next }) => next({ sendContext: { prefix: "forge-multi-client:" } }))
        .server(({ context, next }) => next({ context: { trace: (context.trace ?? context.prefix) + "leaf:" } }));
      const branch = middleware({ type: "function" }).middleware([leaf])
        .server(({ context, next }) => next({ context: { trace: context.trace + "private-branch:" } }));
      const tail = middleware({ type: "function" })
        .server(({ context, next }) => next({ context: { trace: (context.trace ?? context.prefix) + "private-tail:" } }));
      export const first = action().middleware([branch, tail]).handler(({ context }) => context.trace + "private-first");
      export const second = action().middleware([tail, branch]).handler(({ context }) => context.trace + "private-second");
    