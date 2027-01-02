import {
  __toESM,
  require_jsx_runtime,
  Route
} from "./client-rcv28m8p.js";

// examples/tanstack-start/.native-auto-local-Fr1zoq/src/routes/.posts.$postId.tsx.forge-auto-route.tsx
var jsx_runtime = __toESM(require_jsx_runtime());
function Post() {
  const { title } = Route.useLoaderData();
  return /* @__PURE__ */ jsx_runtime.jsx("h1", {
    children: title
  });
}
export {
  Post as component,
  Post as default
};
