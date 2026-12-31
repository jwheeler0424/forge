
      import { createFileRoute } from "@tanstack/react-router";
      export const Route = createFileRoute("/docs/hello")({
        component: () => <h1>Hello initial</h1>,
      });
    