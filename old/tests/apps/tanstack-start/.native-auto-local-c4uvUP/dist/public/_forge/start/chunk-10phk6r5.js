import {
  __toESM,
  require_jsx_runtime,
  shared,
  route
} from "./client-h6fp1xwk.js";

// examples/tanstack-start/.native-auto-local-c4uvUP/src/report-view.ts
var label = "local-closure-proof";

// examples/tanstack-start/.native-auto-local-c4uvUP/src/routes/reports.tsx.forge-auto-route.tsx
var jsx_runtime = __toESM(require_jsx_runtime());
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
