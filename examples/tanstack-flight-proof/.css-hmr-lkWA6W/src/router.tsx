import { createRootRoute, createRoute, createRouter, HeadContent, Link, Outlet, Scripts } from "@tanstack/react-router";
import { Suspense } from "react";
import { loadFlight } from "forge-start:flight";
const root = createRootRoute({ component: () => <html><head><HeadContent/></head><body>
<Link to="/">Home</Link><Link to="/reports">Reports</Link><Outlet/><Scripts/></body></html> });
const home = createRoute({ getParentRoute: () => root, path: "/", component: () => <h1>Home</h1> });
const route = createRoute({ getParentRoute: () => root, path: "/reports", staleTime: Infinity,
  loader: ({ abortController }) => loadFlight(abortController.signal),
  component: () => <Suspense fallback={null}>{route.useLoaderData()}</Suspense> });
export const getRouter = () => createRouter({ routeTree: root.addChildren([home, route]) });