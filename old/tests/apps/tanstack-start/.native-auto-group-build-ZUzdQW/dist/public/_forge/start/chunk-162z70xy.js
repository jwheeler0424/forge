import {
  __toESM,
  require_jsx_runtime
} from "./client-58x492wj.js";

// examples/tanstack-start/.native-auto-group-build-ZUzdQW/src/routes/.reports.tsx.forge-auto-route-1.tsx
var jsx_runtime = __toESM(require_jsx_runtime());
function Pending() {
  return /* @__PURE__ */ jsx_runtime.jsx("p", {
    className: "group-report",
    children: "group-pending-proof"
  });
}
function Boundary() {
  return /* @__PURE__ */ jsx_runtime.jsx("p", {
    className: "group-report",
    children: "group-error-proof"
  });
}
export {
  Boundary as errorComponent,
  Pending as pendingComponent
};
