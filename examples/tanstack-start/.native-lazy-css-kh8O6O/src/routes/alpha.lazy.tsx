import { createLazyFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import "./shared.css";
import "./alpha.css";
function Page() {
  useEffect(() => { document.body.dataset.hydrated = 'true'; }, []);
  return <h1 className="forge-proof">alpha</h1>;
}
export const Route = createLazyFileRoute("/alpha")({ component: Page });