
      import { useEffect, useState } from "react";
      import { createFileRoute } from "@tanstack/react-router";
      import { selected } from "../actions/second";
      export const Route = createFileRoute("/")({
        loader: async () => await selected(),
        component: Page,
      });
      function Page() {
        const [result, setResult] = useState("waiting");
        const [hydrated, setHydrated] = useState(false);
        useEffect(() => setHydrated(true), []);
        return <><p>{Route.useLoaderData()}</p><button data-hydrated={hydrated} onClick={async () => setResult(await selected())}>Call</button><output>{result}</output></>;
      }
    