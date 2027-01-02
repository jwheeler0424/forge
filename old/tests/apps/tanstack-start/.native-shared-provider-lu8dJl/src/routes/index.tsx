
      import { useEffect, useState } from "react";
      import { createFileRoute } from "@tanstack/react-router";
      import { first, second } from "../actions";
      export const Route = createFileRoute("/")({ loader: async () => ({ first: await first(), second: await second() }), component: Page });
      function Page() {
        const data = Route.useLoaderData();
        const [result, setResult] = useState("waiting");
        useEffect(() => { document.body.dataset.ready = "true"; }, []);
        return <><p id="ssr">{data.first}|{data.second}</p><button id="run" onClick={async () => { const one = await first(); globalThis.__forgeSharedValue = false; const two = await second(); setResult(one + "|" + two); }}>Run</button><output>{result}</output></>;
      }
    