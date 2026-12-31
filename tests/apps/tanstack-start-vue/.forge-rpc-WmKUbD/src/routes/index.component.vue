
      <script setup lang="ts">
      import { onMounted, ref } from "vue";
      import { action } from "../actions";
      import { Route } from "./index";
      const data = Route.useLoaderData();
      const value = ref(data.value);
      const ready = ref(false);
      onMounted(() => { ready.value = true; });
      async function call() { value.value = await action({ data: " chrome " }); }
      </script>
      <template><button id="rpc" :data-ready="ready" @click="call">Call</button><output>{{ value }}</output></template>
    