import { useEffect } from "react";
  import { createFileRoute } from "@tanstack/react-router";
import "../child.css";
  function Child() { useEffect(() => { document.body.dataset.childReady = 'true'; }, []); return <h1 className="nested-cascade">Nested</h1>; }
export const Route = createFileRoute("/reports/child")({ component: Child });