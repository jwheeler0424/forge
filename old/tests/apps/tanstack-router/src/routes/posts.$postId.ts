import { createElement } from "react";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";

export const Route = createFileRoute("/posts/$postId")({
  loader: ({ params }) => {
    if (params.postId !== "first") throw notFound();
    return { title: "First post" };
  },
  component: () =>
    createElement(
      "section",
      null,
      createElement("h1", null, Route.useLoaderData().title),
      createElement(Link, { to: "/posts/$postId", params: { postId: "missing" } }, "Missing post"),
    ),
  notFoundComponent: () => createElement("h1", null, "Post not found"),
});
