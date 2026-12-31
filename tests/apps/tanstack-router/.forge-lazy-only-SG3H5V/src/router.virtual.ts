
        import { createMemoryHistory, createRouter } from "@tanstack/react-router";
        import { forgeRoutes, routeTree } from "virtual:tanstack-route-tree";
        const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ["/posts/one/details"] }) });
        declare module "@tanstack/react-router" { interface Register { router: typeof router } }
        const location = router.buildLocation({ to: "/posts/$postId/details", params: { postId: "one" } });
        if (location.pathname !== "/posts/one/details") throw new Error(location.pathname);
        if (String(forgeRoutes) !== "/posts/$postId,/posts/$postId/details") throw new Error(String(forgeRoutes));
        if (Reflect.get(globalThis, "lazyOnlyLoaded")) throw new Error("Lazy route imported eagerly");
        await router.load();
        const [, parent, child] = router.state.matches;
        if (parent?.routeId !== "/posts/$postId" || child?.routeId !== "/posts/$postId/details" ||
            child.loaderData !== "ONE" || !router.routesById["/posts/$postId"].options.component ||
            !Reflect.get(globalThis, "lazyOnlyLoaded")) throw new Error("Lazy route did not load");
      