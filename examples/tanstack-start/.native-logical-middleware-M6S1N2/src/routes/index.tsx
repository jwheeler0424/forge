
      import { useEffect, useState } from "react";
      import { createFileRoute } from "@tanstack/react-router";
      import { first, second } from "../actions";
      export const Route = createFileRoute("/")({ loader: async () => ({ first: await first(), second: await second() }), component: Page });
      function Page() {
        const data = Route.useLoaderData();
        const [result, setResult] = useState("waiting");
        useEffect(() => { document.body.dataset.ready = "true"; }, []);
        return <><p>{data.first}</p><p>{data.second}</p><button id="run-first" onClick={async () => setResult(await first())}>First</button><button id="run" onClick={async () => setResult(await second())}>Second</button><output>{result}</output></>;
      }
    