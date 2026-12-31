import {
  __toESM,
  require_jsx_runtime,
  shared2,
  Route3
} from "./client-td0kne4f.js";

// examples/tanstack-start/.native-auto-local-8SSTw5/src/routes/.reports.tsx.forge-auto-route.tsx
var jsx_runtime = __toESM(require_jsx_runtime());
var label = "local-closure-proof";
var getLabel = () => label;
function identity() {
  return shared2;
}
function View() {
  return /* @__PURE__ */ jsx_runtime.jsxs("h1", {
    className: "local-report",
    children: [
      getLabel(),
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
