import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({ component: _forgeLazyRouteComponent(() => import("./route.tsx.forge-auto-route.tsx"), "component") });
import { lazyRouteComponent as _forgeLazyRouteComponent } from "@tanstack/react-router";