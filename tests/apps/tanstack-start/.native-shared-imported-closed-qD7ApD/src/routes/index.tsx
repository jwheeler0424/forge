import { useEffect, useState } from "react";
      import { createFileRoute } from "@tanstack/react-router";
      import { first, second } from "../actions";
      import { guard } from "../guard";
      const original = guard.options.client;
      guard.options.client = (options) => { globalThis.__forgeSharedImportedCalled = true; return original(options); };
      export const Route = createFileRoute("/")({ loader: async () => [await first(), await second(), !!globalThis.__forgeSharedImportedCalled], component: Page });
      function Page() {
        const values = Route.useLoaderData();
        const [result, setResult] = useState("waiting");
        useEffect(() => { document.body.dataset.ready = "true"; }, []);
        return <><p id="ssr">{values.join("|")}</p><button id="run" onClick={async () => setResult([await first(), await second(), !!globalThis.__forgeSharedImportedCalled].join("|"))}>Run</button><output>{result}</output></>;
      }