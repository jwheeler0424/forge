import { Report } from "../report-view";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import "./home.css";

export const Route = createFileRoute("/")({ component: Page, loader: () => Report.name });

function Page() {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  return <h1 data-hydrated={hydrated}>TanStack Start + Forge</h1>;
}
