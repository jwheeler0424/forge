import { useEffect, useState } from "react";
      import { createFileRoute } from "@tanstack/react-router";
      import { first, second } from "../actions";
      export const Route = createFileRoute("/")({ loader: async () => [await first(), await second()], component: Page });
      function Page() { const values = Route.useLoaderData(); const [result, setResult] = useState("waiting"); useEffect(() => { document.body.dataset.ready = "true"; }, []); return <><p>{values.join("|")}</p><button id="run" onClick={async () => setResult([await first(), await second()].join("|"))}>Run</button><output>{result}</output></>; }