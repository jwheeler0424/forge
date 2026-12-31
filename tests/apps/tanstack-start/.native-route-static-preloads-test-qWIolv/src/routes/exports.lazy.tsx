import { createLazyFileRoute } from "@tanstack/react-router";
import { Heading } from "../shared-heading";
import "./exports.css";
export const Route = createLazyFileRoute("/exports")({ component: () => <Heading title="forge-lazy-exports" /> });