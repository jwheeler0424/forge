import {
  createRootRoute,
  createRoute,
  createRouter,
  HeadContent,
  Outlet,
  Scripts,
} from "@tanstack/solid-router";
import { createSignal, onMount } from "solid-js";
import { HydrationScript } from "solid-js/web";

function Home(): JSX.Element {
  const [count, setCount] = createSignal(0);
  onMount(() => {
    document.documentElement.dataset.hydrated = "true";
  });
  return (
    <main>
      <h1>Solid Start production SSR</h1>
      <button id="counter" onClick={() => setCount(count() + 1)}>
        {count()}
      </button>
    </main>
  );
}

const rootRoute = createRootRoute({
  component: () => (
    <html lang="en">
      <head>
        <HydrationScript />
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
  component: Home,
});

export function getRouter() {
  return createRouter({ routeTree: rootRoute.addChildren([indexRoute]) });
}
