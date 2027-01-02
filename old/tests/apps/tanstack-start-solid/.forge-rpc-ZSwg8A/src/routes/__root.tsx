
      import { createRootRoute, Outlet, Scripts } from "@tanstack/solid-router";
      import { HydrationScript } from "solid-js/web";
      export const Route = createRootRoute({ component: () => <html><head><HydrationScript /></head><body><Outlet /><Scripts /></body></html> });
    