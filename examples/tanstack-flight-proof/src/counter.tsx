"use client";

import { useState } from "react";
import "./second-counter.css";

export default function SecondCounter() {
  const [count, setCount] = useState(20);
  return (
    <button className="second-counter" onClick={() => setCount(count + 1)}>
      Second: {count}
    </button>
  );
}
