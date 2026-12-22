
      <script setup lang="ts">
      import { onMounted, ref } from "vue";
      import CounterLabel from "../CounterLabel.vue";
      const count = ref<number>(2);
      const hydrated = ref(false);
      onMounted(() => { hydrated.value = true; });
      </script>
      <template>
        <button id="sfc-counter" :data-hydrated="hydrated" @click="count++">
          <CounterLabel :count="count" />
        </button>
      </template>
      <style scoped>
      button { color: rgb(12, 34, 56); }
      </style>
    