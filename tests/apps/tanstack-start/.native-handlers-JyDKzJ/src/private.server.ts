import { createMiddleware } from "@tanstack/react-start";
       export const secret = "forge-handler-private-marker";
        export const staticItem = "forge-computed-private-marker";
       export const routeLayer = createMiddleware().server(({ next }) =>
         next({ context: { routeLayer: "forge-private-route-middleware" } }));
       export const methodLayer = createMiddleware().server(({ next }) =>
         next({ context: { methodLayer: "forge-private-method-middleware" } }));