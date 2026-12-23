import { createFileRoute } from "@tanstack/react-router";
import { label } from "../report-view";
    function View() { return <h1 className="local-report">{label}:{Route.useLoaderData()}</h1>; }
export const Route = createFileRoute("/effects")({ loader: () => globalThis.__forgeLocalImportEffect, component: View });