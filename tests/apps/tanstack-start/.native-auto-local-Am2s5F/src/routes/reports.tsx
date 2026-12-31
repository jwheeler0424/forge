import { createFileRoute } from "@tanstack/react-router";
    import "../report-view.css";
    const label = "local-closure-proof", getLabel = () => label;
const shared = { count: 0 };
shared.count++;
function identity() { return shared; }
    function View() { return <h1 className="local-report">{getLabel()}:{identity() === shared ? shared.count : "wrong"}:{Route.useLoaderData()}</h1>; }
export const Route = createFileRoute("/reports")({ loader: () => shared.count, component: View });