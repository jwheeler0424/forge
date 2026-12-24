import {
  __toESM,
  require_jsx_runtime,
  import_react
} from "./client-2r9mmw31.js";

// examples/tanstack-start/.native-auto-boundaries-build-28oVvC/src/routes/.index.tsx.forge-auto-route.tsx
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
