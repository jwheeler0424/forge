import {
  __toESM,
  require_jsx_runtime,
  Route2
} from "./client-d4bg1w7j.js";

// examples/tanstack-start/.native-auto-local-Yd2gfm/src/routes/posts.$postId.tsx.forge-auto-route.tsx
var jsx_runtime = __toESM(require_jsx_runtime());
function Post() {
  const { title } = Route2.useLoaderData();
  return /* @__PURE__ */ jsx_runtime.jsx("h1", {
    children: title
  });
}
export {
  Post as default
};
