import { createFileRoute } from "@tanstack/vue-router";
      import { first, second } from "../actions";
        export const Route = createFileRoute("/")({ loader: async () => [await first(), await second()] });