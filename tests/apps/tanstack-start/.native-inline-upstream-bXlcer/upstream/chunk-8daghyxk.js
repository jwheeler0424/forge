// @bun
import {
  TSS_SERVER_FUNCTION,
  createServerFn,
  createMiddleware
} from "./chunk-t5cfpvxd.js";

// tests/apps/tanstack-start/node_modules/@tanstack/start-server-core/dist/esm/createServerRpc.js
var createServerRpc = (serverFnMeta, splitImportFn) => {
  const url = process.env.TSS_SERVER_FN_BASE + serverFnMeta.id;
  return Object.assign(splitImportFn, {
    url,
    serverFnMeta,
    [TSS_SERVER_FUNCTION]: true
  });
};
// tests/apps/tanstack-start/.native-inline-upstream-bXlcer/src/leaf.server.ts
import { writeFileSync } from "fs";
writeFileSync("C:\\Users\\Jonathan\\Projects\\forge\\tests\\apps\\tanstack-start\\.native-inline-upstream-bXlcer\\application-executed", "executed");
function secret(value) {
  const marker = "private-inline-leaf-marker";
  if (value === marker)
    throw new Error("unexpected");
  return "private-inline-" + value;
}

// tests/apps/tanstack-start/.native-inline-upstream-bXlcer/src/upstream-provider.mjs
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
var first_createServerFn_handler = createServerRpc({
  id: "b71dd0450df082ae1df5144adfae77390722455a208c4a44e9f8cb2eeb25bbee",
  name: "first",
  filename: "src/actions.ts"
}, (opts) => first.__executeServer(opts));
var first = createServerFn().middleware(selected ? [globalThis.__forgeInlineSlot ? client : alternate, server] : [server]).handler(first_createServerFn_handler, () => {
  globalThis.__forgeInlineEvents.push("first");
  return secret("first");
});
var second_createServerFn_handler = createServerRpc({
  id: "426ec0c63ff6dae1d700ceaec6e90bea4bd5ce31a85b759195ba9c97033fe9e3",
  name: "second",
  filename: "src/actions.ts"
}, (opts) => second.__executeServer(opts));
var second = createServerFn().middleware(selected ? [client, server] : [server]).handler(second_createServerFn_handler, () => {
  globalThis.__forgeInlineEvents.push("second");
  return secret("second");
});
server.options.server = ((original) => (args) => {
  globalThis.__forgeInlineEvents.push("server:identity");
  return original(args);
})(server.options.server);
globalThis.__forgeInlineEvents.push("configured");
export {
  first_createServerFn_handler,
  second_createServerFn_handler
};
