
          import { createMemoryHistory, createRouter } from "@tanstack/react-router";
          import { routeTree, forgeRoutes } from "virtual:tanstack-route-tree";
          const prefix = "";
          const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [prefix + "/posts/one/details"] }) });
          declare module "@tanstack/react-router" { interface Register { router: typeof router } }
          const location = router.buildLocation({ to: "/posts/$postId/details", params: { postId: "one" } });
          if (location.pathname !== prefix + "/posts/one/details") throw new Error(location.pathname);
          await router.load();
          const parent = router.state.matches.find((match) => match.routeId === prefix + "/posts/$postId");
          if (parent?.loaderData !== "ONE") throw new Error("Synthetic loader did not run");
          for (const [path, expected] of [["/", "index"], ["/combined", "combined"]]) {
            const pathname = prefix && path === "/" ? prefix : prefix + path;
            const pieceRouter = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [pathname] }) });
            await pieceRouter.load();
            if (pieceRouter.state.matches.at(-1)?.loaderData !== expected) throw new Error("Loader failed for " + path + ": " + JSON.stringify(pieceRouter.state.matches));
            if (path === "/combined" && !Reflect.get(pieceRouter.routesById, prefix + path).options.component) {
              throw new Error("Combined component missing");
            }
          }
          for (const piece of ["component","errorComponent","pendingComponent","notFoundComponent"]) {
            if (Reflect.get(globalThis, piece)) throw new Error(piece + " imported eagerly");
            const component = Reflect.get(Reflect.get(router.routesById, prefix + "/" + piece).options, piece);
            if (typeof component?.preload !== "function") throw new Error("Missing " + piece);
            await component.preload();
            if (!Reflect.get(globalThis, piece)) throw new Error(piece + " did not load");
          }
          const lazyRouter = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [prefix + "/lazy"] }) });
          await lazyRouter.load();
          if (!Reflect.get(lazyRouter.routesById, prefix + "/lazy").options.component) throw new Error("Lazy route did not load");
          if (!forgeRoutes.includes(prefix + "/real")) throw new Error("Missing real route");
        