
        import { createRoot } from "react-dom/client";
        import { Suspense } from "react";
        import { createRootRoute, createRoute, createRouter, Link, Outlet, RouterProvider } from "C:/Users/Jonathan/Projects/forge/examples/tanstack-flight-proof/node_modules/@tanstack/react-router/dist/esm/index.js";
        import { createFromFetch } from "react-server-dom-parcel/client.browser";
        import { createFlightBrowserReferences } from "C:/Users/Jonathan/Projects/forge/src/plugins/flight-browser-references.ts";
        import { rscSerializationAdapter } from "C:/Users/Jonathan/Projects/forge/examples/tanstack-flight-proof/node_modules/@tanstack/react-start-rsc/dist/esm/serialization.client.js";
        import { CompositeComponent } from "C:/Users/Jonathan/Projects/forge/examples/tanstack-flight-proof/node_modules/@tanstack/react-start-rsc/dist/esm/CompositeComponent.js";
        import { awaitLazyElements } from "C:/Users/Jonathan/Projects/forge/examples/tanstack-flight-proof/node_modules/@tanstack/react-start-rsc/dist/esm/awaitLazyElements.js";
        import { CounterContext, initialCount } from "./shared";
        const generation = new URL("./", import.meta.url);
        const token = "forge:refresh-counter";
        const leafUrl = new URL(globalThis.leafName, generation).href;
        const parcelRequire = globalThis.parcelRequire = createFlightBrowserReferences({
          [token]: leafUrl,
          alias: leafUrl,
        });
        const root = createRoot(document.querySelector("#root"));
        const contextValue = { label: "original provider" };
        const renderer = new URL(location.href).searchParams.get("renderer");
        const [adapter] = rscSerializationAdapter();
        const proxyTypes = [];
        const flight = async (label) => {
          const response = fetch(new URL("flight?" + label, generation));
          if (!renderer) return createFromFetch(response);
          const stream = (await response).body;
          const proxy = adapter.fromSerializable({ kind: renderer, stream });
          const tree = await globalThis.flightDecodes.get(stream);
          await awaitLazyElements(tree);
          proxyTypes.push(renderer === "renderable" ? proxy.type : CompositeComponent);
          return proxy;
        };
        const decode = async (label) => root.render(
          <CounterContext.Provider value={contextValue}>{await flight(label)}</CounterContext.Provider>
        );
        globalThis.probe = { decode, parcelRequire, token, initialCount, proxyTypes, contextValue };
        if (location.pathname === "/") {
          await decode("initial");
        } else {
          let label = "initial";
          const parent = createRootRoute({ component: Outlet });
          const route = createRoute({
            getParentRoute: () => parent, path: "/counter", loader: async () => await flight(label),
            component: function CounterRoute() {
              const data = route.useLoaderData();
              return <><Suspense fallback={null}>{renderer === "composite" ? <CompositeComponent src={data} /> : data}</Suspense><Link to="/away">Away</Link></>;
            },
          });
          const away = createRoute({
            getParentRoute: () => parent, path: "/away", component: () => <Link to="/counter">Back</Link>,
          });
          const router = createRouter({ routeTree: parent.addChildren([route, away]) });
          globalThis.probe.invalidate = (nextLabel) => { label = nextLabel; return router.invalidate(); };
          root.render(<CounterContext.Provider value={contextValue}>
            <RouterProvider router={router} />
          </CounterContext.Provider>);
        }
      