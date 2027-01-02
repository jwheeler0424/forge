
      import { createRootRoute, createRouter } from "@tanstack/vue-router";
      import Page from "./Page.vue";
      export function getRouter() { return createRouter({ routeTree: createRootRoute({ component: Page }) }); }
    