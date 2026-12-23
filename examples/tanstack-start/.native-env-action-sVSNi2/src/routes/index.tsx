import { createFileRoute } from "@tanstack/react-router";
       import { action } from "../actions";
       export const Route = createFileRoute("/")({
         loader: () => action(), component: () => <p>{Route.useLoaderData()}</p>,
       });