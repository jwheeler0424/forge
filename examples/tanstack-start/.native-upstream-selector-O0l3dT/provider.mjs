import { createServerRpc } from '@tanstack/react-start/server-rpc';
import { createServerFn, createMiddleware } from "@tanstack/react-start";
const client = createMiddleware({
  type: "function"
}).client(({
  next
}) => next());
const server = createMiddleware({
  type: "function"
}).server(({
  next
}) => next({
  context: {
    secret: "private-upstream"
  }
}));
const choice = globalThis.__forgeUpstreamFirst && globalThis.__forgeUpstreamSecond;
const group = createMiddleware({
  type: "function"
}).middleware(choice ? [client, server] : [server]);
const first_createServerFn_handler = createServerRpc({
  id: "3301be1ebd9e2ecbe2fecef70cba9e78380066093e5c378b4bcb357ac2c335e2",
  name: "first",
  filename: "actions.ts"
}, opts => first.__executeServer(opts));
const first = createServerFn().middleware([group]).handler(first_createServerFn_handler, () => "private-first");
const second_createServerFn_handler = createServerRpc({
  id: "02869fa22ae8d7679613dd7d1ecaf40c3adea4713a21074401ab59bdf9a530aa",
  name: "second",
  filename: "actions.ts"
}, opts => second.__executeServer(opts));
const second = createServerFn().middleware([group]).handler(second_createServerFn_handler, () => "private-second");
export { first_createServerFn_handler, second_createServerFn_handler };
export { group, client, server };