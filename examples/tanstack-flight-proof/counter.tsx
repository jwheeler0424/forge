"use client";

import { useEffect, useRef, useState } from "react";
import "./counter.css";

if (typeof useState !== "function") throw new Error("Client boundary leaked into the RSC graph");

export function Counter({ initial }: { initial: number }) {
  const [count, setCount] = useState(initial);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.setAttribute("data-hydrated", "true");
  }, []);
  return (
    <button
      ref={button}
      className="flight-counter"
      type="button"
      onClick={() => setCount((previous) => previous + 1)}
    >
      Count: {count}
    </button>
  );
}

export default function Caption() {
  return <p>Default client export</p>;
}
