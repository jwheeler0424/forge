import { createElement } from "react";
import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/_dashboard")({
  component: () => createElement("section", { "aria-label": "Dashboard" }, createElement(Outlet)),
});
