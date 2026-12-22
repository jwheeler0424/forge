
        import { createRootRoute, createRoute, createRouter, HeadContent, Outlet, Scripts, useRouter } from "@tanstack/react-router";
        import { Suspense, useActionState } from "react";
        import { loadFlight } from "forge-start:flight";
        import { delegateNativeForm, nativeFormAction, nativeFormRouteOptions } from "forge-start:native-forms";
        import "./counter.css";
        const root = createRootRoute({ component: () => <html><head><HeadContent /></head>
          <body><Outlet /><Scripts /></body></html> });
        const index = createRoute({ getParentRoute: () => root, path: "/", staleTime: Infinity,
          loader: ({ abortController }) => loadFlight(abortController.signal),
          component: function Page() {
            const router = useRouter();
            return <><button id="invalidate" onClick={() => router.invalidate()}>Invalidate</button>
              <Suspense fallback={null}>{index.useLoaderData()}</Suspense></>;
          } });
        const form = createRoute({ getParentRoute: () => root, path: "/form",
          ...nativeFormRouteOptions({ POST: ({ request, next }) => delegateNativeForm(request, next) }),
          component: function Form() {
            const [state, submit] = useActionState(nativeFormAction("/form"), 0, "/form");
            return <form action={submit}><input type="hidden" name="intent" value="increment" />
              <output id="form-state">{state}</output><button id="submit">Increment</button></form>;
          } });
        export function getRouter() { return createRouter({ routeTree: root.addChildren([index, form]) }); }