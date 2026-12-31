
      import { createMiddleware, createServerFn } from "@tanstack/solid-start";
      import { renderToString } from "./private.server";
      const client = createMiddleware({ type: "function" }).client(({ next }) =>
        next({ sendContext: { label: typeof window === "undefined" ? "ssr" : "chrome" } }));
      export const action = createServerFn({ method: "POST" }).middleware([client]).handler(({ context }) =>
        context.label + (renderToString(() => <i>solid-provider-private</i>).includes("<i") ? ":server" : ":wrong"));
    