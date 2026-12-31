import {
  __toESM,
  require_jsx_runtime,
  shared,
  route
} from "./client-09x0a17r.js";

// examples/tanstack-start/.native-auto-local-LJ5ECd/src/routes/reports.tsx.forge-auto-route.tsx
var jsx_runtime = __toESM(require_jsx_runtime());
var label = "local-closure-proof";
function identity() {
  return shared;
}
function View() {
  return /* @__PURE__ */ jsx_runtime.jsxs("h1", {
    className: "local-report",
    children: [
      label,
      ":",
      identity() === shared ? shared.count : "wrong",
      ":",
      route.useLoaderData()
    ]
  });
}
export {
  View as default
};
