import {
  __toESM,
  require_jsx_runtime,
  shared2,
  Route3
} from "./client-p8xkjggw.js";

// examples/tanstack-start/.native-auto-local-nT3N2N/src/routes/.reports.tsx.forge-auto-route.tsx
var jsx_runtime = __toESM(require_jsx_runtime());
var label = "local-closure-proof";
function identity() {
  return shared2;
}
function View() {
  return /* @__PURE__ */ jsx_runtime.jsxs("h1", {
    className: "local-report",
    children: [
      label,
      ":",
      identity() === shared2 ? shared2.count : "wrong",
      ":",
      Route3.useLoaderData()
    ]
  });
}
export {
  View as component,
  View as default
};
