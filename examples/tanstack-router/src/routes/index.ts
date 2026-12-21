import { createElement } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  component: () =>
    createElement(
      "section",
      null,
      createElement("h1", null, "TanStack Router + Forge"),
      createElement(Link, { to: "/posts/$postId", params: { postId: "first" } }, "First post"),
      createElement(Link, { to: "/reports" }, "Reports"),
    ),
});
