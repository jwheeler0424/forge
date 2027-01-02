import {
  createRootRoute,
  createRoute,
  createRouter,
  HeadContent,
  Link,
  Outlet,
  Scripts,
} from "@tanstack/react-router";
import { Suspense, useActionState, useEffect, useState } from "react";
import { loadFlight, registerFlightRevision } from "forge-start:flight";
import {
  delegateNativeForm,
  nativeFormAction,
  nativeFormEnabled,
  nativeFormRouteOptions,
} from "forge-start:native-forms";

const rootRoute = createRootRoute({
  component: () => (
    <html lang="en">
      <head>
        <link rel="icon" href="data:," />
        <HeadContent />
      </head>
      <body>
        <Outlet />
        <Scripts />
      </body>
    </html>
  ),
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  staleTime: Infinity,
  loader: ({ abortController }) => loadFlight(abortController.signal),
  component: function FlightRoute() {
    const loaded = indexRoute.useLoaderData();
    const [revision, setRevision] = useState<{ loaded: typeof loaded; value: typeof loaded }>();
    useEffect(
      () =>
        registerFlightRevision((value) => {
          setRevision({ loaded, value });
          return true;
        }),
      [loaded],
    );
    return (
      <Suspense fallback={null}>{revision?.loaded === loaded ? revision.value : loaded}</Suspense>
    );
  },
});

const plainRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/plain",
  ...nativeFormRouteOptions({
    POST: async ({ request }) => new Response(await request.text(), { status: 201 }),
  }),
  component: () => <Link to="/">Open Flight</Link>,
});

const nativeFormPath = "/native-form";
const nativeFormRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: nativeFormPath,
  staleTime: Infinity,
  ...nativeFormRouteOptions({
    POST: ({ request, next }) => {
      if (request.headers.get("content-type")?.split(";", 1)[0] === "text/plain")
        return new Response("ordinary POST");
      return delegateNativeForm(request, next);
    },
  }),
  loader: ({ serverContext }) => serverContext?.__forgeNativeFormState?.[0] ?? 0,
  component: function NativeForm() {
    const [state, submit] = useActionState(nativeFormAction(nativeFormPath), 0, nativeFormPath);
    const [hydrated, setHydrated] = useState(false);
    useEffect(() => setHydrated(true), []);
    return (
      <form action={submit}>
        <input type="hidden" name="intent" value="increment" />
        <output id="native-form-state">{state}</output>
        <output id="native-form-loader">{nativeFormRoute.useLoaderData()}</output>
        <button data-hydrated={hydrated}>Increment</button>
      </form>
    );
  },
});

export function getRouter() {
  return createRouter({
    routeTree: rootRoute.addChildren([
      indexRoute,
      plainRoute,
      ...(nativeFormEnabled(nativeFormPath) ? [nativeFormRoute] : []),
    ]),
  });
}
