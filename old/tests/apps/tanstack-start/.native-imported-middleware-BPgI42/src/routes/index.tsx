
      import { useState } from "react";
      import { createFileRoute } from "@tanstack/react-router";
      import { action } from "../actions";
      import { guard as layer } from "middleware-condition-fixture/guard";
      
      if (typeof window === "undefined") {
        const client = layer.options.client;
        layer.options.client = (options) => {
          globalThis.directMiddlewareCalled = true;
          return client(options);
        };
      }
      export const Route = createFileRoute("/")({ loader: async () => ({ result: await action(), directCalled: !!globalThis.directMiddlewareCalled }), component: Page });
      function Page() {
        const [result, setResult] = useState("waiting");
        async function call(data) {
          try { setResult(await action({ data })); } catch { setResult("denied"); }
        }
        return <><p>{Route.useLoaderData().result}</p><p id="identity">{String(Route.useLoaderData().directCalled)}</p><button id="allow" data-layer={typeof layer} onClick={() => call("allowed")}>Allow</button><button id="block" onClick={() => call("blocked")}>Block</button><output>{result}</output></>;
      }
    