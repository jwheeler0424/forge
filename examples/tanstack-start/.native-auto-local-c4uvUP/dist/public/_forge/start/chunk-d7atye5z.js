import {
  __toESM,
  require_react,
  require_jsx_runtime
} from "./client-h6fp1xwk.js";

// examples/tanstack-start/.native-auto-local-c4uvUP/src/routes/index.tsx.forge-auto-route.tsx
var import_react = __toESM(require_react());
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
  Page as default
};
