import { createFileRoute, getRouteApi } from "@tanstack/react-router";
    import "../report-view.css";
    const label = "local-closure-proof";
const shared = { count: 0 };
shared.count++;
const route = getRouteApi("/reports");
function identity() { return shared; }
function View() { return <h1 className="local-report">{label}:{identity() === shared ? shared.count : "wrong"}:{route.useLoaderData()}</h1>; }
export const Route = createFileRoute("/reports")({ loader: () => shared.count, component: View });