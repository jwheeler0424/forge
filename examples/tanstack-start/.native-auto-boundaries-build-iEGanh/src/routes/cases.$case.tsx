import { createFileRoute, notFound } from "@tanstack/react-router";
import "../boundaries.css";
const shared = { count: 0 };
shared.count++;
function View() { return <h1 className="boundary">boundary-main:{shared.count}</h1>; }
function ErrorView({ error }) { return <h1 className="boundary">boundary-error:{shared.count}:{error.message}</h1>; }
function PendingView() { return <h1 className="boundary">boundary-pending:{shared.count}</h1>; }
function NotFoundView() { return <h1 className="boundary">boundary-missing:{shared.count}</h1>; }
export const Route = createFileRoute("/cases/$case")({
  loader: async ({ params }) => {
    if (params.case === "error") throw new Error("boundary-loader-error");
    if (params.case === "missing") throw notFound();
    if (params.case === "pending") await new Promise((resolve) => { globalThis.__releaseBoundaryPending = resolve; });
    return shared.count;
  },
  pendingMs: 20,
  pendingMinMs: 20,
  component: View,
  errorComponent: ErrorView,
  pendingComponent: PendingView,
  notFoundComponent: NotFoundView,
});