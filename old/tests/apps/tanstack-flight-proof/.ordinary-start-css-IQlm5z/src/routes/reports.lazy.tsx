
        import { createLazyFileRoute } from "@tanstack/react-router";
        import { useEffect, useState } from "react";
        
        function Counter() {
          const [count, setCount] = useState(0);
          const [ready, setReady] = useState(false);
          useEffect(() => setReady(true), []);
          return <button className={"probe"} disabled={!ready} onClick={() => setCount(count + 1)}>Count: {count}</button>;
        }
        export const Route = createLazyFileRoute("/reports")({ component: Counter });