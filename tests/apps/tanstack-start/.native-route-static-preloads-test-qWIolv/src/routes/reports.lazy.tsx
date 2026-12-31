import { createLazyFileRoute } from "@tanstack/react-router";
import { Heading } from "../shared-heading";
import "./reports.css";
export const Route = createLazyFileRoute("/reports")({ component: () => <Heading title="forge-lazy-reports" /> });