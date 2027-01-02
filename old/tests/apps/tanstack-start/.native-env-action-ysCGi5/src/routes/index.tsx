import { createFileRoute } from "@tanstack/react-router";
      import { first, second } from "../actions";
        import { environment } from "../environment";
        export const Route = createFileRoute("/")({ loader: async () => [await first(), await second()], component: Page });
        
        import { useEffect, useState } from "react";
        function Page() {
          const [value, setValue] = useState(Route.useLoaderData().join(":"));
          const [branch, setBranch] = useState(environment());
          const [ready, setReady] = useState(false);
          useEffect(() => { setBranch(environment()); setReady(true); }, []);
          return <><button id="rpc" data-ready={ready} data-branch={branch} onClick={async () => setValue((await first()) + ":" + (await second()))}>Call</button><output>{value}</output></>;
        }
      