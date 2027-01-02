import {
  __toESM,
  require_jsx_runtime,
  Route2
} from "./client-2kjqf5xr.js";

// examples/tanstack-start/.native-auto-group-build-xAj2oS/src/routes/reports.tsx.forge-auto-route.tsx
var jsx_runtime = __toESM(require_jsx_runtime());
function load() {
  globalThis.__forgeGroupLoaderCalled = (globalThis.__forgeGroupLoaderCalled ?? 0) + 1;
  return "group-loader-proof";
}
function View() {
  return /* @__PURE__ */ jsx_runtime.jsxs("h1", {
    className: "group-report",
    children: [
      "group-view-proof:",
      Route2.useLoaderData()
    ]
  });
}
export {
  View as component,
  View as default,
  load as loader
};
