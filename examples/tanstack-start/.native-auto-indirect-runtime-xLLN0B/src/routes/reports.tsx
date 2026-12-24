import { useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";

function View() { useEffect(() => { globalThis.indirectHydrated = true; }, []); return <h1 id="indirect-identity">{String((globalThis.router ||= {}).routesById["/reports"].options.component.name)}</h1>; }
export const Route = createFileRoute("/reports")({ component: View });