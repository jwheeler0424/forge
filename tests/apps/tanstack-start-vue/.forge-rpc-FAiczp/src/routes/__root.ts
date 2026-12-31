
      import { Body, createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/vue-router";
      import { h } from "vue";
      export const Route = createRootRoute({ component: () => h("html", [
        h("head", [h(HeadContent)]), h(Body, null, { default: () => [h(Outlet), h(Scripts)] })
      ]) });
    