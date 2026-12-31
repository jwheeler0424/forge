import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_dashboard/reports")({
  loader: () => ({ title: "Reports" }),
});
