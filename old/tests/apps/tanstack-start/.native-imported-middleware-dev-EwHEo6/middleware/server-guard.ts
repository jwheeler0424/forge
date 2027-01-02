
          import { createMiddleware } from "@tanstack/react-start";
          import { named } from "./named";
          import { type Missing } from "./type-only-missing";
          import { basename } from "path";
          export const guard = createMiddleware({ type: "function" })
            .client(({ next }) => next())
            .server(async ({ context, next }) => { void basename; return next({ context: { value: context.value + named() + (await import("./dynamic")).dynamic() } }); });
        