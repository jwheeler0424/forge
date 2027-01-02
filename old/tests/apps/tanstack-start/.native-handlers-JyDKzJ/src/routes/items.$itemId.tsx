import { createFileRoute } from "@tanstack/react-router";
       import { methodLayer, routeLayer, secret } from "../private.server";
       function getRouteMiddleware() {
         return [routeLayer];
       }
       const middleware = getRouteMiddleware();
       function readMethod() {
         const method = Reflect.get(globalThis, Symbol.for("forge-runtime-private-handler-method"));
         if (method !== "GET") throw new Error("Runtime method has not been supplied");
         return method;
       }
       const handlers = ({ createHandlers: build }) => {
         const method = readMethod();
         return build({
           [method]: {
             middleware: [methodLayer],
             handler: ({ context, params }) => new Response(
               secret + ":" + params.itemId + ":" + context.routeLayer + ":" + context.methodLayer,
             ),
           },
           HEAD: ({ params }) => new Response(null, { headers: { "x-item-id": params.itemId } }),
           POST: async ({ request }) => new Response(await request.text(), { status: 201 }),
         });
       };
       const server = { middleware, handlers };
       const options = {
         server,
         component: () => <p>Item page</p>,
       };
       export const Route = createFileRoute("/items/$itemId")(options);
const unrelated = { server: true };