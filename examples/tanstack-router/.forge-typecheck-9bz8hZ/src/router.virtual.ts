
      import { createFileRoute, createMemoryHistory, createRouter } from "@tanstack/react-router";
      import { forgeRoutes, routeTree } from "virtual:tanstack-route-tree";
      const { createElement } = await import(Bun.resolveSync("react", import.meta.dir));
      const { renderToStaticMarkup } = await import(Bun.resolveSync("react-dom/server", import.meta.dir));
      const history = createMemoryHistory({ initialEntries: ["/posts/first"] });
      const router = createRouter({ routeTree, history });
      declare module "@tanstack/react-router" {
        interface Register { router: typeof router }
      }
      const location = router.buildLocation({ to: "/posts/$postId", params: { postId: "first" } });
      if (location.pathname !== "/posts/first") throw new Error(location.pathname);
      if (forgeRoutes.length !== 4) throw new Error("Unexpected route IDs: " + forgeRoutes);
      if (Reflect.get(globalThis, "splitLoaderLoaded")) throw new Error("Loader imported eagerly");
      const pieces = [["_layout.posts.$postId","/_layout/posts/$postId","component"],["_layout/posts/$postId","/_layout/posts/$postId","errorComponent"],["_layout.posts.$postId","/_layout/posts/$postId","pendingComponent"],["_layout.posts.$postId","/_layout/posts/$postId","notFoundComponent"],["__root","__root__","notFoundComponent"]] as const;
      for (const [, id, piece] of pieces) {
        if (Reflect.get(globalThis, id + ":" + piece)) throw new Error(piece + " imported eagerly");
      }
      await router.load();
      const match = router.state.matches.find((match) => match.routeId === "/_layout/posts/$postId");
      if (match?.loaderData !== "FIRST") throw new Error("Unexpected loader data: " + match?.loaderData);
      for (const [, id, piece] of pieces) {
        const component = Reflect.get(router.routesById[id].options, piece);
        const marker = id + ":" + piece;
        if (typeof component?.preload !== "function") throw new Error("Missing lazy option: " + marker);
        await component.preload();
        if (renderToStaticMarkup(createElement(component)) !== marker) {
          throw new Error("Unexpected rendered companion: " + marker);
        }
      }
    