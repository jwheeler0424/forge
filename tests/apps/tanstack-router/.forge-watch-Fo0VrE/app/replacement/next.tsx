
      import { createFileRoute } from "@tanstack/react-router";
      export const Route = createFileRoute("/other/next")({
        component: () => <h1>Replacement initial</h1>,
      });
    