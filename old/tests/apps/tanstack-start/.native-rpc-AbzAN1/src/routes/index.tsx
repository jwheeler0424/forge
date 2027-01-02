
      import { useState } from "react";
      import { createFileRoute } from "@tanstack/react-router";
      import { greet } from "../actions/greet";
      import { readGreeting } from "../greeting";
      import { guarded } from "../guarded";
      export const Route = createFileRoute("/")({ loader: async () => ({ greeting: await readGreeting(), guarded: await guarded({ data: "ssr" }) }), component: Page });
      function Page() {
        const [result, setResult] = useState("waiting");
        const call = async (data: string) => {
          try { setResult(await greet({ data })); }
          catch { setResult("rejected"); }
        };
        const callGuarded = async (data: string) => {
          try { setResult(await guarded({ data })); }
          catch { setResult("guard rejected: " + data); }
        };
        return <><h1>{Route.useLoaderData().greeting}</h1><p>{Route.useLoaderData().guarded}</p><button id="invalid" onClick={() => call(" ")}>Invalid greeting</button><button id="valid" onClick={() => call(" BONJOUR ")}>Call action</button><button id="client-blocked" onClick={() => callGuarded("client-blocked")}>Blocked in Chrome</button><button id="blocked" onClick={() => callGuarded("blocked")}>Blocked</button><button id="guard-invalid" onClick={() => callGuarded(" ")}>Invalid guarded action</button><button id="allowed" onClick={() => callGuarded(" ALLOWED ")}>Allowed</button><output>{result}</output></>;
      }
    