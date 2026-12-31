
        import { useEffect, useState } from "react";
        import { createFileRoute } from "@tanstack/react-router";
        import { selected, target } from "@forge-fixture/public-actions/public";
        import { appAction } from "../app.functions";
        import { greet as direct } from "../../../../packages/action-provider/src/greet.functions";
        export const Route = createFileRoute("/")({
          loader: async () => [await appAction(), await selected(), await target(), await direct()],
          component: Page,
        });
        function Page() {
          const [ready, setReady] = useState(false);
          const [result, setResult] = useState("waiting");
          useEffect(() => setReady(true), []);
          return <><p>{Route.useLoaderData().join(" ")}</p><button disabled={!ready} onClick={async () => setResult(await selected())}>Call</button><output>{result}</output></>;
        }
      