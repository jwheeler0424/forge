import { createFileRoute } from "@tanstack/react-router";
       import "../api-private";
       import {} from "../api-empty-import";
       import { unused } from "../api-unused";
       export const Route = createFileRoute("/api-only")({
         server: { handlers: { GET: () => new Response("API only") } },
       });