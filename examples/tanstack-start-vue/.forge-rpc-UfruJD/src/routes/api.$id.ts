
      import { createFileRoute } from "@tanstack/vue-router";
      import { marker } from "../private.server";
      export const Route = createFileRoute("/api/$id")({
        server: { handlers: { GET: ({ params }) => new Response(marker + params.id) } },
      });
    