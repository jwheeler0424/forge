import { createFileRoute } from "@tanstack/react-router";
import "../group.css";
async function load({ deps }) { globalThis.__forgeGroupLoaderCalled = (globalThis.__forgeGroupLoaderCalled ?? 0) + 1; if (deps.fail) { await new Promise(resolve => setTimeout(resolve, 350)); throw new Error("loader failed"); } return "group-loader-proof"; }
function View() { return <h1 className="group-report">group-view-proof:{Route.useLoaderData()}</h1>; }
function Pending() { return <p className="group-report">group-pending-proof</p>; }
function Boundary() { return <p className="group-report">group-error-proof</p>; }
export const Route = createFileRoute("/reports")({
  codeSplitGroupings: [["loader", "component"], ["errorComponent", "pendingComponent"]],
  validateSearch: search => ({ fail: search.fail === true }), loaderDeps: ({ search }) => search,
  pendingMs: 0, pendingMinMs: 300, loader: load, component: View,
  errorComponent: Boundary, pendingComponent: Pending,
});