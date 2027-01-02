import { createFileRoute } from "@tanstack/react-router";
    import { shared } from "../report-view";
    import "../effect-view.css";
      function View() { const data = Route.useLoaderData(); return <h1 className="effect-report">lazy-import-closure-proof:{shared.label}:{data.effect}:{data.shared === shared ? "same" : "different"}</h1>; }
    export const Route = createFileRoute("/effects")({ loader: () => ({ effect: globalThis.__forgeLocalImportEffect, shared }), component: View });