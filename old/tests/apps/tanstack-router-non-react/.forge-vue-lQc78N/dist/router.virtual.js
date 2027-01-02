import {
  markRaw,
  ref,
  shallowRef,
  provide,
  inject,
  watch,
  defineComponent,
  onMounted,
  onErrorCaptured,
  Fragment,
  createVNode,
  computed,
  h,
  useRouter,
  isServer,
  isNotFound,
  rootRouteId,
  createMemoryHistory,
  RouterCore,
  lazyFn,
  routeIdContext,
  provideLinkLocation,
  useSelector,
  createRootRoute,
  createFileRoute
} from "./chunk-0h3j4th6.js";
var __chunkGraphs;
var __chunkSeen;
var __chunkNonce;
var __preload = (id, seenOnly) => {
  for (var [base, graph, ids] of __chunkGraphs || [])
    for (var stack = [id], g = globalThis, d = g.document, head, j, node, k, link;j = stack.pop(); )
      if (!__chunkSeen[j] && (node = graph[j])) {
        __chunkSeen[j] = 1;
        for (k = 1;k < node.length; k++)
          stack.push(ids[node[k]]);
        if (!seenOnly && j !== id && (head = d && d.head)) {
          if (__chunkNonce === undefined)
            __chunkNonce = (k = d.querySelector("meta[property=csp-nonce]")) && (k.nonce || k.getAttribute("nonce")) || "";
          link = d.createElement("link");
          link.rel = "modulepreload";
          link.crossOrigin = "";
          if (__chunkNonce)
            link.nonce = __chunkNonce;
          link.href = new g.URL(node[0], base);
          head.appendChild(link);
        }
      }
};
var __chunks = (base, ids, nodes, entry) => {
  for (var graph = {}, i = 0;i < ids.length; i++)
    graph[ids[i]] = nodes[i];
  (__chunkGraphs ||= []).push([base, graph, ids]);
  __chunkSeen ||= {};
  __preload(ids[entry], 1);
};
__chunks(import.meta.url,["cssrp3kb","vqywx0me","a6mxe8k0","kzbtx9r3","0h3j4th6"],[["./router.virtual.js",4],["./chunk-vqywx0me.js",4],["./chunk-a6mxe8k0.js"],["./chunk-kzbtx9r3.js"],["./chunk-0h3j4th6.js"]],0);

// examples/tanstack-router-non-react/node_modules/@tanstack/store/dist/alien.js
// @__NO_SIDE_EFFECTS__
function createReactiveSystem({ update, notify, unwatched }) {
  return {
    link,
    unlink,
    propagate,
    checkDirty,
    shallowPropagate
  };
  function link(dep, sub, version) {
    const prevDep = sub.depsTail;
    if (prevDep !== undefined && prevDep.dep === dep)
      return;
    const nextDep = prevDep !== undefined ? prevDep.nextDep : sub.deps;
    if (nextDep !== undefined && nextDep.dep === dep) {
      nextDep.version = version;
      sub.depsTail = nextDep;
      return;
    }
    const prevSub = dep.subsTail;
    if (prevSub !== undefined && prevSub.version === version && prevSub.sub === sub)
      return;
    const newLink = sub.depsTail = dep.subsTail = {
      version,
      dep,
      sub,
      prevDep,
      nextDep,
      prevSub,
      nextSub: undefined
    };
    if (nextDep !== undefined)
      nextDep.prevDep = newLink;
    if (prevDep !== undefined)
      prevDep.nextDep = newLink;
    else
      sub.deps = newLink;
    if (prevSub !== undefined)
      prevSub.nextSub = newLink;
    else
      dep.subs = newLink;
  }
  function unlink(link, sub = link.sub) {
    const dep = link.dep;
    const prevDep = link.prevDep;
    const nextDep = link.nextDep;
    const nextSub = link.nextSub;
    const prevSub = link.prevSub;
    if (nextDep !== undefined)
      nextDep.prevDep = prevDep;
    else
      sub.depsTail = prevDep;
    if (prevDep !== undefined)
      prevDep.nextDep = nextDep;
    else
      sub.deps = nextDep;
    if (nextSub !== undefined)
      nextSub.prevSub = prevSub;
    else
      dep.subsTail = prevSub;
    if (prevSub !== undefined)
      prevSub.nextSub = nextSub;
    else if ((dep.subs = nextSub) === undefined)
      unwatched(dep);
    return nextDep;
  }
  function propagate(link) {
    let next = link.nextSub;
    let stack;
    top:
      do {
        const sub = link.sub;
        let flags = sub.flags;
        if (!(flags & 60))
          sub.flags = flags | 32;
        else if (!(flags & (4 | 8)))
          flags = 0;
        else if (!(flags & 4))
          sub.flags = flags & ~8 | 32;
        else if (!(flags & (16 | 32)) && isValidLink(link, sub)) {
          sub.flags = flags | (8 | 32);
          flags &= 1;
        } else
          flags = 0;
        if (flags & 2)
          notify(sub);
        if (flags & 1) {
          const subSubs = sub.subs;
          if (subSubs !== undefined) {
            const nextSub = (link = subSubs).nextSub;
            if (nextSub !== undefined) {
              stack = {
                value: next,
                prev: stack
              };
              next = nextSub;
            }
            continue;
          }
        }
        if ((link = next) !== undefined) {
          next = link.nextSub;
          continue;
        }
        while (stack !== undefined) {
          link = stack.value;
          stack = stack.prev;
          if (link !== undefined) {
            next = link.nextSub;
            continue top;
          }
        }
        break;
      } while (true);
  }
  function checkDirty(link, sub) {
    let stack;
    let checkDepth = 0;
    let dirty = false;
    top:
      do {
        const dep = link.dep;
        const flags = dep.flags;
        if (sub.flags & 16)
          dirty = true;
        else if ((flags & (1 | 16)) === (1 | 16)) {
          if (update(dep)) {
            const subs = dep.subs;
            if (subs.nextSub !== undefined)
              shallowPropagate(subs);
            dirty = true;
          }
        } else if ((flags & (1 | 32)) === (1 | 32)) {
          if (link.nextSub !== undefined || link.prevSub !== undefined)
            stack = {
              value: link,
              prev: stack
            };
          link = dep.deps;
          sub = dep;
          ++checkDepth;
          continue;
        }
        if (!dirty) {
          const nextDep = link.nextDep;
          if (nextDep !== undefined) {
            link = nextDep;
            continue;
          }
        }
        while (checkDepth--) {
          const firstSub = sub.subs;
          const hasMultipleSubs = firstSub.nextSub !== undefined;
          if (hasMultipleSubs) {
            link = stack.value;
            stack = stack.prev;
          } else
            link = firstSub;
          if (dirty) {
            if (update(sub)) {
              if (hasMultipleSubs)
                shallowPropagate(firstSub);
              sub = link.sub;
              continue;
            }
            dirty = false;
          } else
            sub.flags &= ~32;
          sub = link.sub;
          const nextDep = link.nextDep;
          if (nextDep !== undefined) {
            link = nextDep;
            continue top;
          }
        }
        return dirty;
      } while (true);
  }
  function shallowPropagate(link) {
    do {
      const sub = link.sub;
      const flags = sub.flags;
      if ((flags & (32 | 16)) === 32) {
        sub.flags = flags | 16;
        if ((flags & (2 | 4)) === 2)
          notify(sub);
      }
    } while ((link = link.nextSub) !== undefined);
  }
  function isValidLink(checkLink, sub) {
    let link = sub.depsTail;
    while (link !== undefined) {
      if (link === checkLink)
        return true;
      link = link.prevDep;
    }
    return false;
  }
}

// examples/tanstack-router-non-react/node_modules/@tanstack/store/dist/atom.js
function toObserver(nextHandler, errorHandler, completionHandler) {
  const isObserver = typeof nextHandler === "object";
  const self = isObserver ? nextHandler : undefined;
  return {
    next: (isObserver ? nextHandler.next : nextHandler)?.bind(self),
    error: (isObserver ? nextHandler.error : errorHandler)?.bind(self),
    complete: (isObserver ? nextHandler.complete : completionHandler)?.bind(self)
  };
}
var queuedEffects = [];
var cycle = 0;
var { link, unlink, propagate, checkDirty, shallowPropagate } = /* @__PURE__ */ createReactiveSystem({
  update(atom) {
    return atom._update();
  },
  notify(effect) {
    queuedEffects[queuedEffectsLength++] = effect;
    effect.flags &= ~2;
  },
  unwatched(atom) {
    if (atom.depsTail !== undefined) {
      atom.depsTail = undefined;
      atom.flags = 1 | 16;
      purgeDeps(atom);
    }
  }
});
var notifyIndex = 0;
var queuedEffectsLength = 0;
var activeSub;
var batchDepth = 0;
function batch(fn) {
  try {
    ++batchDepth;
    fn();
  } finally {
    if (!--batchDepth)
      flush();
  }
}
function purgeDeps(sub) {
  const depsTail = sub.depsTail;
  let dep = depsTail !== undefined ? depsTail.nextDep : sub.deps;
  while (dep !== undefined)
    dep = unlink(dep, sub);
}
function flush() {
  if (batchDepth > 0)
    return;
  while (notifyIndex < queuedEffectsLength) {
    const effect = queuedEffects[notifyIndex];
    queuedEffects[notifyIndex++] = undefined;
    effect.notify();
  }
  notifyIndex = 0;
  queuedEffectsLength = 0;
}
function createAtom(valueOrFn, options) {
  const isComputed = typeof valueOrFn === "function";
  const getter = valueOrFn;
  const atom = {
    _snapshot: isComputed ? undefined : valueOrFn,
    subs: undefined,
    subsTail: undefined,
    deps: undefined,
    depsTail: undefined,
    flags: isComputed ? 0 : 1,
    get() {
      if (activeSub !== undefined)
        link(atom, activeSub, cycle);
      return atom._snapshot;
    },
    subscribe(observerOrFn) {
      const obs = toObserver(observerOrFn);
      const observed = { current: false };
      const e = effect(() => {
        atom.get();
        if (!observed.current)
          observed.current = true;
        else {
          activeSub = undefined;
          obs.next?.(atom._snapshot);
        }
      });
      return { unsubscribe: () => {
        e.stop();
      } };
    },
    _update(getValue) {
      const prevSub = activeSub;
      const compare = options?.compare ?? Object.is;
      if (isComputed) {
        activeSub = atom;
        ++cycle;
        atom.depsTail = undefined;
      } else if (getValue === undefined)
        return false;
      if (isComputed)
        atom.flags = 1 | 4;
      try {
        const oldValue = atom._snapshot;
        const newValue = typeof getValue === "function" ? getValue(oldValue) : getValue === undefined && isComputed ? getter(oldValue) : getValue;
        if (oldValue === undefined || !compare(oldValue, newValue)) {
          atom._snapshot = newValue;
          return true;
        }
        return false;
      } finally {
        activeSub = prevSub;
        if (isComputed)
          atom.flags &= ~4;
        purgeDeps(atom);
      }
    }
  };
  if (isComputed) {
    atom.flags = 1 | 16;
    atom.get = function() {
      const flags = atom.flags;
      if (flags & 16 || flags & 32 && checkDirty(atom.deps, atom)) {
        if (atom._update()) {
          const subs = atom.subs;
          if (subs !== undefined)
            shallowPropagate(subs);
        }
      } else if (flags & 32)
        atom.flags = flags & ~32;
      if (activeSub !== undefined)
        link(atom, activeSub, cycle);
      return atom._snapshot;
    };
  } else
    atom.set = function(valueOrFn) {
      if (atom._update(valueOrFn)) {
        const subs = atom.subs;
        if (subs !== undefined) {
          propagate(subs);
          shallowPropagate(subs);
          flush();
        }
      }
    };
  return atom;
}
function effect(fn) {
  const run = () => {
    const prevSub = activeSub;
    activeSub = effectObj;
    ++cycle;
    effectObj.depsTail = undefined;
    effectObj.flags = 2 | 4;
    try {
      return fn();
    } finally {
      activeSub = prevSub;
      effectObj.flags &= ~4;
      purgeDeps(effectObj);
    }
  };
  const effectObj = {
    deps: undefined,
    depsTail: undefined,
    subs: undefined,
    subsTail: undefined,
    flags: 2 | 4,
    notify() {
      const flags = this.flags;
      if (flags & 16 || flags & 32 && checkDirty(this.deps, this))
        run();
      else
        this.flags = 2;
    },
    stop() {
      this.flags = 0;
      this.depsTail = undefined;
      purgeDeps(this);
    }
  };
  run();
  return effectObj;
}

// examples/tanstack-router-non-react/node_modules/@tanstack/vue-router/dist/esm/CatchBoundary.js
var VueErrorBoundary = defineComponent({
  name: "VueErrorBoundary",
  props: {
    onError: Function,
    resetKey: [
      String,
      Number,
      Object
    ],
    children: null,
    errorComponent: null
  },
  setup(props) {
    const error = shallowRef(0);
    const reset = () => {
      error.value = 0;
    };
    watch(() => props.resetKey, () => {
      if (error.value)
        reset();
    });
    onErrorCaptured((err) => {
      if (err instanceof Promise || err && typeof err.then === "function")
        return false;
      error.value = [err];
      if (props.onError)
        props.onError(err);
      return false;
    });
    return () => {
      if (!error.value)
        return props.children;
      const errorComponent = props.errorComponent ?? ErrorComponent;
      const errorProps = {
        error: error.value[0],
        reset
      };
      return h(errorComponent, errorProps);
    };
  }
});
function CatchBoundary(props) {
  return h(VueErrorBoundary, {
    resetKey: props.getResetKey(),
    onError: props.onCatch,
    children: props.children,
    errorComponent: props.errorComponent
  });
}
CatchBoundary.inheritAttrs = false;
CatchBoundary.props = [
  "getResetKey",
  "children",
  "errorComponent",
  "onCatch"
];
var ErrorComponent = defineComponent({
  name: "ErrorComponent",
  props: {
    error: null,
    reset: Function
  },
  setup(props) {
    const show = ref(false);
    const toggleShow = () => {
      show.value = !show.value;
    };
    return () => h("div", { style: {
      padding: ".5rem",
      maxWidth: "100%"
    } }, [
      h("div", { style: {
        display: "flex",
        alignItems: "center",
        gap: ".5rem"
      } }, [h("strong", { style: { fontSize: "1rem" } }, "Something went wrong!"), h("button", {
        style: {
          appearance: "none",
          fontSize: ".6em",
          border: "1px solid currentColor",
          padding: ".1rem .2rem",
          fontWeight: "bold",
          borderRadius: ".25rem"
        },
        onClick: toggleShow
      }, show.value ? "Hide Error" : "Show Error")]),
      h("div", { style: { height: ".25rem" } }),
      show.value ? h("div", {}, [h("pre", { style: {
        fontSize: ".7em",
        border: "1px solid red",
        borderRadius: ".25rem",
        padding: ".3rem",
        color: "red",
        overflow: "auto"
      } }, [props.error?.message ? h("code", {}, props.error.message) : null])]) : null
    ]);
  }
});

// examples/tanstack-router-non-react/node_modules/@tanstack/vue-router/dist/esm/ClientOnly.js
var ClientOnly = defineComponent({
  name: "ClientOnly",
  props: { fallback: {
    type: Object,
    default: null
  } },
  setup(props, { slots }) {
    const hydrated = useHydrated();
    return () => {
      if (hydrated.value)
        return slots.default?.();
      return props.fallback ?? null;
    };
  }
});
function useHydrated() {
  const hydrated = ref(false);
  onMounted(() => {
    hydrated.value = true;
  });
  return hydrated;
}

// examples/tanstack-router-non-react/node_modules/@tanstack/vue-router/dist/esm/not-found.js
var CatchNotFound = defineComponent({
  name: "CatchNotFound",
  inheritAttrs: false,
  props: {
    fallback: Function,
    onCatch: Function,
    children: {
      type: Object,
      required: true
    }
  },
  setup(props) {
    const router = useRouter();
    const pathname = useSelector(router.stores.location, (location) => location.pathname);
    const status = useSelector(router.stores.status);
    const errorComponentFn = (componentProps) => {
      const error = componentProps.error;
      if (isNotFound(error)) {
        if (props.fallback)
          return props.fallback(error);
        return h("p", null, "Not Found");
      } else
        throw error;
    };
    return () => h(CatchBoundary, {
      getResetKey: () => `not-found-${pathname.value}-${status.value}`,
      onCatch: (error) => {
        if (isNotFound(error)) {
          if (props.onCatch)
            props.onCatch(error);
        } else
          throw error;
      },
      errorComponent: errorComponentFn,
      children: props.children
    });
  }
});
var DefaultGlobalNotFound = defineComponent({
  name: "DefaultGlobalNotFound",
  setup() {
    return () => h("p", null, "Not Found");
  }
});

// examples/tanstack-router-non-react/node_modules/@tanstack/vue-router/dist/esm/renderRouteNotFound.js
function renderRouteNotFound(router, route, data) {
  if (!route.options.notFoundComponent) {
    if (router.options.defaultNotFoundComponent)
      return h(router.options.defaultNotFoundComponent, data);
    if (false) {}
    return h(DefaultGlobalNotFound);
  }
  return h(route.options.notFoundComponent, data);
}

// examples/tanstack-router-non-react/node_modules/@tanstack/vue-router/dist/esm/ScriptOnce.js
var ScriptOnce = defineComponent({
  name: "ScriptOnce",
  props: { children: {
    type: String,
    required: true
  } },
  setup(props) {
    const router = useRouter();
    if (isServer ?? router.isServer)
      return () => createVNode("script", {
        "nonce": router.options.ssr?.nonce,
        "innerHTML": props.children + ";document.currentScript.remove()"
      }, null);
    const mounted = ref(false);
    onMounted(() => {
      mounted.value = true;
    });
    return () => {
      if (mounted.value)
        return null;
      return createVNode("script", {
        "nonce": router.options.ssr?.nonce,
        "data-allow-mismatch": true,
        "innerHTML": ""
      }, null);
    };
  }
});

// examples/tanstack-router-non-react/node_modules/@tanstack/router-core/dist/esm/scroll-restoration-script/client.js
function getScrollRestorationScriptForRouter(_router) {
  return null;
}

// examples/tanstack-router-non-react/node_modules/@tanstack/vue-router/dist/esm/scroll-restoration.js
var ScrollRestoration = defineComponent({
  name: "ScrollRestoration",
  setup() {
    const router = useRouter();
    return () => {
      const script = getScrollRestorationScriptForRouter(router);
      if (script)
        return createVNode(ScriptOnce, { "children": script }, null);
      return null;
    };
  }
});

// examples/tanstack-router-non-react/node_modules/@tanstack/vue-router/dist/esm/Match.js
var Match = defineComponent({
  name: "Match",
  props: { routeId: {
    type: String,
    required: true
  } },
  setup(props) {
    const router = useRouter();
    const routeId = props.routeId;
    const activeMatch = useSelector(router.stores.getMatchStore(routeId), (value) => value, { compare: Object.is });
    provide(routeIdContext, routeId);
    if (!(isServer ?? router.isServer))
      provideLinkLocation(router, routeId);
    return () => {
      const match = activeMatch.value;
      const route = match ? router.routesById[routeId] : undefined;
      const PendingComponent = route?.options.pendingComponent ?? router.options.defaultPendingComponent;
      const pendingElement = PendingComponent ? h(PendingComponent) : undefined;
      const routeErrorComponent = route?.options.errorComponent ?? router.options.defaultErrorComponent;
      const routeOnCatch = route?.options.onCatch ?? router.options.defaultOnCatch;
      const routeNotFoundComponent = route?.isRoot ? route.options.notFoundComponent ?? router.options.notFoundRoute?.options.component : route?.options.notFoundComponent;
      const ShellComponent = route?.isRoot ? route.options.shellComponent : undefined;
      const resolvedNoSsr = match?.ssr === false || match?.ssr === "data-only";
      const renderMatchContent = () => {
        const matchInner = h(MatchInner);
        let content = resolvedNoSsr ? h(ClientOnly, { fallback: pendingElement }, { default: () => matchInner }) : matchInner;
        if (routeNotFoundComponent)
          content = h(CatchNotFound, {
            fallback: (error) => {
              error.routeId ??= routeId;
              if (error.routeId !== routeId)
                throw error;
              return h(routeNotFoundComponent, error);
            },
            children: content
          });
        if (routeErrorComponent)
          content = CatchBoundary({
            getResetKey: () => activeMatch.value,
            errorComponent: routeErrorComponent,
            onCatch: (error) => {
              if (isNotFound(error)) {
                error.routeId ??= routeId;
                throw error;
              }
              if (false)
                ;
              routeOnCatch?.(error);
            },
            children: content
          });
        if (route?.parentRoute?.id !== rootRouteId)
          return content;
        return h(Fragment, null, [content, (isServer ?? router.isServer) && router.options.scrollRestoration ? h(ScrollRestoration) : null]);
      };
      if (!ShellComponent)
        return renderMatchContent();
      return h(ShellComponent, null, { default: () => renderMatchContent() });
    };
  }
});
var MatchInner = defineComponent({
  name: "MatchInner",
  setup() {
    const router = useRouter();
    const routeId = inject(routeIdContext);
    const activeMatch = useSelector(router.stores.getMatchStore(routeId));
    const combinedState = computed(() => {
      const match = activeMatch.value;
      if (!match)
        return null;
      const matchRouteId = match.routeId;
      const remountFn = router.routesById[matchRouteId].options.remountDeps ?? router.options.defaultRemountDeps;
      return [match, remountFn ? JSON.stringify(remountFn({
        routeId: matchRouteId,
        loaderDeps: match.loaderDeps,
        params: match._strictParams,
        search: match._strictSearch
      })) : undefined];
    });
    return () => {
      const state = combinedState.value;
      if (!state)
        return null;
      const [match, remountKey] = state;
      const route = router.routesById[match.routeId];
      if (match.status === "notFound")
        return renderRouteNotFound(router, route, match.error);
      if (match.status === "error") {
        const RouteErrorComponent = route.options.errorComponent ?? router.options.defaultErrorComponent;
        if (RouteErrorComponent) {
          const errorProps = {
            error: match.error,
            reset: () => {
              router.invalidate();
            },
            info: { componentStack: "" }
          };
          return h(RouteErrorComponent, errorProps);
        }
        throw match.error;
      }
      if (match.status === "pending") {
        const PendingComponent = route.options.pendingComponent ?? router.options.defaultPendingComponent;
        if (PendingComponent)
          return h(PendingComponent);
        return null;
      }
      const Comp = route.options.component ?? router.options.defaultComponent;
      if (Comp)
        return h(Comp, remountKey !== undefined ? { key: remountKey } : undefined);
      return h(Outlet, remountKey !== undefined ? { key: remountKey } : undefined);
    };
  }
});
var Outlet = defineComponent({
  name: "Outlet",
  setup() {
    if (false) {}
    const router = useRouter();
    const parentRouteId = inject(routeIdContext);
    const parentMatch = useSelector(router.stores.getMatchStore(parentRouteId));
    const route = router.routesById[parentRouteId];
    const childRouteId = useSelector(router.stores.matches, (matches) => {
      return matches[matches.findIndex((match) => match.routeId === parentRouteId) + 1]?.routeId;
    });
    return () => {
      if (parentMatch.value?._notFound)
        return renderRouteNotFound(router, route, parentMatch.value.error);
      const child = childRouteId.value;
      if (!child)
        return null;
      return h(Match, {
        routeId: child,
        key: child
      });
    };
  }
});

// examples/tanstack-router-non-react/node_modules/@tanstack/vue-router/dist/esm/lazyRouteComponent.js
function isModuleNotFoundError(error) {
  if (typeof error?.message !== "string")
    return false;
  return error.message.startsWith("Failed to fetch dynamically imported module") || error.message.startsWith("error loading dynamically imported module") || error.message.startsWith("Importing a module script failed");
}
function lazyRouteComponent(importer, exportName, ssr) {
  let loadPromise;
  let comp = null;
  let error = null;
  let attemptedReload = false;
  const load = () => {
    if (typeof document === "undefined" && ssr?.() === false) {
      comp = () => null;
      return Promise.resolve(comp);
    }
    if (!loadPromise) {
      error = undefined;
      loadPromise = importer().then((res) => {
        if (typeof document !== "undefined") {
          loadPromise = undefined;
          lazyComp.preload = undefined;
        }
        comp = res[exportName ?? "default"];
        return comp;
      }).catch((err) => {
        error = err;
        loadPromise = undefined;
        if (isModuleNotFoundError(error))
          return null;
        throw err;
      });
    }
    return loadPromise;
  };
  const lazyComp = defineComponent({
    name: "LazyRouteComponent",
    setup(props) {
      const component = shallowRef(comp ? markRaw(comp) : comp);
      const errorState = ref(error);
      const loading = ref(!component.value && !errorState.value);
      onMounted(() => {
        if (!component.value && !errorState.value) {
          loading.value = true;
          load().then((result) => {
            component.value = result ? markRaw(result) : result;
            loading.value = false;
          }).catch((err) => {
            errorState.value = err;
            loading.value = false;
          });
        }
      });
      if (errorState.value && isModuleNotFoundError(errorState.value) && !attemptedReload) {
        if (typeof window !== "undefined" && typeof sessionStorage !== "undefined") {
          const storageKey = `tanstack_router_reload:${errorState.value.message}`;
          if (!sessionStorage.getItem(storageKey)) {
            sessionStorage.setItem(storageKey, "1");
            attemptedReload = true;
            window.location.reload();
            return () => null;
          }
        }
      }
      if (errorState.value && !isModuleNotFoundError(errorState.value))
        throw errorState.value;
      return () => {
        if (loading.value || !component.value)
          return h("div", null);
        if (ssr?.() === false)
          return h(ClientOnly, { fallback: h(Outlet) }, { default: () => h(component.value, props) });
        return h(component.value, props);
      };
    }
  });
  lazyComp.preload = load;
  return lazyComp;
}

// examples/tanstack-router-non-react/node_modules/@tanstack/vue-router/dist/esm/routerStores.js
var getStoreFactory = (_opts) => {
  return {
    createMutableStore: createAtom,
    createReadonlyStore: createAtom,
    batch
  };
};

// examples/tanstack-router-non-react/node_modules/@tanstack/vue-router/dist/esm/router.js
var createRouter = (options) => {
  return new Router(options);
};
var Router = class extends RouterCore {
  constructor(options) {
    super(options, getStoreFactory);
  }
};

// examples/tanstack-router-non-react/.forge-vue-lQc78N/src/routes/__root.ts
var Route = createRootRoute();

// examples/tanstack-router-non-react/.forge-vue-lQc78N/src/routes/posts.$postId.index.ts
var Route2 = createFileRoute("/posts/$postId/")({});

// examples/tanstack-router-non-react/.forge-vue-lQc78N/src/routes/posts.$postId._layout.ts
var Route3 = createFileRoute("/posts/$postId/_layout")({});

// examples/tanstack-router-non-react/.forge-vue-lQc78N/src/routes/posts.$postId._layout.extra.ts
var Route4 = createFileRoute("/posts/$postId/_layout/extra")({});

// examples/tanstack-router-non-react/.forge-vue-lQc78N/src/routes/posts.$postId.details.ts
var Route5 = createFileRoute("/posts/$postId/details")({});

/* forge-virtual: virtual:tanstack-route-tree:C%3A%5CUsers%5CJonathan%5CProjects%5Cforge%5Cexamples%5Ctanstack-router-non-react%5C.forge-vue-lQc78N */
var route0 = createFileRoute("/lazy")({});
route0.update({ id: "/lazy", path: "/lazy", getParentRoute: () => Route });
route0.lazy(() => (__preload("vqywx0me"), import("./chunk-vqywx0me.js")).then((module) => module.Route));
var route1 = createFileRoute("/posts/$postId")({});
route1.update({ id: "/posts/$postId", path: "/posts/$postId", getParentRoute: () => Route, loader: lazyFn(() => (__preload("a6mxe8k0"), import("./chunk-a6mxe8k0.js")), "loader") });
route1.update({ component: lazyRouteComponent(() => (__preload("kzbtx9r3"), import("./chunk-kzbtx9r3.js")), "component") });
Route2.update({ id: "/", path: "/", getParentRoute: () => route1 });
Route3.update({ id: "/_layout", getParentRoute: () => route1 });
Route4.update({ id: "/extra", path: "/extra", getParentRoute: () => Route3 });
Route5.update({ id: "/details", path: "/details", getParentRoute: () => route1 });
Route3._addFileChildren({ route4: Route4 });
route1._addFileChildren({ route2: Route2, route3: Route3, route5: Route5 });
var routeTree = Route._addFileChildren({ route0, route1 });
var forgeRoutes = ["/lazy", "/posts/$postId", "/posts/$postId/", "/posts/$postId/_layout", "/posts/$postId/_layout/extra", "/posts/$postId/details"];

// examples/tanstack-router-non-react/.forge-vue-lQc78N/src/router.virtual.ts
var router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ["/posts/one/details"] }) });
var location = router.buildLocation({ to: "/posts/$postId/details", params: { postId: "one" } });
if (location.pathname !== "/posts/one/details")
  throw new Error("Wrong built location");
if (!forgeRoutes.includes("/posts/$postId"))
  throw new Error("Missing synthetic route");
if (Reflect.get(globalThis, "componentLoaded") || Reflect.get(globalThis, "lazyLoaded"))
  throw new Error("Companion loaded eagerly");
var component = Reflect.get(Reflect.get(router.routesById, "/posts/$postId").options, "component");
var preload = Reflect.get(Object(component), "preload");
if (typeof preload !== "function")
  throw new Error("Missing component preload");
await preload();
if (!Reflect.get(globalThis, "componentLoaded"))
  throw new Error("Component did not load");
await router.load();
var parent = router.state.matches.find((match) => match.routeId === "/posts/$postId");
if (parent?.loaderData !== "ONE" || router.state.matches.at(-1)?.routeId !== "/posts/$postId/details")
  throw new Error("Nested route or loader failed");
var lazyRouter = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ["/lazy"] }) });
await lazyRouter.load();
if (!Reflect.get(globalThis, "lazyLoaded") || !Reflect.get(lazyRouter.routesById, "/lazy").options.component)
  throw new Error("Lazy route did not load");
