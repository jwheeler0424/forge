import {
  toDisplayString,
  ref,
  defineComponent,
  onMounted,
  Fragment,
  openBlock,
  createElementBlock,
  createBaseVNode,
  caller,
  Route
} from "./client-a7mn1sz5.js";

// examples/tanstack-start-vue/.forge-rpc-X2OaPw/src/routes/index.component.vue
var __forge_sfc__ = defineComponent({
  __name: "index.component",
  setup(__props, { expose: __expose }) {
    __expose();
    const data = Route.useLoaderData();
    const value = ref(data.value);
    const ready = ref(false);
    onMounted(() => {
      ready.value = true;
    });
    async function call() {
      value.value = await caller({ data: " chrome " });
    }
    const __returned__ = { data, value, ready, call };
    Object.defineProperty(__returned__, "__isScriptSetup", { enumerable: false, value: true });
    return __returned__;
  }
});
var _hoisted_1 = ["data-ready"];
function render(_ctx, _cache, $props, $setup, $data, $options) {
  return openBlock(), createElementBlock(Fragment, null, [
    createBaseVNode("button", {
      id: "rpc",
      "data-ready": $setup.ready,
      onClick: $setup.call
    }, "Call", 8, _hoisted_1),
    createBaseVNode("output", null, toDisplayString($setup.value), 1)
  ], 64);
}
__forge_sfc__.render = render;
var index_component_default = __forge_sfc__;
export {
  index_component_default as default,
  render
};
