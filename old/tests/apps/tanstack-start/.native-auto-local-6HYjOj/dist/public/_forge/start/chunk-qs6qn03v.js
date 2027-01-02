import {
  __toESM,
  require_jsx_runtime,
  shared,
  Route2
} from "./client-0dek21sa.js";

// examples/tanstack-start/.native-auto-local-6HYjOj/src/routes/reports.tsx.forge-auto-route.tsx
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
      Route2.useLoaderData()
    ]
  });
}
export {
  View as default
};
