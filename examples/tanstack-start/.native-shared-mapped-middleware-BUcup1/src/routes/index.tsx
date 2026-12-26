import { createFileRoute } from "@tanstack/react-router";
       import { first, second } from "../actions";
       export const Route = createFileRoute("/")({
         loader: async () => ({ first: await first(), second: await second() }),
         component: () => { const data = Route.useLoaderData(); return <><p>{data.first}</p><p>{data.second}</p></>; },
       });