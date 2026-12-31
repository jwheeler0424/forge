import { defineComponent, ref } from "vue";
import Label from "./Label.vue";
import { initial } from "./initial";
export default defineComponent({ components: { Label }, setup: () => ({ count: ref<number>(initial) }) });