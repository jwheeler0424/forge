import { createServerRpc } from '@tanstack/react-start/server-rpc';
import { createServerFn, createMiddleware } from "@tanstack/react-start";
import { secret } from "./leaf.server";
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
const first_createServerFn_handler = createServerRpc({
  id: "b71dd0450df082ae1df5144adfae77390722455a208c4a44e9f8cb2eeb25bbee",
  name: "first",
  filename: "src/actions.ts"
}, opts => first.__executeServer(opts));
const first = createServerFn().middleware(selected ? [globalThis.__forgeInlineSlot ? client : alternate, server] : [server]).handler(first_createServerFn_handler, () => {
  globalThis.__forgeInlineEvents.push("first");
  return secret("first");
});
const second_createServerFn_handler = createServerRpc({
  id: "426ec0c63ff6dae1d700ceaec6e90bea4bd5ce31a85b759195ba9c97033fe9e3",
  name: "second",
  filename: "src/actions.ts"
}, opts => second.__executeServer(opts));
const second = createServerFn().middleware(selected ? [client, server] : [server]).handler(second_createServerFn_handler, () => {
  globalThis.__forgeInlineEvents.push("second");
  return secret("second");
});
server.options.server = (original => args => {
  globalThis.__forgeInlineEvents.push("server:identity");
  return original(args);
})(server.options.server);
globalThis.__forgeInlineEvents.push("configured");
export { first_createServerFn_handler, second_createServerFn_handler };