
        import { createMemoryHistory, createRouter } from "@tanstack/vue-router";
        import { routeTree, forgeRoutes } from "virtual:tanstack-route-tree";
        import type { FileRoutesByFullPath, FileRoutesByTo, FileRoutesById, FileRouteTypes } from "./routeTree.gen";
        type Equal<Left, Right> = (<Value>() => Value extends Left ? 1 : 2) extends
          (<Value>() => Value extends Right ? 1 : 2) ? true : false;
        type Assert<Condition extends true> = Condition;
        type To = "/lazy" | "/posts/$postId" | "/posts/$postId/details" | "/posts/$postId/extra";
        type FullPaths = To | "/posts/$postId/";
        type Ids = Exclude<FullPaths, "/posts/$postId/extra"> | "__root__" | "/posts/$postId/_layout" | "/posts/$postId/_layout/extra";
        type Check = [
          Assert<Equal<keyof FileRoutesByFullPath, FullPaths>>,
          Assert<Equal<keyof FileRoutesByTo, To>>,
          Assert<Equal<keyof FileRoutesById, Ids>>,
          Assert<Equal<FileRouteTypes["fullPaths"], FullPaths>>,
          Assert<Equal<FileRouteTypes["to"], To>>,
          Assert<Equal<FileRouteTypes["id"], Ids>>,
          Assert<Equal<FileRoutesByFullPath["/posts/$postId"], FileRoutesById["/posts/$postId"]>>,
          Assert<Equal<FileRoutesByTo["/posts/$postId"], FileRoutesById["/posts/$postId/"]>>,
          Assert<Equal<FileRoutesByFullPath["/posts/$postId/"], FileRoutesById["/posts/$postId/"]>>,
          Assert<Equal<FileRoutesByTo["/posts/$postId/extra"], FileRoutesById["/posts/$postId/_layout/extra"]>>,
          Assert<Equal<typeof routeTree.types.fileRouteTypes, FileRouteTypes>>,
        ];
        const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ["/posts/one/details"] }) });
        declare module "@tanstack/vue-router" { interface Register { router: typeof router } }
        const location = router.buildLocation({ to: "/posts/$postId/details", params: { postId: "one" } });
        if (location.pathname !== "/posts/one/details") throw new Error("Wrong built location");
        if (!forgeRoutes.includes("/posts/$postId")) throw new Error("Missing synthetic route");
        if (Reflect.get(globalThis, "componentLoaded") || Reflect.get(globalThis, "lazyLoaded")) throw new Error("Companion loaded eagerly");
        const component: unknown = Reflect.get(Reflect.get(router.routesById, "/posts/$postId").options, "component");
        const preload = Reflect.get(Object(component), "preload");
        if (typeof preload !== "function") throw new Error("Missing component preload");
        await preload();
        if (!Reflect.get(globalThis, "componentLoaded")) throw new Error("Component did not load");
        await router.load();
        const parent = router.state.matches.find((match) => match.routeId === "/posts/$postId");
        if (parent?.loaderData !== "ONE" || router.state.matches.at(-1)?.routeId !== "/posts/$postId/details") throw new Error("Nested route or loader failed");
        const lazyRouter = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ["/lazy"] }) });
        await lazyRouter.load();
        if (!Reflect.get(globalThis, "lazyLoaded") || !Reflect.get(lazyRouter.routesById, "/lazy").options.component) throw new Error("Lazy route did not load");
      