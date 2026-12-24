import { createFileRoute } from "@tanstack/react-router";
let count = 0;
function View() { return <h1>unsupported-eager-proof:{++count}</h1>; }
export const Route = createFileRoute("/fallback")({ component: View });