import { createFileRoute } from "@tanstack/react-router";
       export const Route = createFileRoute("/items/special")({
         server: { handlers: { GET: () => new Response("static item", { headers: { "x-route": "static" } }) } },
       });