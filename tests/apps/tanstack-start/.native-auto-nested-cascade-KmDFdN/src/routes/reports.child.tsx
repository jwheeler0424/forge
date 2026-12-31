import { createFileRoute } from "@tanstack/react-router";
import "../child.css";
function Child() { return <h1 className="nested-cascade">Nested</h1>; }
export const Route = createFileRoute("/reports/child")({ component: Child });