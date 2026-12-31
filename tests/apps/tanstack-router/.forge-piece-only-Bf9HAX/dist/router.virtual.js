// @bun
import {
  __toESM,
  isServer,
  isModuleNotFoundError,
  createNonReactiveMutableStore,
  createNonReactiveReadonlyStore,
  createMemoryHistory,
  RouterCore,
  lazyFn,
  require_react,
  createRootRoute,
  createFileRoute
} from "./chunk-rhfkax24.js";

// examples/tanstack-router/node_modules/@tanstack/store/dist/alien.js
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

// examples/tanstack-router/node_modules/@tanstack/store/dist/atom.js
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

// examples/tanstack-router/node_modules/@tanstack/react-router/dist/esm/utils.js
var React$1 = __toESM(require_react(), 1);
var reactUse = "use" in React$1 ? React$1.use : undefined;

// examples/tanstack-router/node_modules/@tanstack/react-router/dist/esm/lazyRouteComponent.js
var React$12 = __toESM(require_react(), 1);
function lazyRouteComponent(importer, exportName) {
  let loadPromise;
  let comp;
  let error;
  const load = () => {
    if (!loadPromise) {
      error = undefined;
      loadPromise = importer().then((res) => {
        if (!(isServer ?? typeof window === "undefined")) {
          loadPromise = undefined;
          lazyComp.preload = undefined;
        }
        comp = res[exportName ?? "default"];
      }).catch((err) => {
        loadPromise = undefined;
        error = err;
      });
    }
    return loadPromise;
  };
  const lazyComp = function Lazy(props) {
    if (error) {
      if (isModuleNotFoundError(error) && !(isServer ?? typeof window === "undefined") && typeof sessionStorage !== "undefined") {
        const storageKey = `tanstack_router_reload:${error.message}`;
        if (!sessionStorage.getItem(storageKey)) {
          sessionStorage.setItem(storageKey, "1");
          window.location.reload();
          throw new Promise(() => {});
        }
      }
      throw error;
    }
    if (!comp) {
      if (reactUse)
        reactUse(load());
      else
        throw load();
    }
    return React$12.createElement(comp, props);
  };
  lazyComp.preload = load;
  return lazyComp;
}

// examples/tanstack-router/node_modules/@tanstack/react-router/dist/esm/routerStores.js
var getStoreFactory = (opts) => {
  if (isServer ?? opts.isServer)
    return {
      createMutableStore: createNonReactiveMutableStore,
      createReadonlyStore: createNonReactiveReadonlyStore,
      batch: (fn) => fn()
    };
  return {
    createMutableStore: createAtom,
    createReadonlyStore: createAtom,
    batch
  };
};

// examples/tanstack-router/node_modules/@tanstack/react-router/dist/esm/router.js
var createRouter = (options) => {
  return new Router(options);
};
var Router = class extends RouterCore {
  constructor(options) {
    super(options, getStoreFactory);
  }
};

// examples/tanstack-router/.forge-piece-only-Bf9HAX/src/routes/__root.ts
var Route = createRootRoute();

// examples/tanstack-router/.forge-piece-only-Bf9HAX/src/routes/posts.$postId.details.ts
var Route2 = createFileRoute("/posts/$postId/details")({});

// examples/tanstack-router/.forge-piece-only-Bf9HAX/src/routes/real.ts
var Route3 = createFileRoute("/real")({});

/* forge-virtual: virtual:tanstack-route-tree:C%3A%5CUsers%5CJonathan%5CProjects%5Cforge%5Cexamples%5Ctanstack-router%5C.forge-piece-only-Bf9HAX */
var route0 = createFileRoute("/")({});
route0.update({ id: "/", path: "/", getParentRoute: () => Route, loader: lazyFn(() => import("./chunk-8qzarmf0.js"), "loader") });
var route1 = createFileRoute("/combined")({});
route1.update({ id: "/combined", path: "/combined", getParentRoute: () => Route, loader: lazyFn(() => import("./chunk-5b1njpyy.js"), "loader") });
route1.update({ component: lazyRouteComponent(() => import("./chunk-a8hcrz65.js"), "component") });
var route2 = createFileRoute("/component")({});
route2.update({ id: "/component", path: "/component", getParentRoute: () => Route });
route2.update({ component: lazyRouteComponent(() => import("./chunk-zdxsf7dn.js"), "component") });
var route3 = createFileRoute("/errorComponent")({});
route3.update({ id: "/errorComponent", path: "/errorComponent", getParentRoute: () => Route });
route3.update({ errorComponent: lazyRouteComponent(() => import("./chunk-gw906epr.js"), "errorComponent") });
var route4 = createFileRoute("/lazy")({});
route4.update({ id: "/lazy", path: "/lazy", getParentRoute: () => Route });
route4.lazy(() => import("./chunk-mpb6t80h.js").then((module) => module.Route));
var route5 = createFileRoute("/notFoundComponent")({});
route5.update({ id: "/notFoundComponent", path: "/notFoundComponent", getParentRoute: () => Route });
route5.update({ notFoundComponent: lazyRouteComponent(() => import("./chunk-q3753s24.js"), "notFoundComponent") });
var route6 = createFileRoute("/pendingComponent")({});
route6.update({ id: "/pendingComponent", path: "/pendingComponent", getParentRoute: () => Route });
route6.update({ pendingComponent: lazyRouteComponent(() => import("./chunk-mpjnk77s.js"), "pendingComponent") });
var route7 = createFileRoute("/posts/$postId")({});
route7.update({ id: "/posts/$postId", path: "/posts/$postId", getParentRoute: () => Route, loader: lazyFn(() => import("./chunk-phn24st3.js"), "loader") });
Route2.update({ id: "/details", path: "/details", getParentRoute: () => route7 });
Route3.update({ id: "/real", path: "/real", getParentRoute: () => Route, loader: lazyFn(() => import("./chunk-webvnswy.js"), "loader") });
route7._addFileChildren({ route8: Route2 });
var routeTree = Route._addFileChildren({ route0, route1, route2, route3, route4, route5, route6, route7, route9: Route3 });
var forgeRoutes = ["/", "/combined", "/component", "/errorComponent", "/lazy", "/notFoundComponent", "/pendingComponent", "/posts/$postId", "/posts/$postId/details", "/real"];

// examples/tanstack-router/.forge-piece-only-Bf9HAX/src/router.virtual.ts
var prefix = "";
var router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [prefix + "/posts/one/details"] }) });
var location = router.buildLocation({ to: "/posts/$postId/details", params: { postId: "one" } });
if (location.pathname !== prefix + "/posts/one/details")
  throw new Error(location.pathname);
await router.load();
var parent = router.state.matches.find((match) => match.routeId === prefix + "/posts/$postId");
if (parent?.loaderData !== "ONE")
  throw new Error("Synthetic loader did not run");
for (const [path, expected] of [["/", "index"], ["/combined", "combined"]]) {
  const pathname = prefix && path === "/" ? prefix : prefix + path;
  const pieceRouter = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [pathname] }) });
  await pieceRouter.load();
  if (pieceRouter.state.matches.at(-1)?.loaderData !== expected)
    throw new Error("Loader failed for " + path + ": " + JSON.stringify(pieceRouter.state.matches));
  if (path === "/combined" && !Reflect.get(pieceRouter.routesById, prefix + path).options.component) {
    throw new Error("Combined component missing");
  }
}
for (const piece of ["component", "errorComponent", "pendingComponent", "notFoundComponent"]) {
  if (Reflect.get(globalThis, piece))
    throw new Error(piece + " imported eagerly");
  const component = Reflect.get(Reflect.get(router.routesById, prefix + "/" + piece).options, piece);
  if (typeof component?.preload !== "function")
    throw new Error("Missing " + piece);
  await component.preload();
  if (!Reflect.get(globalThis, piece))
    throw new Error(piece + " did not load");
}
var lazyRouter = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [prefix + "/lazy"] }) });
await lazyRouter.load();
if (!Reflect.get(lazyRouter.routesById, prefix + "/lazy").options.component)
  throw new Error("Lazy route did not load");
if (!forgeRoutes.includes(prefix + "/real"))
  throw new Error("Missing real route");
