import { createFileRoute } from "@tanstack/react-router";
        export const Route = createFileRoute("/posts/$postId/details")({
          loader: ({ params }) => params.postId.toUpperCase(),
        });