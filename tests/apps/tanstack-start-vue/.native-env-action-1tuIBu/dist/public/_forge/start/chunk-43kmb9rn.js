import {
  toDisplayString,
  ref,
  defineComponent,
  onMounted,
  Fragment,
  openBlock,
  createElementBlock,
  createBaseVNode,
  __forgeCaller0,
  __forgeCaller1,
  Route
} from "./client-376nsetk.js";

// examples/tanstack-start-vue/.native-env-action-1tuIBu/src/environment.ts
var environment = () => "browser-branch";

// examples/tanstack-start-vue/.native-env-action-1tuIBu/src/routes/index.component.vue
var __forge_sfc__ = defineComponent({
  __name: "index.component",
  setup(__props, { expose: __expose }) {
    __expose();
    const data = Route.useLoaderData();
    const value = ref(data.value.join(":"));
    const branch = ref(typeof window === "undefined" ? environment() : document.querySelector("#rpc")?.getAttribute("data-branch"));
    const ready = ref(false);
    onMounted(() => {
      branch.value = environment();
      ready.value = true;
    });
    async function call() {
      value.value = "called:" + await __forgeCaller0() + ":" + await __forgeCaller1();
    }
    const __returned__ = { data, value, branch, ready, call };
    Object.defineProperty(__returned__, "__isScriptSetup", { enumerable: false, value: true });
    return __returned__;
  }
});
var _hoisted_1 = ["data-ready", "data-branch"];
function render(_ctx, _cache, $props, $setup, $data, $options) {
  return openBlock(), createElementBlock(Fragment, null, [
    createBaseVNode("button", {
      id: "rpc",
      "data-ready": $setup.ready,
      "data-branch": $setup.branch,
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
