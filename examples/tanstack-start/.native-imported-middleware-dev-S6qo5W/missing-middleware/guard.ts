
    import { createMiddleware } from "@tanstack/react-start";
    export const guard = createMiddleware({ type: "function" })
      .client(({ next }) => next({ sendContext: { value: "package-recovered" } }))
      .server(({ context, next }) => next({ context: { value: context.value } }));
  