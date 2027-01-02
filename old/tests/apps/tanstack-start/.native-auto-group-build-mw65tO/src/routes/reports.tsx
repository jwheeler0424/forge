import { createFileRoute } from "@tanstack/react-router";
import "../group.css";
import "../group-override.css";
async function load({ deps }) {
  globalThis.__forgeGroupLoaderCalled = (globalThis.__forgeGroupLoaderCalled ?? 0) + 1;
  if (deps.fail) {
    if (typeof document !== "undefined") await new Promise(resolve => { globalThis.__releaseGroupLoader = resolve; });
    throw new Error("loader failed");
  }
  return "group-loader-proof";
}
function View() { return <h1 className="group-report">group-view-proof:{Route.useLoaderData()}</h1>; }
function Pending() { return <p className="group-report">group-pending-proof</p>; }
function Boundary() { return <p className="group-report">group-error-proof</p>; }
export const Route = createFileRoute("/reports")({
  codeSplitGroupings: [["loader", "component"], ["errorComponent", "pendingComponent"]],
  validateSearch: search => ({ fail: search.fail === true }), loaderDeps: ({ search }) => search,
  pendingMs: 20, pendingMinMs: 20, loader: load, component: View,
  errorComponent: Boundary, pendingComponent: Pending,
});