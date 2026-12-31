import {
  toDisplayString,
  ref,
  defineComponent,
  onMounted,
  openBlock,
  createElementBlock,
  createVNode
} from "./client-9matejnd.js";

// examples/tanstack-start-vue/.forge-sfc-8yCOIG/src/CounterLabel.vue
var __forge_sfc__ = defineComponent({
  __name: "CounterLabel",
  props: {
    count: { type: Number, required: true }
  },
  setup(__props, { expose: __expose }) {
    __expose();
    const __returned__ = {};
    Object.defineProperty(__returned__, "__isScriptSetup", { enumerable: false, value: true });
    return __returned__;
  }
});
function render(_ctx, _cache, $props, $setup, $data, $options) {
  return openBlock(), createElementBlock("span", null, "SFC count: " + toDisplayString($props.count), 1);
}
__forge_sfc__.render = render;
var CounterLabel_default = __forge_sfc__;

// examples/tanstack-start-vue/.forge-sfc-8yCOIG/src/routes/index.component.vue
var __forge_sfc__2 = defineComponent({
  __name: "index.component",
  setup(__props, { expose: __expose }) {
    __expose();
    const count = ref(2);
    const hydrated = ref(false);
    onMounted(() => {
      hydrated.value = true;
    });
    const __returned__ = { count, hydrated, CounterLabel: CounterLabel_default };
    Object.defineProperty(__returned__, "__isScriptSetup", { enumerable: false, value: true });
    return __returned__;
  }
});
var _hoisted_1 = ["data-hydrated"];
function render2(_ctx, _cache, $props, $setup, $data, $options) {
  return openBlock(), createElementBlock("button", {
    id: "sfc-counter",
    "data-hydrated": $setup.hydrated,
    onClick: _cache[0] || (_cache[0] = ($event) => $setup.count++)
  }, [
    createVNode($setup["CounterLabel"], { count: $setup.count }, null, 8, ["count"])
  ], 8, _hoisted_1);
}
__forge_sfc__2.render = render2;
__forge_sfc__2.__scopeId = "data-v-c297ae509214962d";
if (typeof document !== "undefined") {
  const style = document.createElement("style");
  style.setAttribute("data-v-c297ae509214962d", "");
  style.textContent = `
button[data-v-c297ae509214962d] { color: rgb(12, 34, 56);
}
      `;
  document.head.append(style);
}
var index_component_default = __forge_sfc__2;
export {
  index_component_default as default,
  render2 as render
};
