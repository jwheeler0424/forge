
        import { useEffect, useState } from "react";
        import { createFileRoute } from "@tanstack/react-router";
        import { greet } from "forge-reload-actions/greet";
        import { label } from "forge-reload-actions/label";
        export const Route = createFileRoute("/")({ component: Page });
        function Page() {
          const [ready, setReady] = useState(false);
          const [result, setResult] = useState("");
          useEffect(() => setReady(true), []);
          return <><button disabled={!ready} onClick={async () => setResult(await greet())}>{label}</button><output>{result}</output></>;
        }
      