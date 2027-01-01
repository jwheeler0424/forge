import { createFileRoute as fileRoute } from "@tanstack/react-router";
        import { staticItem } from "../private.server";
       const key = "server";
       const optionKey = key;
       const method = "GET";
        const handlers = { [method]: () => new Response(staticItem, { headers: { "x-route": "static" } }) };
       export const Route = fileRoute("/items/special")({
         [optionKey]: { ["handlers"]: handlers },
       });