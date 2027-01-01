// @bun
import {
  TSS_SERVER_FUNCTION,
  createServerFn,
  createMiddleware
} from "./chunk-t5cfpvxd.js";

// tests/apps/tanstack-start/.native-inline-upstream-bXlcer/src/upstream-resolver.mjs
async function getServerFnById(id) {
  const provider = await import("./chunk-8daghyxk.js");
  if (id === globalThis.__forgeInlineIds[0])
    return provider.first_createServerFn_handler;
  if (id === globalThis.__forgeInlineIds[1])
    return provider.second_createServerFn_handler;
  throw new Error("unknown server function");
}
// tests/apps/tanstack-start/node_modules/@tanstack/start-server-core/dist/esm/createSsrRpc.js
var createSsrRpc = (functionId) => {
  const url = process.env.TSS_SERVER_FN_BASE + functionId;
  const serverFnMeta = { id: functionId };
  const fn = async (...args) => {
    return (await getServerFnById(functionId, { origin: "server" }))(...args);
  };
  return Object.assign(fn, {
    url,
    serverFnMeta,
    [TSS_SERVER_FUNCTION]: true
  });
};
// tests/apps/tanstack-start/.native-inline-upstream-bXlcer/src/upstream-caller.mjs
var client = createMiddleware({
  type: "function"
}).client((args) => {
  globalThis.__forgeInlineEvents.push("client:" + args.middleware.includes(client));
  return args.next();
});
var alternate = createMiddleware({
  type: "function"
}).client((args) => {
  globalThis.__forgeInlineEvents.push("alternate:" + args.middleware.includes(alternate));
  return args.next();
});
var server = createMiddleware({
  type: "function"
}).server(({
  next
}) => {
  globalThis.__forgeInlineEvents.push("server");
  if (!globalThis.__forgeInlineAuthorized)
    throw new Error("forbidden");
  return next();
});
var flag = globalThis.__forgeInlineFalse;
var selected = flag && globalThis.__forgeInlineSkipped || (globalThis.__forgeInlineNull ?? globalThis.__forgeInlineChoice);
var first = createServerFn().middleware(selected ? [globalThis.__forgeInlineSlot ? client : alternate, server] : [server]).handler(createSsrRpc("b71dd0450df082ae1df5144adfae77390722455a208c4a44e9f8cb2eeb25bbee"));
var second = createServerFn().middleware(selected ? [client, server] : [server]).handler(createSsrRpc("426ec0c63ff6dae1d700ceaec6e90bea4bd5ce31a85b759195ba9c97033fe9e3"));
server.options.server = ((original) => (args) => {
  globalThis.__forgeInlineEvents.push("server:identity");
  return original(args);
})(server.options.server);
globalThis.__forgeInlineEvents.push("configured");
export {
  first,
  second
};
