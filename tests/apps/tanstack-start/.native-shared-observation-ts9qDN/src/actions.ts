import { createServerFn, createMiddleware } from "@tanstack/react-start";
       const client = createMiddleware({ type: "function" }).client((args) => args.next({ sendContext: { observation: typeof args.middleware[0].options.middleware[1].options.server + ":" + typeof args.validator } }));
       const server = createMiddleware({ type: "function" }).server(({ next }) => next({ context: { value: "private-observation" } }));
       const choice = globalThis.__forgeParityChoice;
       const group = createMiddleware({ type: "function" }).middleware(choice ? [client, server] : [server]);
       export const first = createServerFn().middleware([group]).validator((value) => value).handler(({ context }) => context.observation + ":" + context.value);
       export const second = createServerFn().middleware([group]).validator((value) => value).handler(({ context }) => context.observation + ":" + context.value);