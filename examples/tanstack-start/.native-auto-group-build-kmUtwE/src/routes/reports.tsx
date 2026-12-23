import { createFileRoute } from "@tanstack/react-router";
import "../group.css";
function load() { globalThis.__forgeGroupLoaderCalled = (globalThis.__forgeGroupLoaderCalled ?? 0) + 1; return "group-loader-proof"; }
function View() { return <h1 className="group-report">group-view-proof:{Route.useLoaderData()}</h1>; }
export const Route = createFileRoute("/reports")({ codeSplitGroupings: [["loader", "component"]], loader: load, component: View });