
      import { createFileRoute } from "@tanstack/react-router";
      export const Route = createFileRoute("/docs/new")({
        component: () => <h1>New route</h1>,
      });
    