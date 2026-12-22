"use client";
import "./reports.css";
import { useEffect, useState } from "react";
export function Reports() {
  const [count, setCount] = useState(0);
  useEffect(() => { document.body.dataset.ready = "true"; }, []);
  return <button className="probe" onClick={() => setCount(count + 1)}>{count}</button>;
}