import {
  __toESM,
  require_jsx_runtime,
  import_react
} from "./client-y4e07093.js";

// examples/tanstack-start/.native-auto-indirect-runtime-xLLN0B/src/routes/.index.tsx.forge-auto-route.tsx
var jsx_runtime = __toESM(require_jsx_runtime());
function Page() {
  const [hydrated, setHydrated] = import_react.useState(false);
  import_react.useEffect(() => setHydrated(true), []);
  return /* @__PURE__ */ jsx_runtime.jsx("h1", {
    "data-hydrated": hydrated,
    children: "TanStack Start + Forge"
  });
}
export {
  Page as component,
  Page as default
};
