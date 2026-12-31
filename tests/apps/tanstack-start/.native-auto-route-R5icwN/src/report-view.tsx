import { getRouteApi } from "@tanstack/react-router";
import "./report-view.css";
const route = getRouteApi("/reports");
export function Report() {
  return <h1 className="auto-report">auto-report-view-proof:{route.useLoaderData().title}</h1>;
}
Report.preload = async () => { globalThis.__forgeReportPreloaded = "eager-report-loader-proof"; };