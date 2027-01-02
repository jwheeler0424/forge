import { createFileRoute as fileRoute } from "@tanstack/react-router";
import { Report as ReportView } from "../report-view";
export const Route = fileRoute("/reports")({
  loader: async () => { await Route.options.component.preload(); return { title: globalThis.__forgeReportPreloaded }; },
  component: ReportView,
});