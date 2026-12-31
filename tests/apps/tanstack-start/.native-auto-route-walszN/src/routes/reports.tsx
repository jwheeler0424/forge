import { createFileRoute as fileRoute } from "@tanstack/react-router";
import { Report as ReportView } from "../report-view";
export const Route = fileRoute("/reports")({
  loader: () => ({ title: "eager-report-loader-proof" }),
  component: ReportView,
});