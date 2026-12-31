import { createElement } from "react";
import { createLazyFileRoute } from "@tanstack/react-router";

export const Route = createLazyFileRoute("/_dashboard/reports")({
  component: () => createElement("h1", null, "Dashboard reports"),
});
