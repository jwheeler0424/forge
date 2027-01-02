
      import { createFileRoute } from "@tanstack/react-router";
      import { first } from "../actions/first.functions";
      import { second } from "../actions/second.functions";
      export const Route = createFileRoute("/")({
        loader: async () => [await first(), await second()],
        component: () => <button onClick={() => Promise.all([first(), second()])}>{Route.useLoaderData().join(" ")}</button>,
      });
    