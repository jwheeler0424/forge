
        import { createRootRoute, createRoute, createRouter, HeadContent, Outlet, Scripts, useRouter } from "@tanstack/react-router";
        import { Suspense } from "react";
        import { loadFlight } from "forge-start:flight";
        const root = createRootRoute({ component: () => <html><head><HeadContent /></head>
          <body><Outlet /><Scripts /></body></html> });
        const index = createRoute({ getParentRoute: () => root, path: "/", staleTime: Infinity,
          loader: ({ abortController }) => loadFlight(abortController.signal),
          component: function Page() {
            const router = useRouter();
            return <><button id="invalidate" onClick={() => router.invalidate()}>Invalidate</button>
              <Suspense fallback={null}>{index.useLoaderData()}</Suspense></>;
          } });
        export function getRouter() { return createRouter({ routeTree: root.addChildren([index]) }); }