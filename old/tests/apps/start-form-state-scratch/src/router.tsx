import {
  createRootRoute,
  createRoute,
  createRouter,
  HeadContent,
  Outlet,
  Scripts,
} from "@tanstack/react-router";
import { createContext, useActionState, useContext, useEffect, useState } from "react";

export type FormState = [number, string, string, number];
export type RenderData = { formState: FormState; trace: string[] };
export const RenderContext = createContext<{
  data?: RenderData;
  action: (previous: number, data: FormData) => Promise<number>;
}>(null!);

const rootRoute = createRootRoute({
  component: function Document() {
    const { data } = useContext(RenderContext);
    return (
      <html lang="en">
        <head>
          <link rel="icon" href="data:," />
          <HeadContent />
        </head>
        <body>
          <Outlet />
          <script
            id="form-data"
            type="application/json"
            dangerouslySetInnerHTML={{
              __html: JSON.stringify(data ?? null).replaceAll("<", "\\u003c"),
            }}
          />
          <Scripts />
        </body>
      </html>
    );
  },
});

export const page = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  staleTime: Infinity,
  loader: ({ serverContext }) => {
    serverContext?.trace?.push("loader");
    return serverContext?.trace?.join(",") ?? "GET";
  },
  component: function Counter() {
    const { action } = useContext(RenderContext);
    const [state, submit] = useActionState(action, 0, "/");
    const [hydrated, setHydrated] = useState(false);
    useEffect(() => setHydrated(true), []);
    return (
      <form action={submit}>
        <output id="state">{state}</output>
        <span id="trace">{page.useLoaderData()}</span>
        <span id="hydrated">{hydrated ? "yes" : "no"}</span>
        <button>Increment</button>
      </form>
    );
  },
});

export function getRouter() {
  return createRouter({ routeTree: rootRoute.addChildren([page]), dehydrate: () => null });
}
