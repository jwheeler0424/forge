import { createElement } from "react";
import { createRootRoute, Link, Outlet } from "@tanstack/react-router";

export const Route = createRootRoute({
  component: () =>
    createElement("main", null, createElement(Link, { to: "/" }, "Home"), createElement(Outlet)),
});
