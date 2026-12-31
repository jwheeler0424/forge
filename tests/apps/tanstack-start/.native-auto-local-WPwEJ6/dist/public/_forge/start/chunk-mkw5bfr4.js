import {
  __toESM,
  require_jsx_runtime,
  Route2
} from "./client-jf6b586p.js";

// examples/tanstack-start/.native-auto-local-WPwEJ6/src/routes/.posts.$postId.tsx.forge-auto-route.tsx
var jsx_runtime = __toESM(require_jsx_runtime());
function Post() {
  const { title } = Route2.useLoaderData();
  return /* @__PURE__ */ jsx_runtime.jsx("h1", {
    children: title
  });
}
export {
  Post as component,
  Post as default
};
