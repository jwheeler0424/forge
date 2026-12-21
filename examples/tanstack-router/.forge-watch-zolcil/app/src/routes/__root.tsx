
      import { createRootRoute, Outlet } from "@tanstack/react-router";
      export const Route = createRootRoute({ component: () => <Outlet />, notFoundComponent: () => <h1>Not found</h1> });
    