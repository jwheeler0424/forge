import { createFileRoute } from "@tanstack/react-router";
       import { secret } from "../private.server";
       export const Route = createFileRoute("/items/$itemId")({
         server: { handlers: {
           GET: ({ params }) => new Response(secret + ":" + params.itemId),
           HEAD: ({ params }) => new Response(null, { headers: { "x-item-id": params.itemId } }),
           POST: async ({ request }) => new Response(await request.text(), { status: 201 }),
         } },
         component: () => <p>Item page</p>,
       });