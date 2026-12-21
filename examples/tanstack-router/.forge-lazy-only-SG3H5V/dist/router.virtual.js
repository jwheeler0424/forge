// @bun
import {
  isServer,
  createNonReactiveMutableStore,
  createNonReactiveReadonlyStore,
  createMemoryHistory,
  RouterCore,
  createRootRoute,
  createFileRoute
} from "./chunk-bk0459va.js";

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

// examples/tanstack-router/.forge-lazy-only-SG3H5V/src/routes/__root.ts
var Route = createRootRoute();

// examples/tanstack-router/.forge-lazy-only-SG3H5V/src/routes/posts.$postId.details.ts
var Route2 = createFileRoute("/posts/$postId/details")({
  loader: ({ params }) => params.postId.toUpperCase()
});

/* forge-virtual: virtual:tanstack-route-tree:C%3A%5CUsers%5CJonathan%5CProjects%5Cforge%5Cexamples%5Ctanstack-router%5C.forge-lazy-only-SG3H5V */
var route0 = createFileRoute("/posts/$postId")({});
route0.update({ id: "/posts/$postId", path: "/posts/$postId", getParentRoute: () => Route });
route0.lazy(() => import("./chunk-n1gm73sq.js").then((module) => module.Route));
Route2.update({ id: "/details", path: "/details", getParentRoute: () => route0 });
route0._addFileChildren({ route1: Route2 });
var routeTree = Route._addFileChildren({ route0 });
var forgeRoutes = ["/posts/$postId", "/posts/$postId/details"];

// examples/tanstack-router/.forge-lazy-only-SG3H5V/src/router.virtual.ts
var router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ["/posts/one/details"] }) });
var location = router.buildLocation({ to: "/posts/$postId/details", params: { postId: "one" } });
if (location.pathname !== "/posts/one/details")
  throw new Error(location.pathname);
if (String(forgeRoutes) !== "/posts/$postId,/posts/$postId/details")
  throw new Error(String(forgeRoutes));
if (Reflect.get(globalThis, "lazyOnlyLoaded"))
  throw new Error("Lazy route imported eagerly");
await router.load();
var [, parent, child] = router.state.matches;
if (parent?.routeId !== "/posts/$postId" || child?.routeId !== "/posts/$postId/details" || child.loaderData !== "ONE" || !router.routesById["/posts/$postId"].options.component || !Reflect.get(globalThis, "lazyOnlyLoaded"))
  throw new Error("Lazy route did not load");
