import {
  __toESM,
  require_jsx_runtime,
  import_react2
} from "./client-y4e07093.js";

// examples/tanstack-start/.native-auto-indirect-runtime-xLLN0B/src/routes/.reports.tsx.forge-auto-route.tsx
var jsx_runtime = __toESM(require_jsx_runtime());
function View() {
  import_react2.useEffect(() => {
    globalThis.indirectHydrated = true;
  }, []);
  return /* @__PURE__ */ jsx_runtime.jsx("h1", {
    id: "indirect-identity",
    children: String((globalThis.router ||= {}).routesById["/reports"].options.component.name)
  });
}
export {
  View as component,
  View as default
};
