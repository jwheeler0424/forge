import {
  __toESM,
  require_jsx_runtime,
  shared,
  Route2
} from "./client-rcv28m8p.js";

// examples/tanstack-start/.native-auto-local-Fr1zoq/src/routes/.reports.tsx.forge-auto-route.tsx
var jsx_runtime = __toESM(require_jsx_runtime());
var label = "local-closure-proof";
var getLabel = () => label;
function identity() {
  return shared;
}
function View() {
  return /* @__PURE__ */ jsx_runtime.jsxs("h1", {
    className: "local-report",
    children: [
      getLabel(),
      ":",
      identity() === shared ? shared.count : "wrong",
      ":",
      Route2.useLoaderData()
    ]
  });
}
export {
  View as component,
  View as default
};
