
      import { createFileRoute } from "@tanstack/vue-router";
      import { action } from "../actions";
      export const Route = createFileRoute("/")({ loader: () => action({ data: " ssr " }) });
    