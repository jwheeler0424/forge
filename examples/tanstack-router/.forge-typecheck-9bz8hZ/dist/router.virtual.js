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

// examples/tanstack-router/.forge-typecheck-9bz8hZ/src/routes/__root.ts
var Route = createRootRoute();

// examples/tanstack-router/.forge-typecheck-9bz8hZ/src/routes/_layout.ts
var Route2 = createFileRoute("/_layout")({});

// examples/tanstack-router/.forge-typecheck-9bz8hZ/src/routes/_layout.posts.ts
var Route3 = createFileRoute("/_layout/posts")({});

// examples/tanstack-router/.forge-typecheck-9bz8hZ/src/routes/_layout.posts.index.ts
var Route4 = createFileRoute("/_layout/posts/")({});

// examples/tanstack-router/.forge-typecheck-9bz8hZ/src/routes/_layout.posts.$postId.ts
var Route5 = createFileRoute("/_layout/posts/$postId")({});

/* forge-virtual: virtual:tanstack-route-tree:C%3A%5CUsers%5CJonathan%5CProjects%5Cforge%5Cexamples%5Ctanstack-router%5C.forge-typecheck-9bz8hZ */
Route2.update({ id: "/_layout", getParentRoute: () => Route });
Route3.update({ id: "/posts", path: "/posts", getParentRoute: () => Route2 });
Route4.update({ id: "/", path: "/", getParentRoute: () => Route3 });
Route5.update({ id: "/$postId", path: "/$postId", getParentRoute: () => Route3, loader: lazyFn(() => import("./chunk-6g1qgfpf.js"), "loader") });
Route5.update({ component: lazyRouteComponent(() => import("./chunk-3k9cxss1.js"), "component"), errorComponent: lazyRouteComponent(() => import("./chunk-098fyrdj.js"), "errorComponent"), pendingComponent: lazyRouteComponent(() => import("./chunk-vgxwez5q.js"), "pendingComponent"), notFoundComponent: lazyRouteComponent(() => import("./chunk-t3psh870.js"), "notFoundComponent") });
Route5.lazy(() => import("./chunk-r080ddtm.js").then((module) => module.Route));
Route3._addFileChildren({ route2: Route4, route3: Route5 });
Route2._addFileChildren({ route1: Route3 });
var routeTree = Route.update({ notFoundComponent: lazyRouteComponent(() => import("./chunk-0zv5g12s.js"), "notFoundComponent") })._addFileChildren({ route0: Route2 });
var forgeRoutes = ["/_layout", "/_layout/posts", "/_layout/posts/", "/_layout/posts/$postId"];

// examples/tanstack-router/.forge-typecheck-9bz8hZ/src/router.virtual.ts
var { createElement: createElement2 } = await import(Bun.resolveSync("react", import.meta.dir));
var { renderToStaticMarkup } = await import(Bun.resolveSync("react-dom/server", import.meta.dir));
var history = createMemoryHistory({ initialEntries: ["/posts/first"] });
var router = createRouter({ routeTree, history });
var location = router.buildLocation({ to: "/posts/$postId", params: { postId: "first" } });
if (location.pathname !== "/posts/first")
  throw new Error(location.pathname);
if (forgeRoutes.length !== 4)
  throw new Error("Unexpected route IDs: " + forgeRoutes);
if (Reflect.get(globalThis, "splitLoaderLoaded"))
  throw new Error("Loader imported eagerly");
var pieces = [["_layout.posts.$postId", "/_layout/posts/$postId", "component"], ["_layout/posts/$postId", "/_layout/posts/$postId", "errorComponent"], ["_layout.posts.$postId", "/_layout/posts/$postId", "pendingComponent"], ["_layout.posts.$postId", "/_layout/posts/$postId", "notFoundComponent"], ["__root", "__root__", "notFoundComponent"]];
for (const [, id, piece] of pieces) {
  if (Reflect.get(globalThis, id + ":" + piece))
    throw new Error(piece + " imported eagerly");
}
await router.load();
var match = router.state.matches.find((match) => match.routeId === "/_layout/posts/$postId");
if (match?.loaderData !== "FIRST")
  throw new Error("Unexpected loader data: " + match?.loaderData);
for (const [, id, piece] of pieces) {
  const component = Reflect.get(router.routesById[id].options, piece);
  const marker = id + ":" + piece;
  if (typeof component?.preload !== "function")
    throw new Error("Missing lazy option: " + marker);
  await component.preload();
  if (renderToStaticMarkup(createElement2(component)) !== marker) {
    throw new Error("Unexpected rendered companion: " + marker);
  }
}
