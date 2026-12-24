declare module "virtual:tanstack-route-tree" {
  export const routeTree: import("@tanstack/react-router").AnyRoute;
  export const forgePlugin: "tanstack-router";
  export const forgeRoutes: string[];
}
