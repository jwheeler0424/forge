
      import { createServerFn as action, createMiddleware as middleware } from "@tanstack/react-start";
      const client = middleware({ type: "function" }).client(({ next }) => next({ sendContext: { prefix: "logical-client:" } }));
      const alternate = middleware({ type: "function" }).client(({ next }) => next({ sendContext: { prefix: "alternate-client:" } }));
      const server = middleware({ type: "function" }).server(({ context, next }) => next({ context: { trace: context.prefix + "private-logical:" } }));
      const flag = globalThis.__forgeLogicalFalse;
      const choice = (flag && globalThis.__forgeLogicalSkipped) || (globalThis.__forgeLogicalNull ?? globalThis.__forgeLogicalTrue);
      export const first = action().middleware(choice ? [globalThis.__forgeLogicalTrue ? client : alternate, server] : [server]).handler(({ context }) => context.trace + "private-first");
      export const second = action().middleware(((globalThis.__forgeLogicalTrue || globalThis.__forgeLogicalSkipped) && !(false ?? globalThis.__forgeLogicalSkipped)) ? [client, server] : [server]).handler(({ context }) => context.trace + "private-second");
    