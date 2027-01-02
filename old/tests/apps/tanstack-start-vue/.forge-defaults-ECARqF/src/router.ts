import {
  Body,
  createRootRoute,
  createRoute,
  createRouter,
  HeadContent,
  Outlet,
  Scripts,
} from "@tanstack/vue-router";
import { defineComponent, h, onMounted, ref } from "vue";

const rootRoute = createRootRoute({
  component: () =>
    h("html", { lang: "en" }, [
      h("head", [h(HeadContent)]),
      h(Body, null, { default: () => [h(Outlet), h(Scripts)] }),
    ]),
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: defineComponent({
    setup() {
      const count = ref(0);
      const hydrated = ref(false);
      onMounted(() => {
        hydrated.value = true;
      });
      return () =>
        h("main", [
          h("h1", "Vue Start production SSR"),
          h(
            "button",
            {
              id: "counter",
              "data-hydrated": String(hydrated.value),
              onClick: () => count.value++,
            },
            `Count: ${count.value}`,
          ),
        ]);
    },
  }),
});

export function getRouter() {
  return createRouter({ routeTree: rootRoute.addChildren([indexRoute]) });
}
