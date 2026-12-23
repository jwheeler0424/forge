
          import { createMiddleware } from "@tanstack/react-start";
          import { named } from "./named";
          export const guard = createMiddleware({ type: "function" })
            .client(({ next }) => next())
            .server(async ({ context, next }) => next({ context: { value: context.value + named() + (await import("./dynamic")).dynamic() } }));
        