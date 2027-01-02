import { createLazyFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
function Reports() {
  const [count, setCount] = useState(0);
  useEffect(() => { document.body.dataset.ready = "true"; }, []);
  return <button className="probe" onClick={() => setCount(count + 1)}>{count}</button>;
}
export const Route = createLazyFileRoute("/reports")({ component: Reports });