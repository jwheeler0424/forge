import { createServerFn, createMiddleware } from "@tanstack/react-start"; import { secret } from "./leaf.server";
      const client = createMiddleware({ type: "function" }).client((args) => { globalThis.__forgeInlineEvents.push("client:" + args.middleware.includes(client)); return args.next(); });
      const alternate = createMiddleware({ type: "function" }).client((args) => { globalThis.__forgeInlineEvents.push("alternate:" + args.middleware.includes(alternate)); return args.next(); });
      const server = createMiddleware({ type: "function" }).server(({ next }) => { globalThis.__forgeInlineEvents.push("server"); if (!globalThis.__forgeInlineAuthorized) throw new Error("forbidden"); return next(); });
      const flag = globalThis.__forgeInlineFalse; const selected = (flag && globalThis.__forgeInlineSkipped) || (globalThis.__forgeInlineNull ?? globalThis.__forgeInlineChoice);
      export const first = createServerFn().middleware(selected ? [globalThis.__forgeInlineSlot ? client : alternate, server] : [server]).handler(() => { globalThis.__forgeInlineEvents.push("first"); return secret("first"); });
      export const second = createServerFn().middleware(selected ? [client, server] : [server]).handler(() => { globalThis.__forgeInlineEvents.push("second"); return secret("second"); });
      server.options.server = ((original) => (args) => { globalThis.__forgeInlineEvents.push("server:identity"); return original(args); })(server.options.server);
      globalThis.__forgeInlineEvents.push("configured");