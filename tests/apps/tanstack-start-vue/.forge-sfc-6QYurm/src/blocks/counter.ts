
      import { defineComponent, onMounted, ref } from "vue";
      import CounterLabel from "./CounterLabel.vue";
      export default defineComponent({
        components: { CounterLabel },
        setup() {
          const count = ref<number>(2);
          const hydrated = ref(false);
          onMounted(() => { hydrated.value = true; });
          return { count, hydrated };
        },
      });
    