import { createFileRoute } from "@tanstack/react-router";
       export const Route = createFileRoute("/mixed")({
         server: { handlers: { GET: ({ next }) => next() } },
         component: () => <p>Mixed page rendered</p>,
       });