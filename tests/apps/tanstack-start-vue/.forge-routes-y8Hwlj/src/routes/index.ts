
      import { createFileRoute, Link } from "@tanstack/vue-router";
      import { defineComponent, h, ref } from "vue";
      const Page = defineComponent({ setup() {
        const count = ref(0);
        return () => h("main", [h("h1", "Vue file routes"),
          h("button", { id: "counter", onClick: () => count.value++ }, String(count.value)),
          h(Link, { id: "other", to: "/other" }, { default: () => "Other" })]);
      } });
      export const Route = createFileRoute("/")({ component: Page });
    