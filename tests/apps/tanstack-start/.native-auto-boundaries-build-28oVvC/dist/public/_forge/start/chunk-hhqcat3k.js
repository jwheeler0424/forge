import {
  __toESM,
  require_jsx_runtime,
  shared
} from "./client-2r9mmw31.js";

// examples/tanstack-start/.native-auto-boundaries-build-28oVvC/src/routes/.cases.$case.tsx.forge-auto-route.tsx
var jsx_runtime = __toESM(require_jsx_runtime());
function View() {
  return /* @__PURE__ */ jsx_runtime.jsxs("h1", {
    className: "boundary",
    children: [
      "boundary-main:",
      shared.count
    ]
  });
}
function ErrorView({ error }) {
  return /* @__PURE__ */ jsx_runtime.jsxs("h1", {
    className: "boundary",
    children: [
      "boundary-error:",
      shared.count,
      ":",
      error.message
    ]
  });
}
function PendingView() {
  return /* @__PURE__ */ jsx_runtime.jsxs("h1", {
    className: "boundary",
    children: [
      "boundary-pending:",
      shared.count
    ]
  });
}
function NotFoundView() {
  return /* @__PURE__ */ jsx_runtime.jsxs("h1", {
    className: "boundary",
    children: [
      "boundary-missing:",
      shared.count
    ]
  });
}
export {
  View as component,
  View as default,
  ErrorView as errorComponent,
  NotFoundView as notFoundComponent,
  PendingView as pendingComponent
};
