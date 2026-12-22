
        import { createRouter } from "@tanstack/react-router";
        import { routeTree } from "virtual:tanstack-route-tree";
        export function getRouter() { return createRouter({ routeTree }); }