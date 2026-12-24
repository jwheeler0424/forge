import { createSsrRpc } from '@tanstack/react-start/ssr-rpc';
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
export const first = createServerFn().middleware([group]).handler(createSsrRpc("3301be1ebd9e2ecbe2fecef70cba9e78380066093e5c378b4bcb357ac2c335e2"));
export const second = createServerFn().middleware([group]).handler(createSsrRpc("02869fa22ae8d7679613dd7d1ecaf40c3adea4713a21074401ab59bdf9a530aa"));
export { group, client, server };