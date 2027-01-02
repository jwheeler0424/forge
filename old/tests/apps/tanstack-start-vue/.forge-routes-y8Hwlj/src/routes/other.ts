
      import { createFileRoute } from "@tanstack/vue-router";
      import { h } from "vue";
      export const Route = createFileRoute("/other")({ component: () => h("h1", "Other Vue route") });
    