
      import { createSSRApp } from "vue";
      import { renderToString } from "vue/server-renderer";
      
      import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/vue-router";
      import { routeTree } from "./routeTree.gen";
      const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ["/"] }) });
      type RouteIds = keyof typeof router.routesById;
      const routeId: Extract<RouteIds, "/"> = "/";
      await router.load();
      if (router.state.matches.at(-1)?.routeId !== routeId) throw new Error("Missing route");
    
      console.log(await renderToString(createSSRApp(RouterProvider, { router })));
    