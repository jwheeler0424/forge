import {
  __toESM,
  require_jsx_runtime,
  getRouteApi
} from "./client-eb42f45g.js";

// src/report-view.tsx
var jsx_runtime = __toESM(require_jsx_runtime(), 1);
var route = getRouteApi("/reports");
function Report() {
  return /* @__PURE__ */ jsx_runtime.jsxs("h1", {
    className: "auto-report",
    children: [
      "auto-report-view-proof:",
      route.useLoaderData().title
    ]
  });
}
export {
  Report
};
