import { useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import "../literal-array.css";
const events = ["first"];
events.push("second");
const labels = ["private-array-lazy-proof", 7, true, null];
function getLabels() { return labels; }
function View() {
  useEffect(() => { document.body.dataset.arrayHydrated = 'true'; }, []);
  return <h1 className="literal-array">{labels[0]}:{String(labels === getLabels())}:{Route.useLoaderData()}</h1>;
}
export const Route = createFileRoute("/reports")({ loader: () => events.join(","), component: View });