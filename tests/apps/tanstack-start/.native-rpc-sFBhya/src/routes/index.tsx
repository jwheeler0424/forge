
      import { useState } from "react";
      import { createFileRoute } from "@tanstack/react-router";
      import { greet } from "../action";
      import { readGreeting } from "../greeting";
      export const Route = createFileRoute("/")({ loader: () => readGreeting(), component: Page });
      function Page() {
        const [result, setResult] = useState("waiting");
        const call = async (data: string) => {
          try { setResult(await greet({ data })); }
          catch { setResult("rejected"); }
        };
        return <><h1>{Route.useLoaderData()}</h1><button id="invalid" onClick={() => call(" ")}>Invalid greeting</button><button id="valid" onClick={() => call(" BONJOUR ")}>Call action</button><output>{result}</output></>;
      }
    