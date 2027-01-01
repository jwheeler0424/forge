import { createSsrRpc } from '@tanstack/react-start/ssr-rpc';
import { createServerFn, createMiddleware } from "@tanstack/react-start";
const client = createMiddleware({
  type: "function"
}).client(args => {
  globalThis.__forgeInlineEvents.push("client:" + args.middleware.includes(client));
  return args.next();
});
const alternate = createMiddleware({
  type: "function"
}).client(args => {
  globalThis.__forgeInlineEvents.push("alternate:" + args.middleware.includes(alternate));
  return args.next();
});
const server = createMiddleware({
  type: "function"
}).server(({
  next
}) => {
  globalThis.__forgeInlineEvents.push("server");
  if (!globalThis.__forgeInlineAuthorized) throw new Error("forbidden");
  return next();
});
const flag = globalThis.__forgeInlineFalse;
const selected = flag && globalThis.__forgeInlineSkipped || (globalThis.__forgeInlineNull ?? globalThis.__forgeInlineChoice);
export const first = createServerFn().middleware(selected ? [globalThis.__forgeInlineSlot ? client : alternate, server] : [server]).handler(createSsrRpc("b71dd0450df082ae1df5144adfae77390722455a208c4a44e9f8cb2eeb25bbee"));
export const second = createServerFn().middleware(selected ? [client, server] : [server]).handler(createSsrRpc("426ec0c63ff6dae1d700ceaec6e90bea4bd5ce31a85b759195ba9c97033fe9e3"));
server.options.server = (original => args => {
  globalThis.__forgeInlineEvents.push("server:identity");
  return original(args);
})(server.options.server);
globalThis.__forgeInlineEvents.push("configured");