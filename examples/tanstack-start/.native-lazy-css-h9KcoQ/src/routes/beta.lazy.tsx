import { createLazyFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import "./shared.css";
import "./beta.css";
function Page() {
  useEffect(() => { document.body.dataset.hydrated = 'true'; }, []);
  return <h1 className="forge-proof">beta</h1>;
}
export const Route = createLazyFileRoute("/beta")({ component: Page });