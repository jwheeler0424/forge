import {
  __toESM,
  require_jsx_runtime,
  shared,
  Route
} from "./client-tk5bw162.js";

// examples/tanstack-start/.native-auto-local-D7H5d1/src/routes/.effects.tsx.forge-auto-route.tsx
var jsx_runtime = __toESM(require_jsx_runtime());
function View() {
  const data = Route.useLoaderData();
  return /* @__PURE__ */ jsx_runtime.jsxs("h1", {
    className: "effect-report",
    children: [
      "lazy-import-closure-proof:",
      shared.label,
      ":",
      data.effect,
      ":",
      data.shared === shared ? "same" : "different"
    ]
  });
}
export {
  View as component,
  View as default
};
