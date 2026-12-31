"use client";
        import { useContext, useState } from "react";
        import { CounterContext, initialCount } from "./shared";
        export function Counter({ request }) {
          const [count, setCount] = useState(initialCount);
          const value = useContext(CounterContext);
          globalThis.observedContext = value;
          return <button data-context={value?.label} onClick={() => setCount(count + 1)}>After: {count} ({request})</button>;
        }
      