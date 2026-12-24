import {
  __toESM,
  require_jsx_runtime,
  Route
} from "./client-y4984f92.js";

// examples/tanstack-start/.native-auto-group-build-7rfxXg/src/routes/.posts.$postId.tsx.forge-auto-route.tsx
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
