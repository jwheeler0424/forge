import {
  normalizeClass,
  toDisplayString,
  ref,
  defineComponent,
  onMounted,
  resolveComponent,
  openBlock,
  createElementBlock,
  createVNode
} from "./client-9ns2sfgq.js";

// examples/tanstack-start-vue/.forge-sfc-ueiaiK/src/blocks/CounterLabel.vue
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

// examples/tanstack-start-vue/.forge-sfc-ueiaiK/src/routes/index.component.vue
var __forge_sfc__2 = defineComponent({
  components: { CounterLabel: CounterLabel_default },
  setup() {
    const count = ref(2);
    const hydrated = ref(false);
    onMounted(() => {
      hydrated.value = true;
    });
    return { count, hydrated };
  }
});
var _hoisted_1 = ["data-hydrated"];
function render2(_ctx, _cache, $props, $setup, $data, $options) {
  const _component_CounterLabel = resolveComponent("CounterLabel");
  return openBlock(), createElementBlock("button", {
    id: "sfc-counter",
    class: normalizeClass([_ctx.$style.counter, _ctx.named.marker]),
    "data-hydrated": _ctx.hydrated,
    onClick: _cache[0] || (_cache[0] = ($event) => _ctx.count++)
  }, [
    createVNode(_component_CounterLabel, { count: _ctx.count }, null, 8, ["count"])
  ], 10, _hoisted_1);
}
__forge_sfc__2.render = render2;
__forge_sfc__2.__scopeId = "data-v-c297ae509214962d";
__forge_sfc__2.__cssModules = Object.assign(Object.create(null), JSON.parse('{"$style":{"counter":"_counter_19t9i_1"},"named":{"marker":"_marker_11j2s_1"}}'));
var index_component_default = __forge_sfc__2;
export {
  index_component_default as default,
  render2 as render
};
