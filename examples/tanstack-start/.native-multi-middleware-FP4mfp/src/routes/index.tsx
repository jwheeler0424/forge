
      import { createFileRoute } from "@tanstack/react-router";
      import { first, second } from "../actions";
      export const Route = createFileRoute("/")({
        loader: async () => ({ first: await first(), second: await second() }),
        component: Page,
      });
      function Page() {
        const { first, second } = Route.useLoaderData();
        return <><p>{first}</p><p>{second}</p></>;
      }
    