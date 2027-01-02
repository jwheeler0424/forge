
        <script setup lang="ts">
        import { onMounted, ref } from "vue";
        import { first, second } from "../actions";
        import { environment } from "../environment";
        import { Route } from "./index";
        const data = Route.useLoaderData();
        const value = ref(data.value.join(":"));
        const branch = ref(typeof window === "undefined" ? environment() : document.querySelector("#rpc")?.getAttribute("data-branch"));
        const ready = ref(false);
        onMounted(() => { branch.value = environment(); ready.value = true; });
        async function call() { value.value = "called:" + (await first()) + ":" + (await second()); }
        </script>
        <template><button id="rpc" :data-ready="ready" :data-branch="branch" @click="call">Call</button><output>{{ value }}</output></template>
      