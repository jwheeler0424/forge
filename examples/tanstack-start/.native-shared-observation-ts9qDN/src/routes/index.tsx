import { useEffect, useState } from "react";
       import { createFileRoute } from "@tanstack/react-router";
       import { first, second } from "../actions";
       export const Route = createFileRoute("/")({ loader: async () => await first(), component: Page });
       function Page() {
         const value = Route.useLoaderData();
         const [result, setResult] = useState("waiting");
         useEffect(() => { document.body.dataset.ready = "true"; }, []);
         return <><p id="ssr">{value}</p><button id="run" onClick={async () => setResult(await second())}>Run</button><output>{result}</output></>;
       }