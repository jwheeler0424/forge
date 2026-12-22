"use client";
        import { useState } from "react";
        const signature = $RefreshSig$();
        export function Counter({ request }) {
          signature();
          const [count, setCount] = useState(0);
          return <button onClick={() => setCount(count + 1)}>After: {count} ({request})</button>;
        }
        signature(Counter, "useState{count}");
        $RefreshReg$(Counter, "counter");
      