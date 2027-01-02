
      import { defineComponent, onMounted, ref } from "vue";
      import { createClientOnlyFn, createIsomorphicFn, createServerOnlyFn } from "@tanstack/vue-start";
      import CounterLabel from "./CounterLabel.vue";
      import { privateValue } from "./counter.server";
      const serverOnly = createServerOnlyFn(privateValue);
      const clientOnly = createClientOnlyFn(() => "client-only");
      const environment = createIsomorphicFn().server(() => "vue-ssr").client(() => "vue-chrome");
      function result(allowed: () => string, blocked: () => string) {
        try { blocked(); } catch { return environment() + ":" + allowed() + ":blocked"; }
        return "wrong target";
      }
      export default defineComponent({
        components: { CounterLabel },
        setup() {
          const count = ref<number>(2);
          const hydrated = ref(false);
          const target = ref(typeof window === "undefined" ? result(serverOnly, clientOnly) : "pending");
          onMounted(() => { hydrated.value = true; target.value = result(clientOnly, serverOnly); });
          return { count, hydrated, target };
        },
      });
    