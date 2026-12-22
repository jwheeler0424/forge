
      import { useEffect, useState } from "react";
      import { createFileRoute } from "@tanstack/react-router";
      import { one, two } from "../actions/aliases";
      export const Route = createFileRoute("/")({
        loader: async () => [await one(), await two()],
        component: Page,
      });
      function Page() {
        const [result, setResult] = useState("waiting");
        const [hydrated, setHydrated] = useState(false);
        useEffect(() => setHydrated(true), []);
        return <><p>{Route.useLoaderData().join(" ")}</p><button id="first" data-hydrated={hydrated} onClick={async () => setResult(await one())}>First</button><button id="second" onClick={async () => setResult(await two())}>Second</button><output>{result}</output></>;
      }
    