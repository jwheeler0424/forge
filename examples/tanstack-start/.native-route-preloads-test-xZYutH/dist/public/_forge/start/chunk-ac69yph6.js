import {
  __toESM,
  require_jsx_runtime,
  createLazyFileRoute
} from "./client-satsev7b.js";

// examples/tanstack-start/.native-route-preloads-test-xZYutH/src/routes/reports.lazy.tsx
var jsx_runtime = __toESM(require_jsx_runtime(), 1);
var Route = createLazyFileRoute("/reports")({ component: () => /* @__PURE__ */ jsx_runtime.jsx("h1", {
  className: "forge-reports",
  children: "Forge lazy reports"
}) });
export {
  Route
};
