import {
  __toESM,
  require_jsx_runtime,
  Route2
} from "./client-b4frsnxw.js";

// examples/tanstack-start/.native-auto-group-build-y4DFrF/src/routes/.reports.tsx.forge-auto-route.tsx
var jsx_runtime = __toESM(require_jsx_runtime());
async function load({ deps }) {
  globalThis.__forgeGroupLoaderCalled = (globalThis.__forgeGroupLoaderCalled ?? 0) + 1;
  if (deps.fail) {
    if (typeof document !== "undefined")
      await new Promise((resolve) => {
        globalThis.__releaseGroupLoader = resolve;
      });
    throw new Error("loader failed");
  }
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
