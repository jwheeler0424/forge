"use client";
        import { useState } from "react";
        import { initialCount } from "./shared";
        export function Counter({ request }) {
          const [count, setCount] = useState(initialCount);
          return <button onClick={() => setCount(count + 1)}>After: {count} ({request})</button>;
        }
      