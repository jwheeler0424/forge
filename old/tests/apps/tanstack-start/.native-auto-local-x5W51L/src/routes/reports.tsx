import { createFileRoute } from "@tanstack/react-router";
    import "../report-view.css";
    const label = "local-closure-proof", getLabel = () => label;
let shared = { count: 0 };
shared = { count: shared.count + 1 };
function identity() { return shared; }
    function View() { return <h1 className="local-report">{getLabel()}:{identity() === shared ? shared.count : "wrong"}:{Route.useLoaderData()}</h1>; }
export const Route = createFileRoute("/reports")({ loader: () => (shared = { count: shared.count }, shared.count), component: View });