"use client";
import { useState } from "react";
export function Counter({ request }) {
  const [count, setCount] = useState(0);
  
  return <button id="counter" data-request={request} onClick={() => setCount(count + 1)}>Before: {count}</button>;
}