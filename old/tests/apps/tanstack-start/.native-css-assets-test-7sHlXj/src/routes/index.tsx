import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import "./home.css";
import fontUrl from "./fixture.font.woff2";

export const Route = createFileRoute("/")({ component: Page });

function Page() {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  return <h1 data-hydrated={hydrated} data-font={fontUrl}>TanStack Start + Forge</h1>;
}
