import { createFileRoute, Outlet } from "@tanstack/react-router";
import "../parent.css";
function Parent() { return <section><Outlet /></section>; }
export const Route = createFileRoute("/reports")({ component: Parent });