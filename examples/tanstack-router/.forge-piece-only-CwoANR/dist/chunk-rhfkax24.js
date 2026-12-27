// @bun
var __create = Object.create;
var __getProtoOf = Object.getPrototypeOf;
var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
function __accessProp(key) {
  return this[key];
}
var __toESMCache_node;
var __toESMCache_esm;
var __toESM = (mod, isNodeMode, target) => {
  var canCache = mod != null && typeof mod === "object";
  if (canCache) {
    var cache = isNodeMode ? __toESMCache_node ??= new WeakMap : __toESMCache_esm ??= new WeakMap;
    var cached = cache.get(mod);
    if (cached)
      return cached;
  }
  target = mod != null ? __create(__getProtoOf(mod)) : {};
  const to = isNodeMode || !mod || !mod.__esModule || !__hasOwnProp.call(mod, "default") ? __defProp(target, "default", { value: mod, enumerable: true }) : target;
  if (mod && typeof mod === "object" || typeof mod === "function") {
    for (let key of __getOwnPropNames(mod))
      if (!__hasOwnProp.call(to, key))
        __defProp(to, key, {
          get: __accessProp.bind(mod, key),
          enumerable: true
        });
  }
  if (canCache)
    cache.set(mod, to);
  return to;
};
var __commonJS = (cb, mod) => () => (mod || cb((mod = { exports: {} }).exports, mod), mod.exports);
var __esm = (fn, res, err) => () => {
  if (fn)
    try {
      res = fn(fn = 0);
    } catch (e) {
      err = [e];
    }
  if (err)
    throw err[0];
  return res;
};
var __exportCjs = (target, getters, setters) => {
  for (var name in getters)
    __defProp(target, name, {
      get: getters[name],
      set: setters[name],
      enumerable: true,
      configurable: true
    });
};

// examples/tanstack-router/node_modules/react/cjs/react.production.js
var exports_react_production = {};
__exportCjs(exports_react_production, {
  Activity: () => $Activity,
  Children: () => $Children,
  Component: () => $Component,
  Fragment: () => $Fragment,
  Profiler: () => $Profiler,
  PureComponent: () => $PureComponent,
  StrictMode: () => $StrictMode,
  Suspense: () => $Suspense,
  ViewTransition: () => $ViewTransition,
  __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: () => $__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE,
  __COMPILER_RUNTIME: () => $__COMPILER_RUNTIME,
  addTransitionType: () => $addTransitionType,
  cache: () => $cache,
  cacheSignal: () => $cacheSignal,
  cloneElement: () => $cloneElement,
  createContext: () => $createContext,
  createElement: () => $createElement,
  createRef: () => $createRef,
  forwardRef: () => $forwardRef,
  isValidElement: () => $isValidElement,
  lazy: () => $lazy,
  memo: () => $memo,
  startTransition: () => $startTransition,
  unstable_useCacheRefresh: () => $unstable_useCacheRefresh,
  use: () => $use,
  useActionState: () => $useActionState,
  useCallback: () => $useCallback,
  useContext: () => $useContext,
  useDebugValue: () => $useDebugValue,
  useDeferredValue: () => $useDeferredValue,
  useEffect: () => $useEffect,
  useEffectEvent: () => $useEffectEvent,
  useId: () => $useId,
  useImperativeHandle: () => $useImperativeHandle,
  useInsertionEffect: () => $useInsertionEffect,
  useLayoutEffect: () => $useLayoutEffect,
  useMemo: () => $useMemo,
  useOptimistic: () => $useOptimistic,
  useReducer: () => $useReducer,
  useRef: () => $useRef,
  useState: () => $useState,
  useSyncExternalStore: () => $useSyncExternalStore,
  useTransition: () => $useTransition,
  version: () => $version
}, {
  Activity: (value) => $Activity = value,
  Children: (value) => $Children = value,
  Component: (value) => $Component = value,
  Fragment: (value) => $Fragment = value,
  Profiler: (value) => $Profiler = value,
  PureComponent: (value) => $PureComponent = value,
  StrictMode: (value) => $StrictMode = value,
  Suspense: (value) => $Suspense = value,
  ViewTransition: (value) => $ViewTransition = value,
  __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: (value) => $__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = value,
  __COMPILER_RUNTIME: (value) => $__COMPILER_RUNTIME = value,
  addTransitionType: (value) => $addTransitionType = value,
  cache: (value) => $cache = value,
  cacheSignal: (value) => $cacheSignal = value,
  cloneElement: (value) => $cloneElement = value,
  createContext: (value) => $createContext = value,
  createElement: (value) => $createElement = value,
  createRef: (value) => $createRef = value,
  forwardRef: (value) => $forwardRef = value,
  isValidElement: (value) => $isValidElement = value,
  lazy: (value) => $lazy = value,
  memo: (value) => $memo = value,
  startTransition: (value) => $startTransition = value,
  unstable_useCacheRefresh: (value) => $unstable_useCacheRefresh = value,
  use: (value) => $use = value,
  useActionState: (value) => $useActionState = value,
  useCallback: (value) => $useCallback = value,
  useContext: (value) => $useContext = value,
  useDebugValue: (value) => $useDebugValue = value,
  useDeferredValue: (value) => $useDeferredValue = value,
  useEffect: (value) => $useEffect = value,
  useEffectEvent: (value) => $useEffectEvent = value,
  useId: (value) => $useId = value,
  useImperativeHandle: (value) => $useImperativeHandle = value,
  useInsertionEffect: (value) => $useInsertionEffect = value,
  useLayoutEffect: (value) => $useLayoutEffect = value,
  useMemo: (value) => $useMemo = value,
  useOptimistic: (value) => $useOptimistic = value,
  useReducer: (value) => $useReducer = value,
  useRef: (value) => $useRef = value,
  useState: (value) => $useState = value,
  useSyncExternalStore: (value) => $useSyncExternalStore = value,
  useTransition: (value) => $useTransition = value,
  version: (value) => $version = value
});
function getIteratorFn(maybeIterable) {
  if (maybeIterable === null || typeof maybeIterable !== "object")
    return null;
  maybeIterable = MAYBE_ITERATOR_SYMBOL && maybeIterable[MAYBE_ITERATOR_SYMBOL] || maybeIterable["@@iterator"];
  return typeof maybeIterable === "function" ? maybeIterable : null;
}
function Component(props, context, updater) {
  this.props = props;
  this.context = context;
  this.refs = emptyObject;
  this.updater = updater || ReactNoopUpdateQueue;
}
function ComponentDummy() {}
function PureComponent(props, context, updater) {
  this.props = props;
  this.context = context;
  this.refs = emptyObject;
  this.updater = updater || ReactNoopUpdateQueue;
}
function noop() {}
function ReactElement(type, key, props) {
  var refProp = props.ref;
  return {
    $$typeof: REACT_ELEMENT_TYPE,
    type,
    key,
    ref: refProp !== undefined ? refProp : null,
    props
  };
}
function cloneAndReplaceKey(oldElement, newKey) {
  return ReactElement(oldElement.type, newKey, oldElement.props);
}
function isValidElement(object) {
  return typeof object === "object" && object !== null && object.$$typeof === REACT_ELEMENT_TYPE;
}
function escape(key) {
  var escaperLookup = { "=": "=0", ":": "=2" };
  return "$" + key.replace(/[=:]/g, function(match) {
    return escaperLookup[match];
  });
}
function getElementKey(element, index) {
  return typeof element === "object" && element !== null && element.key != null ? escape("" + element.key) : index.toString(36);
}
function resolveThenable(thenable) {
  switch (thenable.status) {
    case "fulfilled":
      return thenable.value;
    case "rejected":
      throw thenable.reason;
    default:
      switch (typeof thenable.status === "string" ? thenable.then(noop, noop) : (thenable.status = "pending", thenable.then(function(fulfilledValue) {
        thenable.status === "pending" && (thenable.status = "fulfilled", thenable.value = fulfilledValue);
      }, function(error) {
        thenable.status === "pending" && (thenable.status = "rejected", thenable.reason = error);
      })), thenable.status) {
        case "fulfilled":
          return thenable.value;
        case "rejected":
          throw thenable.reason;
      }
  }
  throw thenable;
}
function mapIntoArray(children, array, escapedPrefix, nameSoFar, callback) {
  var type = typeof children;
  if (type === "undefined" || type === "boolean")
    children = null;
  var invokeCallback = false;
  if (children === null)
    invokeCallback = true;
  else
    switch (type) {
      case "bigint":
      case "string":
      case "number":
        invokeCallback = true;
        break;
      case "object":
        switch (children.$$typeof) {
          case REACT_ELEMENT_TYPE:
          case REACT_PORTAL_TYPE:
            invokeCallback = true;
            break;
          case REACT_LAZY_TYPE:
            return invokeCallback = children._init, mapIntoArray(invokeCallback(children._payload), array, escapedPrefix, nameSoFar, callback);
        }
    }
  if (invokeCallback)
    return callback = callback(children), invokeCallback = nameSoFar === "" ? "." + getElementKey(children, 0) : nameSoFar, isArrayImpl(callback) ? (escapedPrefix = "", invokeCallback != null && (escapedPrefix = invokeCallback.replace(userProvidedKeyEscapeRegex, "$&/") + "/"), mapIntoArray(callback, array, escapedPrefix, "", function(c) {
      return c;
    })) : callback != null && (isValidElement(callback) && (callback = cloneAndReplaceKey(callback, escapedPrefix + (callback.key == null || children && children.key === callback.key ? "" : ("" + callback.key).replace(userProvidedKeyEscapeRegex, "$&/") + "/") + invokeCallback)), array.push(callback)), 1;
  invokeCallback = 0;
  var nextNamePrefix = nameSoFar === "" ? "." : nameSoFar + ":";
  if (isArrayImpl(children))
    for (var i = 0;i < children.length; i++)
      nameSoFar = children[i], type = nextNamePrefix + getElementKey(nameSoFar, i), invokeCallback += mapIntoArray(nameSoFar, array, escapedPrefix, type, callback);
  else if (i = getIteratorFn(children), typeof i === "function")
    for (children = i.call(children), i = 0;!(nameSoFar = children.next()).done; )
      nameSoFar = nameSoFar.value, type = nextNamePrefix + getElementKey(nameSoFar, i++), invokeCallback += mapIntoArray(nameSoFar, array, escapedPrefix, type, callback);
  else if (type === "object") {
    if (typeof children.then === "function")
      return mapIntoArray(resolveThenable(children), array, escapedPrefix, nameSoFar, callback);
    array = String(children);
    throw Error("Objects are not valid as a React child (found: " + (array === "[object Object]" ? "object with keys {" + Object.keys(children).join(", ") + "}" : array) + "). If you meant to render a collection of children, use an array instead.");
  }
  return invokeCallback;
}
function mapChildren(children, func, context) {
  if (children == null)
    return children;
  var result = [], count = 0;
  mapIntoArray(children, result, "", "", function(child) {
    return func.call(context, child, count++);
  });
  return result;
}
function lazyInitializer(payload) {
  if (payload._status === -1) {
    var ctor = payload._result, thenable = ctor();
    thenable.then(function(moduleObject) {
      if (payload._status === 0 || payload._status === -1)
        payload._status = 1, payload._result = moduleObject, thenable.status === undefined && (thenable.status = "fulfilled", thenable.value = moduleObject);
    }, function(error) {
      if (payload._status === 0 || payload._status === -1)
        payload._status = 2, payload._result = error, thenable.status === undefined && (thenable.status = "rejected", thenable.reason = error);
    });
    payload._status === -1 && (payload._status = 0, payload._result = thenable);
  }
  if (payload._status === 1)
    return payload._result.default;
  throw payload._result;
}
function startTransition(scope) {
  var prevTransition = ReactSharedInternals.T, currentTransition = {};
  currentTransition.types = prevTransition !== null ? prevTransition.types : null;
  ReactSharedInternals.T = currentTransition;
  try {
    var returnValue = scope(), onStartTransitionFinish = ReactSharedInternals.S;
    onStartTransitionFinish !== null && onStartTransitionFinish(currentTransition, returnValue);
    typeof returnValue === "object" && returnValue !== null && typeof returnValue.then === "function" && returnValue.then(noop, reportGlobalError);
  } catch (error) {
    reportGlobalError(error);
  } finally {
    prevTransition !== null && currentTransition.types !== null && (prevTransition.types = currentTransition.types), ReactSharedInternals.T = prevTransition;
  }
}
function addTransitionType(type) {
  var transition = ReactSharedInternals.T;
  if (transition !== null) {
    var transitionTypes = transition.types;
    transitionTypes === null ? transition.types = [type] : transitionTypes.indexOf(type) === -1 && transitionTypes.push(type);
  } else
    startTransition(addTransitionType.bind(null, type));
}
var REACT_ELEMENT_TYPE, REACT_PORTAL_TYPE, REACT_FRAGMENT_TYPE, REACT_STRICT_MODE_TYPE, REACT_PROFILER_TYPE, REACT_CONSUMER_TYPE, REACT_CONTEXT_TYPE, REACT_FORWARD_REF_TYPE, REACT_SUSPENSE_TYPE, REACT_MEMO_TYPE, REACT_LAZY_TYPE, REACT_ACTIVITY_TYPE, REACT_VIEW_TRANSITION_TYPE, MAYBE_ITERATOR_SYMBOL, ReactNoopUpdateQueue, assign, emptyObject, pureComponentPrototype, isArrayImpl, ReactSharedInternals, hasOwnProperty, userProvidedKeyEscapeRegex, reportGlobalError, Children, $Activity, $Children, $Component, $Fragment, $Profiler, $PureComponent, $StrictMode, $Suspense, $ViewTransition, $__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, $__COMPILER_RUNTIME, $addTransitionType, $cache = function(fn) {
  return function() {
    return fn.apply(null, arguments);
  };
}, $cacheSignal = function() {
  return null;
}, $cloneElement = function(element, config, children) {
  if (element === null || element === undefined)
    throw Error("The argument must be a React element, but you passed " + element + ".");
  var props = assign({}, element.props), key = element.key;
  if (config != null)
    for (propName in config.key !== undefined && (key = "" + config.key), config)
      !hasOwnProperty.call(config, propName) || propName === "key" || propName === "__self" || propName === "__source" || propName === "ref" && config.ref === undefined || (props[propName] = config[propName]);
  var propName = arguments.length - 2;
  if (propName === 1)
    props.children = children;
  else if (1 < propName) {
    for (var childArray = Array(propName), i = 0;i < propName; i++)
      childArray[i] = arguments[i + 2];
    props.children = childArray;
  }
  return ReactElement(element.type, key, props);
}, $createContext = function(defaultValue) {
  defaultValue = {
    $$typeof: REACT_CONTEXT_TYPE,
    _currentValue: defaultValue,
    _currentValue2: defaultValue,
    _threadCount: 0,
    Provider: null,
    Consumer: null
  };
  defaultValue.Provider = defaultValue;
  defaultValue.Consumer = {
    $$typeof: REACT_CONSUMER_TYPE,
    _context: defaultValue
  };
  return defaultValue;
}, $createElement = function(type, config, children) {
  var propName, props = {}, key = null;
  if (config != null)
    for (propName in config.key !== undefined && (key = "" + config.key), config)
      hasOwnProperty.call(config, propName) && propName !== "key" && propName !== "__self" && propName !== "__source" && (props[propName] = config[propName]);
  var childrenLength = arguments.length - 2;
  if (childrenLength === 1)
    props.children = children;
  else if (1 < childrenLength) {
    for (var childArray = Array(childrenLength), i = 0;i < childrenLength; i++)
      childArray[i] = arguments[i + 2];
    props.children = childArray;
  }
  if (type && type.defaultProps)
    for (propName in childrenLength = type.defaultProps, childrenLength)
      props[propName] === undefined && (props[propName] = childrenLength[propName]);
  return ReactElement(type, key, props);
}, $createRef = function() {
  return { current: null };
}, $forwardRef = function(render) {
  return { $$typeof: REACT_FORWARD_REF_TYPE, render };
}, $isValidElement, $lazy = function(ctor) {
  return {
    $$typeof: REACT_LAZY_TYPE,
    _payload: { _status: -1, _result: ctor },
    _init: lazyInitializer
  };
}, $memo = function(type, compare) {
  return {
    $$typeof: REACT_MEMO_TYPE,
    type,
    compare: compare === undefined ? null : compare
  };
}, $startTransition, $unstable_useCacheRefresh = function() {
  return ReactSharedInternals.H.useCacheRefresh();
}, $use = function(usable) {
  return ReactSharedInternals.H.use(usable);
}, $useActionState = function(action, initialState, permalink) {
  return ReactSharedInternals.H.useActionState(action, initialState, permalink);
}, $useCallback = function(callback, deps) {
  return ReactSharedInternals.H.useCallback(callback, deps);
}, $useContext = function(Context) {
  return ReactSharedInternals.H.useContext(Context);
}, $useDebugValue = function() {}, $useDeferredValue = function(value, initialValue) {
  return ReactSharedInternals.H.useDeferredValue(value, initialValue);
}, $useEffect = function(create, deps) {
  return ReactSharedInternals.H.useEffect(create, deps);
}, $useEffectEvent = function(callback) {
  return ReactSharedInternals.H.useEffectEvent(callback);
}, $useId = function() {
  return ReactSharedInternals.H.useId();
}, $useImperativeHandle = function(ref, create, deps) {
  return ReactSharedInternals.H.useImperativeHandle(ref, create, deps);
}, $useInsertionEffect = function(create, deps) {
  return ReactSharedInternals.H.useInsertionEffect(create, deps);
}, $useLayoutEffect = function(create, deps) {
  return ReactSharedInternals.H.useLayoutEffect(create, deps);
}, $useMemo = function(create, deps) {
  return ReactSharedInternals.H.useMemo(create, deps);
}, $useOptimistic = function(passthrough, reducer) {
  return ReactSharedInternals.H.useOptimistic(passthrough, reducer);
}, $useReducer = function(reducer, initialArg, init) {
  return ReactSharedInternals.H.useReducer(reducer, initialArg, init);
}, $useRef = function(initialValue) {
  return ReactSharedInternals.H.useRef(initialValue);
}, $useState = function(initialState) {
  return ReactSharedInternals.H.useState(initialState);
}, $useSyncExternalStore = function(subscribe, getSnapshot, getServerSnapshot) {
  return ReactSharedInternals.H.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}, $useTransition = function() {
  return ReactSharedInternals.H.useTransition();
}, $version = "19.3.1";
var init_react_production = __esm(() => {
  REACT_ELEMENT_TYPE = Symbol.for("react.transitional.element");
  REACT_PORTAL_TYPE = Symbol.for("react.portal");
  REACT_FRAGMENT_TYPE = Symbol.for("react.fragment");
  REACT_STRICT_MODE_TYPE = Symbol.for("react.strict_mode");
  REACT_PROFILER_TYPE = Symbol.for("react.profiler");
  REACT_CONSUMER_TYPE = Symbol.for("react.consumer");
  REACT_CONTEXT_TYPE = Symbol.for("react.context");
  REACT_FORWARD_REF_TYPE = Symbol.for("react.forward_ref");
  REACT_SUSPENSE_TYPE = Symbol.for("react.suspense");
  REACT_MEMO_TYPE = Symbol.for("react.memo");
  REACT_LAZY_TYPE = Symbol.for("react.lazy");
  REACT_ACTIVITY_TYPE = Symbol.for("react.activity");
  REACT_VIEW_TRANSITION_TYPE = Symbol.for("react.view_transition");
  MAYBE_ITERATOR_SYMBOL = Symbol.iterator;
  ReactNoopUpdateQueue = {
    isMounted: function() {
      return false;
    },
    enqueueForceUpdate: function() {},
    enqueueReplaceState: function() {},
    enqueueSetState: function() {}
  };
  assign = Object.assign;
  emptyObject = {};
  Component.prototype.isReactComponent = {};
  Component.prototype.setState = function(partialState, callback) {
    if (typeof partialState !== "object" && typeof partialState !== "function" && partialState != null)
      throw Error("takes an object of state variables to update or a function which returns an object of state variables.");
    this.updater.enqueueSetState(this, partialState, callback, "setState");
  };
  Component.prototype.forceUpdate = function(callback) {
    this.updater.enqueueForceUpdate(this, callback, "forceUpdate");
  };
  ComponentDummy.prototype = Component.prototype;
  pureComponentPrototype = PureComponent.prototype = new ComponentDummy;
  pureComponentPrototype.constructor = PureComponent;
  assign(pureComponentPrototype, Component.prototype);
  pureComponentPrototype.isPureReactComponent = true;
  isArrayImpl = Array.isArray;
  ReactSharedInternals = { H: null, A: null, T: null, S: null };
  hasOwnProperty = Object.prototype.hasOwnProperty;
  userProvidedKeyEscapeRegex = /\/+/g;
  reportGlobalError = typeof reportError === "function" ? reportError : function(error) {
    if (typeof window === "object" && typeof window.ErrorEvent === "function") {
      var event = new window.ErrorEvent("error", {
        bubbles: true,
        cancelable: true,
        message: typeof error === "object" && error !== null && typeof error.message === "string" ? String(error.message) : String(error),
        error
      });
      if (!window.dispatchEvent(event))
        return;
    } else if (typeof process === "object" && typeof process.emit === "function") {
      process.emit("uncaughtException", error);
      return;
    }
    console.error(error);
  };
  Children = {
    map: mapChildren,
    forEach: function(children, forEachFunc, forEachContext) {
      mapChildren(children, function() {
        forEachFunc.apply(this, arguments);
      }, forEachContext);
    },
    count: function(children) {
      var n = 0;
      mapChildren(children, function() {
        n++;
      });
      return n;
    },
    toArray: function(children) {
      return mapChildren(children, function(child) {
        return child;
      }) || [];
    },
    only: function(children) {
      if (!isValidElement(children))
        throw Error("React.Children.only expected to receive a single React element child.");
      return children;
    }
  };
  $Activity = REACT_ACTIVITY_TYPE;
  $Children = Children;
  $Component = Component;
  $Fragment = REACT_FRAGMENT_TYPE;
  $Profiler = REACT_PROFILER_TYPE;
  $PureComponent = PureComponent;
  $StrictMode = REACT_STRICT_MODE_TYPE;
  $Suspense = REACT_SUSPENSE_TYPE;
  $ViewTransition = REACT_VIEW_TRANSITION_TYPE;
  $__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = ReactSharedInternals;
  $__COMPILER_RUNTIME = {
    __proto__: null,
    c: function(size) {
      return ReactSharedInternals.H.useMemoCache(size);
    }
  };
  $addTransitionType = addTransitionType;
  $isValidElement = isValidElement;
  $startTransition = startTransition;
});

// examples/tanstack-router/node_modules/react/index.js
var require_react = __commonJS(function(exports, module) {
  init_react_production();
  if (true) {
    module.exports = exports_react_production;
  }
});

// examples/tanstack-router/node_modules/use-sync-external-store/cjs/use-sync-external-store-shim.production.js
var require_use_sync_external_store_shim_production = __commonJS(function(exports) {
  var React = __toESM(require_react());
  function is(x, y) {
    return x === y && (x !== 0 || 1 / x === 1 / y) || x !== x && y !== y;
  }
  var objectIs = typeof Object.is === "function" ? Object.is : is;
  var useState = React.useState;
  var useEffect = React.useEffect;
  var useLayoutEffect = React.useLayoutEffect;
  var useDebugValue = React.useDebugValue;
  function useSyncExternalStore$2(subscribe, getSnapshot) {
    var value = getSnapshot(), _useState = useState({ inst: { value, getSnapshot } }), inst = _useState[0].inst, forceUpdate = _useState[1];
    useLayoutEffect(function() {
      inst.value = value;
      inst.getSnapshot = getSnapshot;
      checkIfSnapshotChanged(inst) && forceUpdate({ inst });
    }, [subscribe, value, getSnapshot]);
    useEffect(function() {
      checkIfSnapshotChanged(inst) && forceUpdate({ inst });
      return subscribe(function() {
        checkIfSnapshotChanged(inst) && forceUpdate({ inst });
      });
    }, [subscribe]);
    useDebugValue(value);
    return value;
  }
  function checkIfSnapshotChanged(inst) {
    var latestGetSnapshot = inst.getSnapshot;
    inst = inst.value;
    try {
      var nextValue = latestGetSnapshot();
      return !objectIs(inst, nextValue);
    } catch (error) {
      return true;
    }
  }
  function useSyncExternalStore$1(subscribe, getSnapshot) {
    return getSnapshot();
  }
  var shim = typeof window === "undefined" || typeof window.document === "undefined" || typeof window.document.createElement === "undefined" ? useSyncExternalStore$1 : useSyncExternalStore$2;
  exports.useSyncExternalStore = React.useSyncExternalStore !== undefined ? React.useSyncExternalStore : shim;
});

// examples/tanstack-router/node_modules/use-sync-external-store/shim/index.js
var require_shim = __commonJS(function(exports, module) {
  if (true) {
    module.exports = require_use_sync_external_store_shim_production();
  }
});

// examples/tanstack-router/node_modules/use-sync-external-store/cjs/use-sync-external-store-shim/with-selector.production.js
var require_with_selector_production = __commonJS(function(exports) {
  var React = __toESM(require_react());
  var shim = require_shim();
  function is(x, y) {
    return x === y && (x !== 0 || 1 / x === 1 / y) || x !== x && y !== y;
  }
  var objectIs = typeof Object.is === "function" ? Object.is : is;
  var useSyncExternalStore = shim.useSyncExternalStore;
  var useRef = React.useRef;
  var useEffect = React.useEffect;
  var useMemo = React.useMemo;
  var useDebugValue = React.useDebugValue;
  exports.useSyncExternalStoreWithSelector = function(subscribe, getSnapshot, getServerSnapshot, selector, isEqual) {
    var instRef = useRef(null);
    if (instRef.current === null) {
      var inst = { hasValue: false, value: null };
      instRef.current = inst;
    } else
      inst = instRef.current;
    instRef = useMemo(function() {
      function memoizedSelector(nextSnapshot) {
        if (!hasMemo) {
          hasMemo = true;
          memoizedSnapshot = nextSnapshot;
          nextSnapshot = selector(nextSnapshot);
          if (isEqual !== undefined && inst.hasValue) {
            var currentSelection = inst.value;
            if (isEqual(currentSelection, nextSnapshot))
              return memoizedSelection = currentSelection;
          }
          return memoizedSelection = nextSnapshot;
        }
        currentSelection = memoizedSelection;
        if (objectIs(memoizedSnapshot, nextSnapshot))
          return currentSelection;
        var nextSelection = selector(nextSnapshot);
        if (isEqual !== undefined && isEqual(currentSelection, nextSelection))
          return memoizedSnapshot = nextSnapshot, currentSelection;
        memoizedSnapshot = nextSnapshot;
        return memoizedSelection = nextSelection;
      }
      var hasMemo = false, memoizedSnapshot, memoizedSelection, maybeGetServerSnapshot = getServerSnapshot === undefined ? null : getServerSnapshot;
      return [
        function() {
          return memoizedSelector(getSnapshot());
        },
        maybeGetServerSnapshot === null ? undefined : function() {
          return memoizedSelector(maybeGetServerSnapshot());
        }
      ];
    }, [getSnapshot, getServerSnapshot, selector, isEqual]);
    var value = useSyncExternalStore(subscribe, instRef[0], instRef[1]);
    useEffect(function() {
      inst.hasValue = true;
      inst.value = value;
    }, [value]);
    useDebugValue(value);
    return value;
  };
});

// examples/tanstack-router/node_modules/use-sync-external-store/shim/with-selector.js
var require_with_selector = __commonJS(function(exports, module) {
  if (true) {
    module.exports = require_with_selector_production();
  }
});

// examples/tanstack-router/node_modules/react/cjs/react-jsx-runtime.production.js
var exports_react_jsx_runtime_production = {};
__exportCjs(exports_react_jsx_runtime_production, {
  Fragment: () => $Fragment2,
  jsx: () => $jsx,
  jsxs: () => $jsxs
}, {
  Fragment: (value2) => $Fragment2 = value2,
  jsx: (value2) => $jsx = value2,
  jsxs: (value2) => $jsxs = value2
});
function jsxProd(type, config, maybeKey) {
  var key = null;
  maybeKey !== undefined && (key = "" + maybeKey);
  config.key !== undefined && (key = "" + config.key);
  if ("key" in config) {
    maybeKey = {};
    for (var propName in config)
      propName !== "key" && (maybeKey[propName] = config[propName]);
  } else
    maybeKey = config;
  config = maybeKey.ref;
  return {
    $$typeof: REACT_ELEMENT_TYPE2,
    type,
    key,
    ref: config !== undefined ? config : null,
    props: maybeKey
  };
}
var REACT_ELEMENT_TYPE2, REACT_FRAGMENT_TYPE2, $Fragment2, $jsx, $jsxs;
var init_react_jsx_runtime_production = __esm(() => {
  REACT_ELEMENT_TYPE2 = Symbol.for("react.transitional.element");
  REACT_FRAGMENT_TYPE2 = Symbol.for("react.fragment");
  $Fragment2 = REACT_FRAGMENT_TYPE2;
  $jsx = jsxProd;
  $jsxs = jsxProd;
});

// examples/tanstack-router/node_modules/react/jsx-runtime.js
var require_jsx_runtime = __commonJS(function(exports, module) {
  init_react_jsx_runtime_production();
  if (true) {
    module.exports = exports_react_jsx_runtime_production;
  }
});
// examples/tanstack-router/node_modules/@tanstack/router-core/dist/esm/not-found.js
function isNotFound(obj) {
  return obj?.isNotFound === true;
}

// examples/tanstack-router/node_modules/@tanstack/router-core/dist/esm/redirect.js
function redirect(opts) {
  opts.statusCode = opts.statusCode || opts.code || 307;
  const headers = new Headers(opts.headers);
  if (opts.href && headers.get("Location") === null)
    headers.set("Location", opts.href);
  const response = new Response(null, {
    status: opts.statusCode,
    headers
  });
  response.options = opts;
  if (opts.throw)
    throw response;
  return response;
}
function isRedirect(obj) {
  return obj instanceof Response && !!obj.options;
}

// examples/tanstack-router/node_modules/@tanstack/router-core/dist/esm/root.js
var rootRouteId = "__root__";

// examples/tanstack-router/node_modules/@tanstack/router-core/dist/esm/load-client.js
function preloadComponent(route, type) {
  return route.options[type]?.preload?.();
}
function loadComponents(route, onPendingReady) {
  const component = preloadComponent(route, "component");
  let pending = preloadComponent(route, "pendingComponent");
  if (onPendingReady) {
    if (pending)
      pending = pending.then(onPendingReady);
    else
      onPendingReady();
  }
  if (component && pending)
    return Promise.all([component, pending]).then(() => {});
  return component ?? pending;
}
function loadRouteChunk(route, componentType, onPendingReady) {
  const afterLazy = () => componentType === false ? undefined : componentType ? preloadComponent(route, componentType) : loadComponents(route, onPendingReady);
  const current = route._lazy;
  if (current)
    return current === true ? afterLazy() : current.then(afterLazy);
  if (!route.lazyFn)
    return afterLazy();
  const promise = route.lazyFn().then((lazyRoute) => {
    if (true) {
      const { id: _id, ...options } = lazyRoute.options;
      Object.assign(route.options, options);
      route._lazy = true;
    }
  }, (error) => {
    if (true)
      route._lazy = undefined;
    throw error;
  });
  route._lazy = promise;
  return promise.then(afterLazy);
}
function _getRenderedMatches(matches) {
  const end = matches.findIndex((match) => match.status !== "success" || match._notFound) + 1;
  return end && end < matches.length ? matches.slice(0, end) : matches;
}
function _isRouteDeparting(router, routeId, location) {
  const tx = router._tx;
  return routeId && tx?.[2] === location && !tx[3].some((match) => match.routeId === routeId);
}
var SUCCESS = 0;
var ERROR = 1;
var NOT_FOUND = 2;
var REDIRECTED = 3;
var CANCELED_OUTCOME = [4];
function isControl(result) {
  return typeof result[0] === "number";
}
function waitFor(value, signal) {
  if (signal.aborted)
    return Promise.race([Promise.reject(signal), value]);
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal);
    signal.addEventListener("abort", abort, { once: true });
    Promise.resolve(value).then(resolve, reject).then(() => signal.removeEventListener("abort", abort));
  });
}
function getRoute(router, match) {
  return router.routesById[match.routeId];
}
function normalize(value, rejected, routeId) {
  if (isRedirect(value))
    return [REDIRECTED, value];
  if (isNotFound(value)) {
    value.routeId ||= routeId;
    return [NOT_FOUND, value];
  }
  if (!rejected)
    return [SUCCESS, value];
  if (typeof value?.then === "function")
    value = new Error("A Promise was thrown", { cause: value });
  return [ERROR, value];
}
function normalizeError(route, cause) {
  let outcome = normalize(cause, true, route.id);
  if (outcome[0] !== ERROR)
    return outcome;
  try {
    route.options.onError?.(outcome[1]);
  } catch (onErrorCause) {
    outcome = normalize(onErrorCause, true, route.id);
  }
  return outcome;
}
function normalizeLaneError(router, lane, route, cause, options) {
  if (options[0].signal.aborted)
    return CANCELED_OUTCOME;
  return materializeRedirect(router, lane, route, normalizeError(route, cause), options);
}
async function contextualize(router, lane, options, end, planSuccessfulLane, retainedEnd) {
  const [location, matches] = lane;
  const signal = options[0].signal;
  const preload = !!options[3];
  for (let index = options[6] ?? 0;index < end; index++) {
    const match = matches[index];
    const route = getRoute(router, match);
    match.abortController = options[0];
    const parentContext = matches[index - 1]?.context ?? router.options.context ?? {};
    const common = {
      params: match.params,
      location,
      navigate: (opts) => router.navigate({
        ...opts,
        _fromLocation: location
      }),
      buildLocation: router.buildLocation,
      cause: preload ? "preload" : match.cause,
      abortController: options[0],
      preload,
      matches,
      routeId: route.id
    };
    try {
      const routeContext = match._ctx ||= route.options.context ? route.options.context({
        ...common,
        deps: match.loaderDeps,
        context: parentContext
      }) || {} : undefined;
      match.context = {
        ...parentContext,
        ...routeContext
      };
    } catch (cause) {
      releaseFlight(router, match);
      return [index, normalizeLaneError(router, lane, route, cause, options)];
    }
    if (signal.aborted)
      return [index, CANCELED_OUTCOME];
    const validationError = match.paramsError ?? match.searchError;
    if (validationError !== undefined) {
      releaseFlight(router, match);
      return [index, normalizeLaneError(router, lane, route, validationError, options)];
    }
    const beforeLoad = route.options.beforeLoad;
    if (!beforeLoad)
      continue;
    const previousStatus = match.status;
    if (index >= retainedEnd) {
      match.status = "pending";
      options[7]?.();
    }
    try {
      setFetching(router, match, "beforeLoad", options[0]);
      const value = beforeLoad({
        ...common,
        search: match.search,
        context: match.context,
        ...router.options.additionalContext
      });
      const result = await (typeof value?.then === "function" ? waitFor(value, signal) : value);
      if (signal.aborted)
        return [index, CANCELED_OUTCOME];
      const outcome = materializeRedirect(router, lane, route, normalize(result, false, route.id), options);
      if (outcome[0] !== SUCCESS) {
        releaseFlight(router, match);
        return [index, outcome];
      }
      match.context = {
        ...match.context,
        ...result
      };
    } catch (cause) {
      releaseFlight(router, match);
      return [index, normalizeLaneError(router, lane, route, cause, options)];
    } finally {
      match.status = previousStatus;
      setFetching(router, match, false, options[0]);
    }
  }
  planSuccessfulLane();
}
function releaseOwnedFlight(router, match, flight) {
  if (!flight || --flight[2])
    return;
  if (router._flights?.get(match.id) === flight) {
    const current = router._tx;
    if (current && !current[0].signal.aborted && !current[3].includes(match) && current[3].some((candidate) => candidate.id === match.id) && current[3].some((candidate) => candidate.isFetching === "beforeLoad"))
      return;
    router._flights.delete(match.id);
  }
  return flight[1];
}
function releaseFlight(router, match) {
  const flight = match._flight;
  match._flight = undefined;
  releaseOwnedFlight(router, match, flight)?.abort();
}
function transferMatchResources(router, previous, next, deferSameIdFlight) {
  const abort = [];
  for (const match of previous)
    if (!next?.includes(match)) {
      const flight = match._flight;
      match._flight = undefined;
      if (deferSameIdFlight && flight?.[2] === 1 && router._flights?.get(match.id) === flight && next?.some((candidate) => candidate.id === match.id))
        flight[2] = 0;
      else {
        const controller = releaseOwnedFlight(router, match, flight);
        if (controller)
          abort.push(controller);
      }
    }
  for (const controller of abort)
    controller.abort();
}
function acquireMatchResources(matches) {
  for (const match of matches) {
    const flight = match._flight;
    if (flight)
      flight[2]++;
  }
}
function setFetching(router, match, value, owner) {
  match.isFetching = value;
  if (owner && router._tx?.[0] !== owner)
    return;
  const store = router.stores.byRoute.get(match.routeId);
  const presented = store?.get();
  if (presented?.id === match.id)
    store.set({
      ...presented,
      isFetching: value
    });
}
function getLoaderContext(router, lane, match, route, controller, parentMatchPromise, preload) {
  const location = lane[0];
  return {
    params: match.params,
    location,
    navigate: (opts) => router.navigate({
      ...opts,
      _fromLocation: location
    }),
    cause: preload ? "preload" : match.cause,
    abortController: controller,
    preload,
    deps: match.loaderDeps,
    parentMatchPromise,
    context: match.context,
    route,
    ...router.options.additionalContext
  };
}
async function loadResource(router, lane, match, route, loader, parentMatchPromise, options) {
  const owner = options[0];
  const signal = owner.signal;
  if (signal.aborted)
    return CANCELED_OUTCOME;
  if (!loader)
    return [SUCCESS, undefined];
  let flight = match._flight;
  setFetching(router, match, "loader", owner);
  try {
    if (!flight) {
      const controller = new AbortController;
      flight = [
        Promise.resolve().then(() => loader(getLoaderContext(router, lane, match, route, controller, parentMatchPromise, !!options[3]))).then((value) => normalize(value, false, route.id), (cause) => normalize(cause, true, route.id)).then((result) => {
          if (result[0] !== SUCCESS && router._flights?.get(match.id) === flight) {
            router._flights.delete(match.id);
            if (!flight[2])
              controller.abort();
          }
          return result[0] === ERROR && flight[2] ? normalizeError(route, result[1]) : result;
        }),
        controller,
        1
      ];
      (router._flights ??= /* @__PURE__ */ new Map).set(match.id, flight);
    }
    match._flight = flight;
    match.abortController = flight[1];
    return materializeRedirect(router, lane, route, await waitFor(flight[0], signal), options);
  } catch (cause) {
    if (cause !== signal || !signal.aborted)
      throw cause;
    releaseFlight(router, match);
    return CANCELED_OUTCOME;
  } finally {
    setFetching(router, match, false, owner);
  }
}
function settleInto(match, result, preload) {
  if (result[0] === REDIRECTED)
    return;
  match.status = "success";
  match.error = undefined;
  if (result[0] === SUCCESS) {
    match.loaderData = result[1];
    match.invalid = false;
    match.updatedAt = Date.now();
    match.preload = preload;
  } else
    match.invalid = true;
}
function cacheLoaderMatch(router, match, planned) {
  const current = router._cache.get(match.id);
  if (current !== planned || router._committed.some((candidate) => candidate.id === match.id && candidate._flight === match._flight))
    return;
  const cached = {
    ...match,
    _notFound: undefined,
    context: {}
  };
  if (cached._flight)
    cached._flight[2]++;
  router._cache.set(match.id, cached);
  if (current)
    releaseFlight(router, current);
}
function getParentSnapshot(match, outcome) {
  if (outcome[0] === ERROR || outcome[0] === NOT_FOUND)
    return {
      ...match,
      status: outcome[0] === ERROR ? "error" : "notFound",
      error: outcome[1],
      _flight: undefined
    };
  return match;
}
function createLoaderTask(router, lane, index, tasks, semanticParent, options, retainedEnd) {
  const match = lane[1][index];
  const route = getRoute(router, match);
  const preload = !!options[3];
  const plannedCacheMatch = router._cache.get(match.id);
  let configured;
  let reload = false;
  let reloadFailure;
  try {
    if (match.status === "success") {
      configured = route.options.shouldReload;
      if (typeof configured === "function")
        configured = configured(getLoaderContext(router, lane, match, route, options[0], semanticParent, preload));
      if (options[0].signal.aborted)
        reloadFailure = CANCELED_OUTCOME;
    }
    if (!reloadFailure) {
      if (match.status !== "success")
        reload = true;
      else {
        const staleAge = preload || match.preload ? route.options.preloadStaleTime ?? router.options.defaultPreloadStaleTime ?? 30000 : route.options.staleTime ?? router.options.defaultStaleTime ?? 0;
        reload = !!(match.invalid || configured || configured === undefined && Date.now() - match.updatedAt >= staleAge && (options[5] || match.cause === "enter" || options[2].some((candidate) => candidate.routeId === match.routeId && candidate.id !== match.id)));
      }
    }
  } catch (cause) {
    match.invalid = true;
    releaseFlight(router, match);
    reloadFailure = normalizeLaneError(router, lane, route, cause, options);
  }
  const routeLoader = route.options.loader;
  const isLoaderFn = typeof routeLoader === "function";
  const loader = isLoaderFn ? routeLoader : routeLoader?.handler;
  const preloadable = !preload || route.options.preload !== false;
  let donor = preloadable && routeLoader ? router._flights?.get(match.id) : undefined;
  if (donor === match._flight || reloadFailure)
    donor = undefined;
  else if (donor && !reload && !preload && configured === undefined)
    reload = true;
  else if (!reload)
    donor = undefined;
  const background = !!(routeLoader && reload && match.status === "success" && !preload && !options[4] && ((isLoaderFn ? undefined : routeLoader.staleReloadMode) ?? router.options.defaultStaleReloadMode) !== "blocking");
  const loaded = reload && preloadable;
  const blocking = loaded && !background && (match.status !== "success" || !!routeLoader);
  const onReady = index >= retainedEnd ? options[7] : undefined;
  const onLazyReady = route.lazyFn && route._lazy !== true ? onReady : undefined;
  if (loaded && !routeLoader) {
    match.invalid = false;
    match.updatedAt = Date.now();
  }
  if (donor)
    donor[2]++;
  if (blocking) {
    const acceptedFlight = match._flight;
    match._flight = donor;
    releaseOwnedFlight(router, match, acceptedFlight)?.abort();
    if (index >= retainedEnd)
      match.status = "pending";
    onReady?.();
  }
  if (!loaded)
    match.isFetching = false;
  const outcome = !reloadFailure && blocking ? loadResource(router, lane, match, route, loader, semanticParent, options).then((result) => {
    settleInto(match, result, preload);
    if (result[0] === SUCCESS) {
      if (routeLoader && !options[0].signal.aborted)
        cacheLoaderMatch(router, match, plannedCacheMatch);
      if (index >= retainedEnd)
        match.status = "pending";
    }
    return result;
  }) : Promise.resolve(reloadFailure ?? [SUCCESS, match.loaderData]);
  const chunkFailure = (async () => {
    try {
      const chunk = loadRouteChunk(route, undefined, onLazyReady);
      if (chunk)
        await waitFor(chunk, options[0].signal);
    } catch (cause) {
      if (!lane[1].some((candidate, candidateIndex) => candidateIndex <= index && (candidate.status === "error" || candidate.status === "notFound" || candidate._notFound)))
        return [index, normalizeLaneError(router, lane, route, cause, options)];
    }
    const result = await outcome;
    if (blocking && result[0] === SUCCESS && match.status === "pending" && !options[0].signal.aborted) {
      match.status = "success";
      onReady?.();
    }
  })();
  tasks.push([
    index,
    outcome,
    chunkFailure
  ]);
  if (!background)
    return outcome.then((result) => getParentSnapshot(match, result));
  const candidate = {
    ...match,
    status: "pending",
    preload: false,
    _flight: donor
  };
  match.invalid = false;
  match.isFetching = "loader";
  const backgroundOutcome = loadResource(router, lane, candidate, route, loader, semanticParent, options).then((result) => {
    match.isFetching = false;
    settleInto(candidate, result, false);
    return result;
  });
  (lane[2] ??= []).push([
    index,
    backgroundOutcome,
    chunkFailure,
    candidate
  ]);
  return backgroundOutcome.then((result) => getParentSnapshot(candidate, result));
}
async function getNotFoundBoundary(router, matches, indexed, signal, fallback = 0) {
  const cause = indexed?.[1][1];
  let index = cause?.routeId ? matches.findIndex((match) => match.routeId === cause.routeId) : indexed?.[0] ?? matches.length - 1;
  if (index < 0)
    index = 0;
  for (let i = index;i >= 0; i--) {
    const route = getRoute(router, matches[i]);
    try {
      const loading = loadRouteChunk(route, false);
      if (loading)
        await waitFor(loading, signal);
    } catch (cause) {
      if (cause === signal && signal.aborted)
        throw cause;
    }
    if (route.options.notFoundComponent)
      return i;
  }
  return cause?.routeId ? index : fallback;
}
function discardBackground(router, lane) {
  if (lane[2]) {
    transferMatchResources(router, lane[2].map((task) => task[3]));
    lane[2] = undefined;
  }
}
async function settleTasks(tasks, serialFailure, redirectTasks, gate) {
  let loaderFailure;
  try {
    await Promise.all(tasks.map((task) => task[1].then(async (outcome) => {
      const taskIndex = task[0];
      if (gate && taskIndex >= await gate)
        return;
      if (outcome[0] >= REDIRECTED)
        throw [taskIndex, outcome];
      if (!loaderFailure && outcome[0] !== SUCCESS) {
        loaderFailure = [taskIndex, outcome];
        await Promise.all((redirectTasks ?? []).map((nextTask) => {
          if (nextTask[0] <= taskIndex)
            return;
          return nextTask[1].then((nextOutcome) => {
            if (nextOutcome[0] === REDIRECTED)
              throw [nextTask[0], nextOutcome];
          });
        }));
      }
    })));
  } catch (cause) {
    return cause;
  }
  return serialFailure ?? loaderFailure;
}
function materializeRedirect(router, lane, route, outcome, options, failed) {
  while (outcome[0] === REDIRECTED) {
    const redirect = outcome[1];
    const redirectOptions = redirect.options;
    try {
      if (redirectOptions.href || redirect.headers.has("Location")) {
        router.resolveRedirect(redirect);
        if (redirectOptions.reloadDocument)
          return outcome;
      }
      if (redirectOptions.reloadDocument ? options[3] : options[1] >= 20)
        return outcome;
      const location = router.buildLocation({
        ...redirectOptions,
        _fromLocation: lane[0],
        _includeValidateSearch: true
      });
      const publicLocation = location.maskedLocation ?? location;
      if (publicLocation.external) {
        const resolved = redirect.clone();
        resolved.options = { ...redirectOptions };
        resolved.headers.set("Location", publicLocation.publicHref);
        router.resolveRedirect(resolved);
        return options[3] ? [REDIRECTED, resolved] : [
          REDIRECTED,
          resolved,
          publicLocation
        ];
      }
      return [
        REDIRECTED,
        redirect,
        location
      ];
    } catch (cause) {
      outcome = failed ? [ERROR, cause] : normalizeError(route, cause);
      failed = true;
    }
  }
  return outcome;
}
async function reduceLane(router, lane, tasks, controller, settlement, onReady) {
  const matches = lane[1];
  let failure = await settlement;
  let redirectLimitExceeded = false;
  const plannedBoundary = matches.findIndex((match) => match._notFound);
  const boundaryOf = (found) => found[1][0] === NOT_FOUND ? getNotFoundBoundary(router, matches, found, controller.signal) : found[0];
  let readinessEnd = plannedBoundary < 0 ? matches.length : plannedBoundary;
  if ((failure?.[1][0] ?? 0) >= REDIRECTED)
    readinessEnd = 0;
  else if (failure) {
    readinessEnd = failure[2] ??= await boundaryOf(failure);
    for (const task of tasks) {
      if (task[0] >= readinessEnd)
        break;
      const outcome = await task[1];
      if (outcome[0] !== SUCCESS && outcome[0] < REDIRECTED && !("loaderData" in matches[task[0]])) {
        failure = [task[0], outcome];
        readinessEnd = failure[2] = await boundaryOf(failure);
        break;
      }
    }
  }
  for (const task of tasks) {
    if (task[0] >= readinessEnd)
      break;
    const chunkFailure = await task[2];
    if (!chunkFailure)
      continue;
    failure = chunkFailure;
    break;
  }
  if ((failure?.[1][0] ?? 0) >= REDIRECTED) {
    const outcome = failure[1];
    if (outcome[0] !== REDIRECTED || outcome[1].options.reloadDocument || outcome[2]) {
      discardBackground(router, lane);
      return outcome;
    }
    redirectLimitExceeded = true;
    failure = [0, [ERROR, /* @__PURE__ */ new Error("Too many redirects")]];
  }
  const boundary = failure ? failure[2] ?? await boundaryOf(failure) : plannedBoundary;
  if (boundary >= 0) {
    const outcome = failure?.[1];
    const kind = outcome?.[0];
    const match = matches[boundary];
    const cause = outcome?.[1];
    const install = () => {
      if (outcome) {
        match._notFound = undefined;
        if (kind === ERROR)
          match.status = "error";
        else {
          cause.routeId = match.routeId;
          if (match.routeId === router.routeTree.id) {
            match.status = "success";
            match._notFound = true;
          } else
            match.status = "notFound";
        }
        match.error = cause;
        match.isFetching = false;
      }
    };
    install();
    if (!outcome)
      onReady?.();
    const route = getRoute(router, match);
    try {
      await waitFor(outcome ? Promise.resolve().then(() => loadRouteChunk(route, kind === ERROR ? "errorComponent" : "notFoundComponent")) : Promise.all([loadRouteChunk(route), loadRouteChunk(route, "notFoundComponent")]), controller.signal);
    } catch (cause) {
      if (cause === controller.signal && controller.signal.aborted) {
        discardBackground(router, lane);
        return CANCELED_OUTCOME;
      }
    }
    if (!outcome)
      match.status = "success";
    else if (redirectLimitExceeded) {
      controller.abort();
      await Promise.all([
        ...tasks.map((task) => task[1]),
        ...tasks.map((task) => task[2]),
        ...(lane[2] ?? []).map((task) => task[1])
      ]);
      discardBackground(router, lane);
      transferMatchResources(router, matches);
      install();
    }
  }
  return lane;
}
async function projectLane(router, lane, signal, start = 0, end = lane[1].length) {
  const matches = lane[1];
  for (let index = start;index < end; index++) {
    const match = matches[index];
    const routeOptions = getRoute(router, match).options;
    if (routeOptions.head || routeOptions.scripts)
      try {
        const context = {
          ssr: router.options.ssr,
          matches,
          match,
          params: match.params,
          loaderData: match.loaderData
        };
        const [head, scripts] = await waitFor(Promise.all([routeOptions.head?.(context), routeOptions.scripts?.(context)]), signal);
        match.meta = head?.meta;
        match.links = head?.links;
        match.headScripts = head?.scripts;
        match.styles = head?.styles;
        match.scripts = scripts;
      } catch (cause) {
        if (cause === signal && signal.aborted)
          break;
        console.error(cause);
      }
    if (match.status !== "success" || match._notFound)
      break;
  }
  return lane;
}
async function executeClientLane(router, location, matches, options) {
  const matched = [location, matches];
  const signal = options[0].signal;
  let reduced;
  try {
    const presented = router.stores.matches.get();
    let plannedBoundary = matches.findIndex((match) => match._notFound);
    if (router.options.notFoundMode !== "root" && plannedBoundary >= 0) {
      const boundary = await getNotFoundBoundary(router, matches, undefined, signal, plannedBoundary);
      matches[plannedBoundary]._notFound = undefined;
      matches[boundary]._notFound = true;
      plannedBoundary = boundary;
    }
    let end = plannedBoundary < 0 ? matches.length : plannedBoundary + 1;
    let retainedEnd = 0;
    while (retainedEnd < end && retainedEnd !== plannedBoundary) {
      const match = matches[retainedEnd];
      const committed = options[2][retainedEnd];
      const visible = presented[retainedEnd];
      if (committed?.id !== match.id || committed.status !== "success" || match.preload || visible?.id !== match.id || visible.status !== "success")
        break;
      retainedEnd++;
      if (committed._notFound || visible._notFound)
        break;
    }
    const tasks = [];
    const start = options[6] ?? 0;
    let semanticParent = start ? Promise.resolve(matches[start - 1]) : undefined;
    const planSuccessfulLane = () => {
      for (let index = start;index < end; index++) {
        if (signal.aborted)
          break;
        semanticParent = createLoaderTask(router, matched, index, tasks, semanticParent, options, retainedEnd);
      }
    };
    const failure = await contextualize(router, matched, options, end, planSuccessfulLane, retainedEnd);
    if (failure) {
      options[4] = true;
      end = failure[0];
      if (failure[1][0] === NOT_FOUND) {
        const boundary = await getNotFoundBoundary(router, matches, failure, signal);
        failure[2] = boundary;
        end = Math.min(end, boundary + 1);
      } else if (failure[1][0] >= REDIRECTED)
        end = 0;
      planSuccessfulLane();
    }
    if (!signal.aborted && !options[3]) {
      const abort = [];
      for (const [id, flight] of router._flights ?? [])
        if (!flight[2]) {
          router._flights.delete(id);
          abort.push(flight[1]);
        }
      for (const controller of abort)
        controller.abort();
    }
    const reduction = reduceLane(router, matched, tasks, options[0], settleTasks(tasks, failure, matched[2]), options[7]);
    if (matched[2]?.length)
      matched[3] = settleTasks(matched[2], undefined, undefined, reduction.then((foreground) => isControl(foreground) ? 0 : _getRenderedMatches(matches).length, () => 0));
    reduced = await reduction;
  } catch (cause) {
    discardBackground(router, matched);
    if (cause === signal && signal.aborted)
      return CANCELED_OUTCOME;
    throw cause;
  }
  if (isControl(reduced))
    return reduced;
  return projectLane(router, reduced, signal, options[6] === matches.length ? options[6] : 0);
}
function offerPending(router, tx) {
  if (router._tx !== tx)
    return;
  const matches = tx[3];
  const presented = router.stores.matches.get();
  let session = router._pending;
  for (let index = 0;index < matches.length; index++) {
    const match = matches[index];
    const success = match.status === "success" && !match._notFound;
    const presentedPending = presented[index]?.id === match.id && presented[index]?.status === "pending";
    if (success && !presentedPending)
      continue;
    const route = getRoute(router, match);
    const delay = success || match.invalid ? 0 : route.options.pendingMs ?? router.options.defaultPendingMs;
    const component = route.options.pendingComponent ?? router.options.defaultPendingComponent;
    if (!component || typeof delay !== "number" || delay === Infinity) {
      if (session) {
        session[0] = tx;
        session[2] = 0;
        session[4] = true;
      }
      return;
    }
    const min = route.options.pendingMinMs ?? router.options.defaultPendingMinMs ?? 0;
    let tookOver = false;
    if (session?.[1] === match.id) {
      tookOver = session[0] !== tx;
      session[0] = tx;
    } else {
      clearTimeout(session?.[3]);
      router._pending = session = undefined;
    }
    if (!session)
      router._pending = session = [
        tx,
        match.id,
        presentedPending ? Date.now() + min : tx[4] + delay,
        undefined,
        presentedPending || undefined,
        component
      ];
    if (session[4] && !tookOver && session[5] === component)
      return;
    session[5] = component;
    if (!session[4]) {
      clearTimeout(session[3]);
      const remaining = session[2] - Date.now();
      if (remaining > 0) {
        session[3] = setTimeout(() => offerPending(router, tx), remaining);
        return;
      }
      session[2] = 0;
    }
    const offered = matches.map((match) => ({
      ...match,
      _flight: undefined
    }));
    offered[index].status = "pending";
    const ack = session[4] = router.startTransition(() => router.stores.setMatches(offered), offered).then((rendered) => {
      if (rendered && router._pending === session && session[4] === ack && !session[2])
        session[2] = Date.now() + min;
      return rendered;
    });
    return;
  }
}
function finishPending(router, tx) {
  const session = router._pending;
  if (router._tx === tx || !router._tx?.[3].some((match) => match.id === session?.[1])) {
    clearTimeout(session?.[3]);
    router._pending = undefined;
  }
}
async function awaitPendingMinimum(router, tx) {
  const session = router._pending;
  if (!session)
    return;
  clearTimeout(session[3]);
  const remaining = session[2] - Date.now();
  if (!session[4] || remaining <= 0 || !_getRenderedMatches(tx[3]).some((match) => match.id === session[1]))
    return;
  let timer;
  try {
    await waitFor(new Promise((resolve) => {
      timer = setTimeout(resolve, remaining);
    }), tx[0].signal);
  } catch {}
  clearTimeout(timer);
}
function publishMatches(router, matches) {
  router._committed = matches;
  router.stores.setMatches(matches);
}
function commitMatches(router, tx, matches, resolvedPrefix) {
  const previous = router._committed;
  const previousEnd = router._lifecycleEnd;
  const previousCached = router._cache;
  for (const match of matches) {
    match.preload = false;
    if (resolvedPrefix)
      match._assetEnd = undefined;
  }
  const cut = _getRenderedMatches(matches).length;
  const cached = /* @__PURE__ */ new Map;
  if (true) {
    const now = Date.now();
    const superseded = /* @__PURE__ */ new Set;
    for (let index = 0;index < matches.length; index++) {
      const match = matches[index];
      if (index < cut || match.status === "success")
        superseded.add(match.id);
    }
    for (const match of [...previous, ...previousCached.values()]) {
      if (match.status !== "success" || superseded.has(match.id))
        continue;
      const route = getRoute(router, match);
      if (!route.options.loader || now - match.updatedAt >= (match.preload ? route.options.preloadGcTime ?? router.options.defaultPreloadGcTime ?? 300000 : route.options.gcTime ?? router.options.defaultGcTime ?? 300000))
        continue;
      cached.set(match.id, previousCached.get(match.id) === match ? match : {
        ...match,
        _flight: undefined,
        isFetching: false,
        context: {}
      });
    }
  }
  tx[3] = [];
  router._cache = cached;
  const nextEnd = router._lifecycleEnd = lifecycleEnd(matches);
  publishMatches(router, matches);
  transferMatchResources(router, [...previousCached.values(), ...previous].filter((match) => match._flight && cached.get(match.id) !== match), matches);
  if (false) {}
  runRouteLifecycle(router, previous, matches, previousEnd, nextEnd, tx);
}
async function awaitCurrent(router, owner) {
  let current = router._tx;
  while (current && current !== owner) {
    owner = current;
    await current[5];
    current = router._tx;
  }
}
function followRedirect(router, tx, outcome) {
  const options = outcome[1].options;
  const location = outcome[2];
  if (!location)
    return router.navigate({
      ...options,
      replace: true,
      ignoreBlocker: true
    });
  if (options.reloadDocument)
    return router.navigate({
      href: (location.maskedLocation ?? location).publicHref,
      reloadDocument: true,
      replace: true,
      ignoreBlocker: true
    });
  location._redirects = tx[1] + 1;
  router._pendingLocation = location;
  const committed = router.commitLocation({
    ...location,
    viewTransition: options.viewTransition,
    replace: true,
    resetScroll: options.resetScroll,
    hashScrollIntoView: options.hashScrollIntoView,
    ignoreBlocker: true
  });
  queueMicrotask(() => {
    if (router._pendingLocation === location)
      router._pendingLocation = undefined;
  });
  return committed;
}
async function runBackground(router, tx, base, tasks, settlement) {
  const next = base.map((match) => ({ ...match }));
  acquireMatchResources(next);
  for (const task of tasks) {
    releaseFlight(router, next[task[0]]);
    next[task[0]] = task[3];
  }
  const lane = [tx[2], next];
  let reduced;
  try {
    reduced = await reduceLane(router, lane, tasks, tx[0], settlement);
  } catch (cause) {
    transferMatchResources(router, next);
    throw cause;
  }
  if (isControl(reduced)) {
    transferMatchResources(router, next);
    if (reduced[0] === REDIRECTED && router._tx === tx && router._committed === base)
      await followRedirect(router, tx, reduced);
    return;
  }
  await projectLane(router, reduced, tx[0].signal);
  if (router._tx !== tx || router._committed !== base) {
    transferMatchResources(router, next);
    return;
  }
  for (const match of next) {
    const cached = router._cache.get(match.id);
    if (cached?._flight && cached._flight === match._flight) {
      router._cache.delete(match.id);
      releaseFlight(router, cached);
    }
  }
  publishMatches(router, next);
  transferMatchResources(router, base, next);
}
async function runClientTransaction(router, tx, forceStaleReload, onReady, sync, resolvedPrefix) {
  const result = await executeClientLane(router, tx[2], tx[3], [
    tx[0],
    tx[1],
    router._committed,
    undefined,
    sync,
    forceStaleReload,
    resolvedPrefix,
    onReady
  ]);
  if (isControl(result)) {
    const follow = result[0] === REDIRECTED && router._tx === tx;
    if (!follow || result[1].options.reloadDocument)
      finishPending(router, tx);
    transferMatchResources(router, tx[3]);
    tx[3] = [];
    if (!follow)
      return;
    if (router._tx !== tx) {
      finishPending(router, tx);
      return;
    }
    if (false)
      ;
    await followRedirect(router, tx, result);
    return;
  }
  const matches = result[1];
  if (router._tx === tx)
    await awaitPendingMinimum(router, tx);
  if (router._tx !== tx) {
    finishPending(router, tx);
    transferMatchResources(router, matches);
    discardBackground(router, result);
    return;
  }
  const toLocation = tx[2];
  const changeInfo = getLocationChangeInfo(toLocation, router.stores.resolvedLocation.get());
  const background = result[2];
  await router.startViewTransition(async () => {
    if (router._tx === tx)
      await awaitPendingMinimum(router, tx);
    if (router._tx !== tx) {
      finishPending(router, tx);
      transferMatchResources(router, matches);
      discardBackground(router, result);
      return;
    }
    const commit = () => {
      finishPending(router, tx);
      commitMatches(router, tx, matches, resolvedPrefix);
      if (router._tx !== tx)
        return;
      router.emit({
        type: "onLoad",
        ...changeInfo
      });
      if (router._tx === tx)
        router.emit({
          type: "onBeforeRouteMount",
          ...changeInfo
        });
    };
    const rendered = await router.startTransition(commit, matches);
    if (false)
      ;
    if (router._tx !== tx) {
      discardBackground(router, result);
      return;
    }
    if (background?.length)
      runBackground(router, tx, matches, background, result[3]).catch(console.error);
    router.batch(() => {
      router.stores.resolvedLocation.set(toLocation);
      router.stores.status.set("idle");
      if (router._tx === tx)
        router.emit({
          type: "onResolved",
          ...changeInfo
        });
      if (rendered && router._tx === tx)
        router.emit({
          type: "onRendered",
          ...changeInfo
        });
    });
    if (router._tx !== tx)
      return;
    router._commitPromise?.resolve();
    router._commitPromise = undefined;
  });
}
async function loadClientRoute(router, opts) {
  let rematerialize = false;
  if (false)
    ;
  const previousOwner = router._tx;
  const resolvedLocation = router.stores.resolvedLocation.get();
  const previousLocation = resolvedLocation ?? router.stores.location.get();
  const location = router.latestLocation;
  const pendingLocation = router._pendingLocation;
  const redirects = pendingLocation?.href === location.href ? pendingLocation._redirects ?? 0 : 0;
  const handoff = router._handoff;
  const hydrationController = rematerialize ? undefined : handoff?.[0]();
  const preflight = new AbortController;
  const previousPreflight = router._preflight;
  router._preflight = preflight;
  if (!rematerialize && !hydrationController)
    handoff?.[1]();
  previousPreflight?.abort();
  if (!preflight.signal.aborted) {
    const changeInfo = getLocationChangeInfo(location, resolvedLocation);
    router.emit({
      type: "onBeforeNavigate",
      ...changeInfo
    });
    if (!preflight.signal.aborted)
      router.emit({
        type: "onBeforeLoad",
        ...changeInfo
      });
  }
  if (preflight.signal.aborted) {
    await awaitCurrent(router, previousOwner);
    return;
  }
  const sameHref = previousLocation.href === location.href;
  let controller = preflight;
  const matches = router.matchRoutes(location, { _controller: preflight });
  acquireMatchResources(matches);
  const resolvedPrefix = hydrationController ? handoff[1](matches) : undefined;
  if (resolvedPrefix)
    controller = hydrationController;
  else
    hydrationController?.abort();
  if (preflight.signal.aborted) {
    transferMatchResources(router, matches);
    await awaitCurrent(router, previousOwner);
    return;
  }
  router._preflight = undefined;
  let settle;
  const run = () => runClientTransaction(router, tx, sameHref, () => offerPending(router, tx), opts?.sync, resolvedPrefix);
  const done = opts?.sync ? new Promise((resolve) => settle = resolve) : Promise.resolve().then(run);
  const tx = [
    controller,
    redirects,
    location,
    matches,
    Date.now(),
    done.then(() => awaitCurrent(router, tx))
  ];
  if (false) {}
  router._tx = tx;
  if (previousOwner) {
    for (const match of router.stores.matches.get()) {
      if (router._tx !== tx)
        break;
      if (match.isFetching)
        setFetching(router, match, false);
    }
    previousOwner[0].abort();
    transferMatchResources(router, previousOwner[3], tx[3], true);
  }
  if (router._tx !== tx) {
    transferMatchResources(router, tx[3]);
    tx[3] = [];
    settle?.();
    await awaitCurrent(router, tx);
    return;
  }
  router.batch(() => {
    router.stores.status.set("pending");
    router.stores.location.set(location);
  });
  if (resolvedPrefix || !router._committed.length && matches[0]?.status !== "success" && !matches.some((match) => match._notFound))
    offerPending(router, tx);
  settle?.(run());
  await tx[5];
}
async function preloadClientRoute(router, opts) {
  if (false)
    ;
  let location = router.buildLocation(opts);
  for (let redirects = 0;; redirects++) {
    const base = router._committed;
    const controller = new AbortController;
    let matches;
    let active;
    let result;
    try {
      try {
        matches = router.matchRoutes(location, { _controller: controller });
        acquireMatchResources(matches);
        active = (router._preloads ??= /* @__PURE__ */ new Map).set(controller, matches);
        result = await executeClientLane(router, location, matches, [
          controller,
          redirects,
          base,
          true
        ]);
      } finally {
        if (active) {
          active = active.delete(controller);
          transferMatchResources(router, matches);
        }
        controller.abort();
      }
      if (!isControl(result))
        return result[1];
      if (!active || result.length < 3 || false)
        return;
      location = result[2];
    } catch (cause) {
      if (!isNotFound(cause))
        console.error(cause);
      return;
    }
  }
}

// examples/tanstack-router/node_modules/@tanstack/router-core/dist/esm/await-signal.js
function observeLate(callback, value) {
  if (!callback)
    return;
  try {
    const result = callback(value);
    if (result !== undefined)
      Promise.resolve(result).catch(() => {});
  } catch {}
}
function waitForReason(value, signal, onLate, onLateError) {
  const promise = Promise.resolve(value);
  if (signal.aborted) {
    promise.then((result) => observeLate(onLate, result), (error) => observeLate(onLateError, error));
    return Promise.reject(signal.reason);
  }
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    promise.then((result) => {
      signal.removeEventListener("abort", abort);
      if (signal.aborted)
        observeLate(onLate, result);
      else
        resolve(result);
    }, (error) => {
      signal.removeEventListener("abort", abort);
      if (signal.aborted)
        observeLate(onLateError, error);
      else
        reject(error);
    });
  });
}

// examples/tanstack-router/node_modules/@tanstack/router-core/dist/esm/load-server.js
var SUCCESS2 = 0;
var ERROR2 = 1;
var NOT_FOUND2 = 2;
var REDIRECTED2 = 3;
var SKIPPED = 4;
var MATCH_SETTLED_ABORT_REASON = Object.freeze({
  name: "AbortError",
  message: "TanStack Router aborted this server match because it settled."
});
var REDIRECT_ABORT_REASON = Object.freeze({
  name: "AbortError",
  message: "TanStack Router aborted this server match because of a redirect."
});
function getRoute2(router, match) {
  return router.routesById[match.routeId];
}
function normalize2(value, rejected) {
  if (isRedirect(value))
    return [REDIRECTED2, value];
  if (isNotFound(value))
    return [NOT_FOUND2, value];
  if (rejected && typeof value?.then === "function")
    value = new Error("A Promise was thrown", { cause: value });
  return rejected ? [ERROR2, value] : [SUCCESS2, value];
}
function normalizeError2(router, lane, route, cause, signal, notify = true) {
  signal?.throwIfAborted();
  let outcome = normalize2(cause, true);
  if (outcome[0] !== ERROR2)
    return materializeRedirect2(router, lane, route, outcome, signal, notify);
  try {
    route.options.onError?.(outcome[1]);
  } catch (onErrorCause) {
    outcome = normalize2(onErrorCause, true);
  }
  signal?.throwIfAborted();
  return materializeRedirect2(router, lane, route, outcome, signal, notify);
}
function materializeRedirect2(router, lane, route, outcome, signal, notify = true) {
  if (outcome[0] !== REDIRECTED2)
    return outcome;
  signal?.throwIfAborted();
  try {
    outcome[1].options._fromLocation = lane.location;
    router.resolveRedirect(outcome[1]);
    signal?.throwIfAborted();
    return outcome;
  } catch (cause) {
    signal?.throwIfAborted();
    return notify ? normalizeError2(router, lane, route, cause, signal, false) : [ERROR2, cause];
  }
}
function maybe(value, cause) {
  if (cause !== undefined)
    return {
      status: "error",
      error: cause
    };
  return {
    status: "success",
    value
  };
}
function navigateFrom(router, location) {
  return (options) => router.navigate({
    ...options,
    _fromLocation: location
  });
}
function waitFor2(value, signal) {
  return signal ? waitForReason(value, signal) : value;
}
function resolveSsr(router, lane, index) {
  const match = lane.matches[index];
  const route = getRoute2(router, match);
  const parentSsr = lane.matches[index - 1]?.ssr;
  if (router.isShell())
    return route.id === rootRouteId;
  if (parentSsr === false)
    return false;
  const inherit = (value) => {
    return value === true && parentSsr === "data-only" ? "data-only" : value;
  };
  const defaultSsr = router.options.defaultSsr ?? true;
  const inheritedDefault = inherit(defaultSsr);
  match.ssr = inheritedDefault;
  const option = route.options.ssr;
  if (option === undefined)
    return inheritedDefault;
  if (typeof option !== "function")
    return inherit(option);
  const context = {
    search: maybe(match.search, match.searchError),
    params: maybe(match.params, match.paramsError),
    location: lane.location,
    matches: lane.matches.map((candidate) => ({
      index: candidate.index,
      pathname: candidate.pathname,
      fullPath: candidate.fullPath,
      staticData: candidate.staticData,
      id: candidate.id,
      routeId: candidate.routeId,
      search: maybe(candidate.search, candidate.searchError),
      params: maybe(candidate.params, candidate.paramsError),
      ssr: candidate.ssr
    }))
  };
  try {
    return Promise.resolve(option(context)).then((value) => inherit(value ?? defaultSsr));
  } catch (cause) {
    return Promise.reject(cause);
  }
}
function stampNotFound(match, outcome) {
  if (outcome[0] === NOT_FOUND2 && !outcome[1].routeId)
    outcome[1].routeId = match.routeId;
  return outcome;
}
async function contextualize2(router, lane, signal) {
  const globalBoundary = lane.matches.findIndex((match) => match._notFound);
  let end = globalBoundary < 0 ? lane.matches.length : globalBoundary + 1;
  let failure;
  let parentContext = { ...router.options.context ?? {} };
  for (let index = 0;index < end; index++) {
    const match = lane.matches[index];
    const route = getRoute2(router, match);
    try {
      const ssr = resolveSsr(router, lane, index);
      match.ssr = ssr instanceof Promise ? await ssr : ssr;
    } catch (cause) {
      signal?.throwIfAborted();
      failure = [index, stampNotFound(match, normalizeError2(router, lane, route, cause, signal))];
      end = index;
    }
    signal?.throwIfAborted();
    if (failure?.[1][0] === REDIRECTED2)
      break;
    match.__beforeLoadContext = undefined;
    let context = parentContext;
    try {
      let routeContext;
      if (route.options.context) {
        const routeContextOptions = {
          deps: match.loaderDeps,
          params: match.params,
          context: parentContext,
          location: lane.location,
          navigate: navigateFrom(router, lane.location),
          buildLocation: router.buildLocation,
          cause: match.cause,
          abortController: match.abortController,
          preload: false,
          matches: lane.matches,
          routeId: route.id
        };
        routeContext = route.options.context(routeContextOptions) ?? undefined;
      }
      context = {
        ...parentContext,
        ...routeContext
      };
      match.context = context;
    } catch (cause) {
      signal?.throwIfAborted();
      if (!failure)
        failure = [index, stampNotFound(match, normalizeError2(router, lane, route, cause, signal))];
      end = index;
      break;
    }
    signal?.throwIfAborted();
    if (failure)
      break;
    const validationError = match.paramsError ?? match.searchError;
    if (validationError !== undefined) {
      failure = [index, stampNotFound(match, normalizeError2(router, lane, route, validationError, signal))];
      end = index;
      break;
    }
    signal?.throwIfAborted();
    if (match.ssr === false || !route.options.beforeLoad) {
      parentContext = context;
      continue;
    }
    const abortController = match.abortController;
    const options = {
      search: match.search,
      abortController,
      params: match.params,
      preload: false,
      context,
      location: lane.location,
      navigate: navigateFrom(router, lane.location),
      buildLocation: router.buildLocation,
      cause: match.cause,
      matches: lane.matches,
      routeId: route.id,
      ...router.options.additionalContext
    };
    try {
      const beforeLoadContext = await route.options.beforeLoad(options);
      signal?.throwIfAborted();
      const outcome = stampNotFound(match, materializeRedirect2(router, lane, route, normalize2(beforeLoadContext, false), signal));
      if (outcome[0] !== SUCCESS2) {
        failure = [index, outcome];
        end = index;
        break;
      }
      match.__beforeLoadContext = beforeLoadContext;
      match.context = {
        ...context,
        ...beforeLoadContext
      };
      parentContext = match.context;
    } catch (cause) {
      signal?.throwIfAborted();
      failure = [index, stampNotFound(match, normalizeError2(router, lane, route, cause, signal))];
      end = index;
      break;
    }
  }
  return {
    location: lane.location,
    matches: lane.matches,
    end,
    failure
  };
}
function getLoaderContext2(router, lane, match, route, index, tasks) {
  return {
    params: match.params,
    deps: match.loaderDeps,
    preload: false,
    parentMatchPromise: tasks[index - 1]?.match,
    abortController: match.abortController,
    context: match.context,
    location: lane.location,
    navigate: navigateFrom(router, lane.location),
    cause: match.cause,
    route,
    ...router.options.additionalContext
  };
}
function createLoaderTask2(router, lane, index, tasks, signal) {
  const match = lane.matches[index];
  const route = getRoute2(router, match);
  let outcome;
  if (match.ssr === false)
    outcome = Promise.resolve([SKIPPED]);
  else {
    const routeLoader = route.options.loader;
    const loader = typeof routeLoader === "function" ? routeLoader : routeLoader?.handler;
    if (!loader)
      outcome = Promise.resolve([SUCCESS2, undefined]);
    else
      outcome = Promise.resolve().then(() => loader(getLoaderContext2(router, lane, match, route, index, tasks))).then((result) => normalize2(result, false), (cause) => normalize2(cause, true)).then((result) => {
        if (signal?.aborted || match.abortController.signal.reason === REDIRECT_ABORT_REASON)
          return [SKIPPED];
        if (result[0] === ERROR2)
          result = normalizeError2(router, lane, route, result[1], signal);
        else
          result = materializeRedirect2(router, lane, route, result, signal);
        return stampNotFound(match, result);
      });
  }
  const parentMatch = outcome.then((result) => {
    const snapshot = { ...match };
    if (result[0] === SUCCESS2) {
      snapshot.loaderData = result[1];
      snapshot.status = "success";
      snapshot.error = undefined;
      snapshot.invalid = false;
      snapshot.isFetching = false;
    } else if (result[0] === ERROR2) {
      snapshot.status = "error";
      snapshot.error = result[1];
    } else if (result[0] === NOT_FOUND2) {
      snapshot.status = "notFound";
      snapshot.error = result[1];
    }
    return snapshot;
  });
  return {
    index,
    outcome,
    match: parentMatch
  };
}
async function getNotFoundBoundary2(router, matches, indexed, signal, fallback = 0) {
  const cause = indexed?.[1][1];
  let index = cause?.routeId ? matches.findIndex((match) => match.routeId === cause.routeId) : indexed?.[0] ?? matches.length - 1;
  if (index < 0)
    index = 0;
  for (let candidate = index;candidate >= 0; candidate--) {
    const route = getRoute2(router, matches[candidate]);
    try {
      const loading = loadRouteChunk(route, false);
      if (loading)
        await loading;
    } catch {
      signal?.throwIfAborted();
    }
    signal?.throwIfAborted();
    if (route.options.notFoundComponent)
      return candidate;
  }
  return cause?.routeId ? index : fallback;
}
function abortMatches(matches, start = 0, reason = MATCH_SETTLED_ABORT_REASON) {
  for (let index = start;index < matches.length; index++)
    matches[index].abortController.abort(reason);
}
async function applyFailure(router, lane, indexed, signal) {
  if (!indexed) {
    const boundary = lane.matches.findIndex((match) => match._notFound);
    if (boundary >= 0) {
      abortMatches(lane.matches, boundary + 1);
      return {
        status: 404,
        boundary,
        kind: NOT_FOUND2
      };
    }
    return { status: 200 };
  }
  const [index, outcome] = indexed;
  if (outcome[0] === ERROR2) {
    const match = lane.matches[index];
    match._notFound = undefined;
    match.status = "error";
    match.error = outcome[1];
    match.isFetching = false;
    abortMatches(lane.matches, index + 1);
    return {
      status: 500,
      boundary: index,
      kind: ERROR2
    };
  }
  const boundary = indexed[2] ?? await getNotFoundBoundary2(router, lane.matches, indexed, signal);
  const match = lane.matches[boundary];
  const cause = outcome[1];
  cause.routeId = match.routeId;
  match._notFound = undefined;
  if (match.routeId === router.routeTree.id) {
    match.status = "success";
    match._notFound = true;
    match.error = cause;
  } else {
    match.status = "notFound";
    match.error = cause;
  }
  match.isFetching = false;
  abortMatches(lane.matches, boundary + 1);
  return {
    status: 404,
    boundary,
    kind: NOT_FOUND2
  };
}
async function loadNormalChunks(router, lane, end, signal) {
  const chunks = [];
  for (let index = 0;index < lane.matches.length; index++) {
    const match = lane.matches[index];
    if (index >= end || match.ssr !== true || match.status !== "success")
      continue;
    const route = getRoute2(router, match);
    try {
      const loading = loadRouteChunk(route);
      if (loading) {
        const chunk = loading.then(() => {
          signal?.throwIfAborted();
        }, (cause) => {
          signal?.throwIfAborted();
          return [index, stampNotFound(match, normalizeError2(router, lane, route, cause, signal))];
        });
        chunk.catch(() => {});
        chunks.push(chunk);
      }
    } catch (cause) {
      signal?.throwIfAborted();
      chunks.push([index, stampNotFound(match, normalizeError2(router, lane, route, cause, signal))]);
    }
  }
  for (const chunk of chunks) {
    const indexed = Array.isArray(chunk) ? chunk : await chunk;
    if (indexed)
      return indexed;
  }
}
async function projectLane2(router, lane, signal) {
  for (const match of lane.matches) {
    const routeOptions = getRoute2(router, match).options;
    if (routeOptions.head || routeOptions.scripts || routeOptions.headers) {
      const context = {
        ssr: router.options.ssr,
        matches: lane.matches,
        match,
        params: match.params,
        loaderData: match.loaderData
      };
      try {
        const [head, scripts, headers] = await Promise.all([
          routeOptions.head?.(context),
          routeOptions.scripts?.(context),
          routeOptions.headers?.(context)
        ]);
        signal?.throwIfAborted();
        match.meta = head?.meta;
        match.links = head?.links;
        match.headScripts = head?.scripts;
        match.styles = head?.styles;
        match.scripts = scripts;
        match.headers = headers;
      } catch (cause) {
        signal?.throwIfAborted();
        console.error(cause);
      }
    }
    if (match.ssr === false || match.status !== "success" || match._notFound)
      break;
  }
}
async function executeServerLane(router, location, matchedMatches, signal) {
  const matched = {
    location,
    matches: matchedMatches.map((match) => ({
      ...match,
      __beforeLoadContext: undefined,
      context: {},
      isFetching: false,
      abortController: new AbortController
    }))
  };
  const abortLane = () => abortMatches(matched.matches, 0, signal?.reason ?? MATCH_SETTLED_ABORT_REASON);
  if (signal?.aborted) {
    abortLane();
    signal.throwIfAborted();
  }
  signal?.addEventListener("abort", abortLane, { once: true });
  try {
    const plannedGlobalBoundary = matched.matches.findIndex((match) => match._notFound);
    if (router.options.notFoundMode !== "root" && plannedGlobalBoundary >= 0) {
      const boundary = await getNotFoundBoundary2(router, matched.matches, undefined, signal, plannedGlobalBoundary);
      if (boundary !== plannedGlobalBoundary) {
        matched.matches[plannedGlobalBoundary]._notFound = undefined;
        matched.matches[boundary]._notFound = true;
      }
    }
    const lane = await contextualize2(router, matched, signal);
    signal?.throwIfAborted();
    let loaderEnd = lane.end;
    if (lane.failure?.[1][0] === REDIRECTED2)
      loaderEnd = 0;
    else if (lane.failure?.[1][0] === NOT_FOUND2) {
      lane.failure[2] = await getNotFoundBoundary2(router, lane.matches, lane.failure, signal);
      loaderEnd = Math.min(loaderEnd, lane.failure[2] + 1);
    }
    const tasks = [];
    for (let index = 0;index < loaderEnd; index++) {
      const task = createLoaderTask2(router, lane, index, tasks, signal);
      tasks.push(task);
    }
    let loaderFailure;
    let control = lane.failure?.[1][0] === REDIRECTED2 ? lane.failure : undefined;
    try {
      await Promise.all(tasks.map((task) => task.outcome.then((loadedOutcome) => {
        const match = lane.matches[task.index];
        const outcome = loadedOutcome;
        if (outcome[0] === SUCCESS2) {
          match.loaderData = outcome[1];
          match.status = "success";
          match.error = undefined;
          match.invalid = false;
          match.isFetching = false;
          match.updatedAt = Date.now();
        } else if (outcome[0] === REDIRECTED2) {
          control = [task.index, outcome];
          throw control;
        } else {
          if (match.ssr !== false) {
            match.status = "success";
            match.error = undefined;
            match.invalid = true;
            match.isFetching = false;
          }
          if (!loaderFailure && outcome[0] !== SKIPPED)
            loaderFailure = [task.index, outcome];
        }
      })));
    } catch (cause) {
      if (!Array.isArray(cause))
        throw cause;
      control = cause;
    }
    signal?.throwIfAborted();
    if (control?.[1][0] === REDIRECTED2) {
      abortMatches(lane.matches, 0, REDIRECT_ABORT_REASON);
      return {
        type: "redirect",
        redirect: control[1][1]
      };
    }
    let failure = lane.failure ?? loaderFailure;
    const plannedBoundary = lane.matches.findIndex((match) => match._notFound);
    let readinessEnd;
    if (failure) {
      const outcomeEnd = failure[2] ??= failure[1][0] === NOT_FOUND2 ? await getNotFoundBoundary2(router, lane.matches, failure, signal) : failure[0];
      for (const task of tasks) {
        if (task.index >= outcomeEnd)
          break;
        const outcome = await task.outcome;
        if (outcome[0] !== SUCCESS2 && outcome[0] < REDIRECTED2 && !("loaderData" in lane.matches[task.index])) {
          failure = [task.index, outcome];
          failure[2] = outcome[0] === NOT_FOUND2 ? await getNotFoundBoundary2(router, lane.matches, failure, signal) : task.index;
          break;
        }
      }
      readinessEnd = failure[2];
    } else
      readinessEnd = plannedBoundary < 0 ? lane.matches.length : plannedBoundary;
    const requiredFailure = await loadNormalChunks(router, lane, readinessEnd, signal);
    signal?.throwIfAborted();
    if (requiredFailure) {
      if (requiredFailure[1][0] === REDIRECTED2) {
        abortMatches(lane.matches, 0, REDIRECT_ABORT_REASON);
        return {
          type: "redirect",
          redirect: requiredFailure[1][1]
        };
      }
      failure = requiredFailure;
    }
    const terminal = await applyFailure(router, lane, failure, signal);
    if (terminal.boundary !== undefined) {
      const match = lane.matches[terminal.boundary];
      if (match.ssr === true) {
        const route = getRoute2(router, match);
        try {
          if (terminal.kind === ERROR2)
            await loadRouteChunk(route, "errorComponent");
          else if (match._notFound)
            await Promise.all([loadRouteChunk(route), loadRouteChunk(route, "notFoundComponent")]);
          else
            await loadRouteChunk(route, "notFoundComponent");
        } catch {}
        signal?.throwIfAborted();
      }
    }
    signal?.throwIfAborted();
    await projectLane2(router, {
      location: lane.location,
      matches: lane.matches
    }, signal);
    signal?.throwIfAborted();
    router.serverSsr?.onCleanup((settled) => {
      if (!settled)
        abortLane();
    });
    return {
      type: "render",
      status: terminal.status,
      matches: lane.matches
    };
  } finally {
    signal?.removeEventListener("abort", abortLane);
  }
}
async function loadServerRoute(router, opts) {
  if (!opts?._skipLocationUpdate)
    router.updateLatestLocation();
  const next = router.latestLocation;
  const previous = router._committed;
  const previousEnd = router._lifecycleEnd;
  let result;
  try {
    const canonical = router.buildLocation({
      to: next.pathname,
      search: true,
      params: true,
      hash: true,
      state: true,
      _includeValidateSearch: true
    });
    if (next.publicHref !== canonical.publicHref) {
      const href = canonical.publicHref || "/";
      throw redirect({ href });
    }
    const fromLocation = router.stores.resolvedLocation.get();
    const changeInfo = getLocationChangeInfo(next, fromLocation);
    router.emit({
      type: "onBeforeNavigate",
      ...changeInfo
    });
    router.emit({
      type: "onBeforeLoad",
      ...changeInfo
    });
    opts?._signal?.throwIfAborted();
    result = await waitFor2(executeServerLane(router, next, router.matchRoutes(next), opts?._signal), opts?._signal);
    opts?._signal?.throwIfAborted();
  } catch (cause) {
    opts?._signal?.throwIfAborted();
    if (!isRedirect(cause))
      throw cause;
    cause.options._fromLocation = next;
    result = {
      type: "redirect",
      redirect: router.resolveRedirect(cause)
    };
  }
  router._serverResult = result;
  let nextEnd = 0;
  router.batch(() => {
    router.stores.location.set(next);
    router.stores.status.set("idle");
    if (result.type === "render") {
      router._committed = result.matches;
      nextEnd = router._lifecycleEnd = lifecycleEnd(result.matches);
      router.stores.setMatches(result.matches);
      router.stores.resolvedLocation.set(next);
    }
  });
  if (result.type === "render")
    runRouteLifecycle(router, previous, result.matches, previousEnd, nextEnd);
  router._commitPromise?.resolve();
  router._commitPromise = undefined;
}

// examples/tanstack-router/node_modules/@tanstack/router-core/dist/esm/isServer/server.js
var isServer = true;

// examples/tanstack-router/node_modules/@tanstack/router-core/dist/esm/utils.js
function last(arr) {
  return arr[arr.length - 1];
}
function functionalUpdate(updater, previous) {
  if (typeof updater === "function")
    return updater(previous);
  return updater;
}
var hasOwn = Object.prototype.hasOwnProperty;
function hasKeys(obj) {
  for (const key in obj)
    if (hasOwn.call(obj, key))
      return true;
  return false;
}
var createNull = () => Object.create(null);
var nullReplaceEqualDeep = (prev, next) => replaceEqualDeep(prev, next, true);
function replaceEqualDeep(prev, next, _nullProto, _depth = 0) {
  if (isServer)
    return next;
  if (prev === next)
    return prev;
  if (_depth++ > 500)
    return next;
  const array = Array.isArray(prev) && Array.isArray(next);
  if (!array && !(isPlainObject(prev) && isPlainObject(next)))
    return next;
  const prevKeys = Object.keys(prev);
  const previousCount = prevKeys.length;
  const nextKeys = Object.keys(next);
  const length = nextKeys.length;
  if (array ? previousCount !== prev.length || length !== next.length || previousCount && last(prevKeys) !== `${previousCount - 1}` || length && last(nextKeys) !== `${length - 1}` : previousCount !== Object.getOwnPropertyNames(prev).length || length !== Object.getOwnPropertyNames(next).length || Object.getOwnPropertySymbols(next).length)
    return next;
  let i = 0;
  let child;
  let previous;
  let key;
  if (array) {
    for (;i < length; i++) {
      key = i;
      previous = prev[key];
      child = next[key];
      child = previous === child ? previous : typeof previous === "object" ? replaceEqualDeep(previous, child, _nullProto, _depth) : child;
      if (child !== previous)
        break;
    }
    if (i === length && previousCount === length)
      return prev;
  } else {
    let equal = previousCount === length;
    let unchanged = true;
    for (;i < length; i++) {
      key = nextKeys[i];
      previous = prev[key];
      const incoming = next[key];
      child = previous === incoming ? previous : typeof previous === "object" ? replaceEqualDeep(previous, incoming, _nullProto, _depth) : incoming;
      equal &&= child === previous && (prevKeys[i] === key || hasOwn.call(prev, key));
      unchanged &&= Object.is(child, incoming);
      prevKeys[i] = child;
    }
    if (equal)
      return Object.getOwnPropertySymbols(prev).length ? next : prev;
    if (unchanged)
      return next;
  }
  const copy = array ? nextKeys.fill(0) : _nullProto ? createNull() : {};
  for (let j = 0;j < length; j++) {
    key = array ? j : nextKeys[j];
    if (array) {
      previous = prev[key];
      if (j > i) {
        child = next[key];
        child = previous === child ? previous : typeof previous === "object" ? replaceEqualDeep(previous, child, _nullProto, _depth) : child;
      }
      copy[key] = j < i ? previous : child;
    } else
      copy[key] = prevKeys[j];
  }
  return copy;
}
function isPlainObject(o) {
  if (!o || typeof o !== "object")
    return false;
  return (Object.getPrototypeOf(o)?.constructor ?? Object) === Object;
}
function deepEqual(a, b, partial, explicitUndefined) {
  if (a === b)
    return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length)
      return false;
    for (let i = 0, l = a.length;i < l; i++) {
      const av = a[i];
      const bv = b[i];
      if (av !== bv && !deepEqual(av, bv, partial, explicitUndefined))
        return false;
    }
    return true;
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    if (partial) {
      for (const k in b)
        if (explicitUndefined || b[k] !== undefined) {
          if (!deepEqual(a[k], b[k], partial, explicitUndefined))
            return false;
        }
      return true;
    }
    let aCount = 0;
    if (explicitUndefined)
      aCount = Object.keys(a).length;
    else
      for (const k in a)
        if (a[k] !== undefined)
          aCount++;
    for (const k in b)
      if (explicitUndefined || b[k] !== undefined) {
        if (aCount-- === 0 || !deepEqual(a[k], b[k], partial, explicitUndefined))
          return false;
      }
    return aCount === 0;
  }
  return false;
}
function isModuleNotFoundError(error) {
  if (typeof error?.message !== "string")
    return false;
  return error.message.startsWith("Failed to fetch dynamically imported module") || error.message.startsWith("error loading dynamically imported module") || error.message.startsWith("Importing a module script failed");
}
var PATH_UNSAFE_RE = /[\x00-\x1f\x7f"<>`{}]/g;
function sanitizePathSegment(segment) {
  return segment.replace(PATH_UNSAFE_RE, (ch) => "%" + ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0"));
}
function decodeSegment(segment) {
  let decoded;
  try {
    decoded = decodeURI(segment);
  } catch {
    decoded = segment.replaceAll(/%[0-9A-F]{2}/gi, (match) => {
      try {
        return decodeURI(match);
      } catch {
        return match;
      }
    });
  }
  return sanitizePathSegment(decoded);
}
var DEFAULT_PROTOCOL_ALLOWLIST = [
  "http:",
  "https:",
  "mailto:",
  "tel:"
];
function getUrlScheme(url) {
  if (url[0] === "/")
    return;
  if (!url.includes(":"))
    return;
  return /^[\x00-\x20]*([a-z][a-z\d+.\t\n\r-]*:)/i.exec(url)?.[1]?.replace(/[\t\n\r]/g, "").toLowerCase();
}
var protocolRelativePrefixRegex = /^[\x00-\x20]*[\\/][\t\n\r]*[\\/]/;
function isDangerousProtocol(url, allowlist) {
  if (!url)
    return false;
  if (protocolRelativePrefixRegex.test(url))
    return true;
  const scheme = getUrlScheme(url);
  return scheme ? !allowlist.has(scheme) : false;
}
function decodePath(path) {
  if (!path)
    return path;
  let result = path;
  if (/[%\\\x00-\x1f\x7f]/.test(path)) {
    const re = /%25|%5C/gi;
    let cursor = 0;
    let match;
    result = "";
    while ((match = re.exec(path)) !== null) {
      result += decodeSegment(path.slice(cursor, match.index)) + match[0];
      cursor = re.lastIndex;
    }
    result += decodeSegment(cursor ? path.slice(cursor) : path);
  }
  return result;
}
function encodePathLikeUrl(path) {
  if (!/[\s\u0080-\uFFFF]/.test(path))
    return path;
  return path.replace(/\s|[^\u0000-\u007F]/gu, encodeURIComponent);
}
function arraysEqual(a, b) {
  if (a === b)
    return true;
  if (a.length !== b.length)
    return false;
  for (let i = 0;i < a.length; i++)
    if (a[i] !== b[i])
      return false;
  return true;
}

// examples/tanstack-router/node_modules/@tanstack/router-core/dist/esm/invariant.js
function invariant() {
  throw new Error("Invariant failed");
}

// examples/tanstack-router/node_modules/@tanstack/router-core/dist/esm/path.js
function cleanPath(path) {
  return path.replace(/\/{2,}/g, "/");
}
function trimPathLeft(path) {
  return path === "/" ? path : path.replace(/^\/+/, "");
}
function trimPathRight(path) {
  const len = path.length;
  return len > 1 && path[len - 1] === "/" ? path.replace(/\/+$/, "") : path;
}
function trimPath(path) {
  return trimPathRight(trimPathLeft(path));
}
function removeTrailingSlash(value, basepath) {
  if (value?.endsWith("/") && value !== "/" && value !== `${basepath}/`)
    return value.slice(0, -1);
  return value;
}
function resolvePath(base, to, trailingSlash = "never", cache) {
  if (to.includes("//"))
    to = cleanPath(to);
  if (to.startsWith("/")) {
    if (to.length === 1 || trailingSlash === "preserve")
      return to;
    if (trailingSlash === "always")
      return to.endsWith("/") ? to : `${to}/`;
    return to.endsWith("/") ? to.slice(0, -1) : to;
  }
  const isBase = to === ".";
  let key;
  if (cache) {
    key = isBase ? base : base + "\x00" + to;
    const cached = cache.get(key);
    if (cached)
      return cached;
  }
  let baseSegments;
  if (isBase)
    baseSegments = base.split("/");
  else {
    if (base.includes("//"))
      base = cleanPath(base);
    baseSegments = base.split("/");
    while (baseSegments.length > 1 && last(baseSegments) === "")
      baseSegments.pop();
    const toSegments = to.split("/");
    for (let index = 0, length = toSegments.length;index < length; index++) {
      const value = toSegments[index];
      if (value === "") {
        if (!index)
          baseSegments = [value];
        else if (index === length - 1)
          baseSegments.push(value);
      } else if (value === "..") {
        if (baseSegments.length > 1)
          baseSegments.pop();
        else
          baseSegments = [""];
      } else if (value === ".") {} else
        baseSegments.push(value);
    }
  }
  if (baseSegments.length > 1) {
    if (last(baseSegments) === "") {
      if (trailingSlash === "never")
        baseSegments.pop();
    } else if (trailingSlash === "always")
      baseSegments.push("");
  }
  const joined = baseSegments.join("/");
  const result = (isBase ? cleanPath(joined) : joined) || "/";
  if (key && cache)
    cache.set(key, result);
  return result;
}
function compileDecodeCharMap(pathParamsAllowedCharacters) {
  const charMap = new Map(pathParamsAllowedCharacters.map((char) => [encodeURIComponent(char), char]));
  const regex = new RegExp([...charMap.keys()].join("|").replace(/[.*()]/g, "\\$&"), "g");
  return (encoded) => encoded.replace(regex, (match) => charMap.get(match) ?? match);
}
function isMissingSplat(value) {
  return value == null || value === "";
}
function encodeParam(key, value, decoder) {
  if (typeof value !== "string")
    return "" + (value ?? undefined);
  const splat = key === "_splat";
  if (splat && (!value || /^[a-zA-Z0-9\-._~!/]*$/.test(value)))
    return value;
  let encoded = encodeURIComponent(value);
  if (splat)
    encoded = encoded.replaceAll("%2F", "/");
  return decoder ? decoder(encoded) : encoded;
}
function interpolatePath(path, segments, params, decoder, usedParams) {
  const trailingSlash = path.endsWith("/") ? "/" : "";
  let joined = "";
  for (const part of segments) {
    if (typeof part === "string") {
      joined += part;
      continue;
    }
    const [kind, key, prefix, rawSuffix] = part;
    const splat = kind === 2;
    const suffix = splat && rawSuffix !== undefined ? rawSuffix + trailingSlash : rawSuffix;
    let paramValue = params[key];
    if (kind === 3 && paramValue == null)
      continue;
    if (usedParams) {
      usedParams[key] = paramValue;
      if (splat)
        usedParams["*"] = paramValue;
    }
    if (splat && isMissingSplat(paramValue)) {
      if (prefix === "/" && !suffix)
        continue;
      paramValue = "";
    }
    joined += prefix + encodeParam(key, paramValue, decoder) + (suffix || "");
  }
  return joined + trailingSlash || "/";
}

// examples/tanstack-router/node_modules/@tanstack/router-core/dist/esm/sieve-cache.js
function createSieveCache(max) {
  const cache = /* @__PURE__ */ new Map;
  let hand;
  let newest;
  return {
    get(key) {
      const entry = cache.get(key);
      if (!entry)
        return;
      entry.visited = true;
      return entry.value;
    },
    set(key, value) {
      const existing = cache.get(key);
      if (existing) {
        existing.value = value;
        return;
      }
      if (cache.size >= max) {
        let node = hand?.next().value;
        while (!node || node.visited) {
          if (node)
            node.visited = false;
          else
            hand = cache.values();
          node = hand.next().value;
        }
        if (node === newest)
          hand = undefined;
        cache.delete(node.key);
      }
      const entry = {
        key,
        value,
        visited: false
      };
      newest = entry;
      cache.set(key, entry);
    },
    clear() {
      cache.clear();
      hand = undefined;
      newest = undefined;
    }
  };
}

// examples/tanstack-router/node_modules/@tanstack/router-core/dist/esm/new-process-route-tree.js
var SEGMENT_TYPE_INDEX = 4;
var SEGMENT_TYPE_PATHLESS = 5;
function getParamNames(data) {
  const cached = data.names;
  if (cached)
    return cached;
  const keys = [];
  for (const segment of data)
    if (typeof segment !== "string")
      keys.push(segment[1]);
  return data.names = keys;
}
function parseSegment(path, start, end) {
  const part = path.slice(start, end);
  if (part.charCodeAt(0) === 36)
    return part.length === 1 ? [
      2,
      "_splat",
      "",
      undefined
    ] : [
      1,
      part.slice(1),
      "",
      ""
    ];
  const open = part.indexOf("{");
  if (open >= 0) {
    const close = part.indexOf("}", open);
    const optional = part.charCodeAt(open + 1) === 45;
    const nameStart = open + (optional ? 3 : 2);
    if (close >= 0 && part.charCodeAt(nameStart - 1) === 36 && (!optional || nameStart < close)) {
      const key = part.slice(nameStart, close);
      return [
        optional ? 3 : key ? 1 : 2,
        key || "_splat",
        part.slice(0, open),
        path.slice(start + close + 1, key ? end : path.length)
      ];
    }
  }
  return part;
}
function parseSegments(defaultCaseSensitive, route, start, node, dynamicListsToSort, parentInterpolation) {
  let cursor = start;
  const path = route.fullPath ?? route.from;
  const options = route.options;
  const length = path.length;
  const literalEnd = path.endsWith("/") ? length - 1 : length;
  const caseSensitive = options?.caseSensitive ?? defaultCaseSensitive;
  const parseParams = options?.params?.parse ?? options?.parseParams;
  let interpolation;
  let literalStart = parentInterpolation ? start - 1 : 0;
  if (!node || path.includes("$")) {
    interpolation = parentInterpolation?.slice() ?? [];
    const tail = last(interpolation);
    if (tail && typeof tail !== "string" && tail[0] === 2) {
      interpolation[interpolation.length - 1] = [
        tail[0],
        tail[1],
        tail[2],
        tail[3] === undefined ? undefined : tail[3] + path.substring(start - (path[start - 2] === "/" ? 2 : 1), literalEnd)
      ];
      literalStart = length;
    }
  }
  while (cursor < length) {
    const start = cursor;
    const next = path.indexOf("/", start);
    let end = next === -1 ? length : next;
    const segment = parseSegment(path, start, end);
    cursor = end + 1;
    let nextNode;
    if (typeof segment === "string") {
      if (!node)
        continue;
      let name = segment;
      let staticChildren;
      if (caseSensitive)
        staticChildren = node.static ??= /* @__PURE__ */ new Map;
      else {
        name = segment.toLowerCase();
        staticChildren = node.staticInsensitive ??= /* @__PURE__ */ new Map;
      }
      const existingNode = staticChildren.get(name);
      if (existingNode)
        nextNode = existingNode;
      else {
        const next = createSegmentNode(node);
        nextNode = next;
        staticChildren.set(name, next);
      }
    } else {
      const kind = segment[0];
      let prefix = segment[2];
      let suffix = segment[3] ?? "";
      if (kind === 2) {
        end = length;
        cursor = end + 1;
      }
      if (interpolation && literalStart < end) {
        if (literalStart < start - 1)
          interpolation.push(path.slice(literalStart, start - 1));
        segment[2] = "/" + prefix;
        if (kind === 2 && segment[3] !== undefined && literalEnd < length)
          segment[3] = suffix.slice(0, -1);
        interpolation.push(segment);
        literalStart = end;
      }
      if (!node)
        continue;
      const actuallyCaseSensitive = caseSensitive && !!(prefix || suffix);
      if (!caseSensitive) {
        prefix = prefix.toLowerCase();
        suffix = suffix.toLowerCase();
      }
      const siblings = kind === 1 ? node.dynamic ??= [] : kind === 3 ? node.optional ??= [] : node.wildcard ??= [];
      const existingNode = kind !== 2 && !parseParams && siblings.find((s) => !s.parse && s.caseSensitive === actuallyCaseSensitive && s.prefix === prefix && s.suffix === suffix);
      if (existingNode)
        nextNode = existingNode;
      else {
        const next = createSegmentNode(node, kind, actuallyCaseSensitive, prefix, suffix);
        nextNode = next;
        siblings.push(next);
        if (siblings.length === 2)
          dynamicListsToSort?.push(siblings);
      }
    }
    node = nextNode;
  }
  if (interpolation && literalStart < literalEnd)
    interpolation.push(path.slice(literalStart, literalEnd));
  const segmentData = interpolation?.slice();
  if (!node)
    return segmentData;
  if (parseParams && route.children && !route.isRoot && route.id && route.id.charCodeAt(route.id.lastIndexOf("/") + 1) === 95) {
    const pathlessNode = createSegmentNode(node, SEGMENT_TYPE_PATHLESS);
    (node.pathless ??= []).push(pathlessNode);
    node = pathlessNode;
  }
  const isLeaf = (route.path || !route.children) && !route.isRoot;
  if (isLeaf && literalEnd < length) {
    const indexNode = createSegmentNode(node, SEGMENT_TYPE_INDEX);
    node.index = indexNode;
    node = indexNode;
  }
  node.parse = parseParams ?? null;
  node.priority = options?.params?.priority ?? 0;
  if (!node.route) {
    node.data = segmentData;
    if (isLeaf)
      node.route = route;
  }
  return [
    node,
    cursor,
    segmentData
  ];
}
function sortDynamic(a, b) {
  if (a.parse && !b.parse)
    return -1;
  if (!a.parse && b.parse)
    return 1;
  if (a.parse && b.parse && (a.priority || b.priority))
    return b.priority - a.priority;
  if (a.prefix && b.prefix && a.prefix !== b.prefix) {
    if (a.prefix.startsWith(b.prefix))
      return -1;
    if (b.prefix.startsWith(a.prefix))
      return 1;
  }
  if (a.suffix && b.suffix && a.suffix !== b.suffix) {
    if (a.suffix.endsWith(b.suffix))
      return -1;
    if (b.suffix.endsWith(a.suffix))
      return 1;
  }
  if (a.prefix && !b.prefix)
    return -1;
  if (!a.prefix && b.prefix)
    return 1;
  if (a.suffix && !b.suffix)
    return -1;
  if (!a.suffix && b.suffix)
    return 1;
  if (a.caseSensitive && !b.caseSensitive)
    return -1;
  if (!a.caseSensitive && b.caseSensitive)
    return 1;
  return 0;
}
function createSegmentNode(parent, kind = 0, caseSensitive, prefix, suffix) {
  return {
    kind,
    depth: parent ? parent.depth + 1 : 0,
    pathless: null,
    index: null,
    static: null,
    staticInsensitive: null,
    dynamic: null,
    optional: null,
    wildcard: null,
    route: null,
    data: undefined,
    parent,
    parse: null,
    priority: 0,
    caseSensitive,
    prefix,
    suffix
  };
}
function processRouteMasks(routeList, processedTree) {
  const segmentTree = createSegmentNode();
  const dynamicListsToSort = [];
  function visit(route, start, parentNode, parentInterpolation) {
    const [node, cursor, segments] = parseSegments(false, route, start, parentNode, dynamicListsToSort, parentInterpolation);
    if (route.children)
      for (const child of route.children)
        visit(child, cursor, node, segments);
  }
  for (const route of routeList)
    visit(route, 1, segmentTree);
  for (const nodes of dynamicListsToSort)
    nodes.sort(sortDynamic);
  processedTree.masksTree = segmentTree;
  processedTree.flatCache = createSieveCache(1000);
}
function findFlatMatch(path, processedTree) {
  path ||= "/";
  const cached = processedTree.flatCache.get(path);
  if (cached !== undefined)
    return cached;
  const result = findMatch(path, processedTree.masksTree);
  processedTree.flatCache.set(path, result);
  return result;
}
function findSingleMatch(from, caseSensitive, fuzzy, path, processedTree) {
  from ||= "/";
  path ||= "/";
  const key = caseSensitive ? `case\x00${from}` : from;
  let tree = processedTree.singleCache.get(key);
  if (!tree) {
    tree = createSegmentNode();
    parseSegments(caseSensitive, { from }, 1, tree);
    processedTree.singleCache.set(key, tree);
  }
  return findMatch(path, tree, fuzzy);
}
function findRouteMatch(path, processedTree, fuzzy = false) {
  const key = fuzzy ? path : `nofuzz\x00${path}`;
  const cached = processedTree.matchCache.get(key);
  if (cached !== undefined)
    return cached;
  path ||= "/";
  let result;
  try {
    result = findMatch(path, processedTree.segmentTree, fuzzy);
  } catch (err) {
    if (err instanceof URIError)
      result = null;
    else
      throw err;
  }
  if (result)
    result.branch = buildRouteBranch(result.route);
  processedTree.matchCache.set(key, result);
  return result;
}
function processRouteTree(routeTree, caseSensitive = false) {
  const segmentTree = createSegmentNode();
  const dynamicListsToSort = [];
  const routesById = {};
  const routesByPath = {};
  let index = 0;
  function visit(route, start, parentNode, parentInterpolation) {
    route.init(index);
    if (route.id in routesById) {
      if (false)
        ;
      invariant();
    }
    routesById[route.id] = route;
    if (index !== 0 && route.path) {
      const trimmedFullPath = trimPathRight(route.fullPath);
      if (!routesByPath[trimmedFullPath] || route.fullPath.endsWith("/"))
        routesByPath[trimmedFullPath] = route;
    }
    index++;
    const [node, cursor, segments] = parseSegments(caseSensitive, route, start, parentNode, dynamicListsToSort, parentInterpolation);
    route._interpolation = segments;
    if (route.children)
      for (const child of route.children)
        visit(child, cursor, node, segments);
  }
  visit(routeTree, 1, segmentTree);
  for (const nodes of dynamicListsToSort)
    nodes.sort(sortDynamic);
  return {
    processedTree: {
      segmentTree,
      singleCache: createSieveCache(1000),
      matchCache: createSieveCache(1000),
      flatCache: null,
      masksTree: null
    },
    routesById,
    routesByPath
  };
}
function findMatch(path, segmentTree, fuzzy = false) {
  const parts = path.split("/");
  const leaf = getNodeMatch(path, parts, segmentTree, fuzzy);
  if (!leaf)
    return null;
  const [rawParams] = extractParams(path, parts, leaf);
  return {
    route: leaf.node.route,
    rawParams
  };
}
function extractParams(path, parts, leaf) {
  const list = buildBranch(leaf.node);
  const names = leaf.node.data && getParamNames(leaf.node.data);
  const rawParams = Object.create(null);
  let partIndex = leaf.extract?.part ?? 0;
  let nodeIndex = leaf.extract?.node ?? 0;
  let pathIndex = leaf.extract?.path ?? 0;
  let paramIndex = leaf.extract?.param ?? 0;
  for (;nodeIndex < list.length; partIndex++, nodeIndex++, pathIndex++) {
    const node = list[nodeIndex];
    if (node.kind === SEGMENT_TYPE_INDEX)
      break;
    if (node.kind === SEGMENT_TYPE_PATHLESS) {
      partIndex--;
      pathIndex--;
      continue;
    }
    const part = parts[partIndex];
    const currentPathIndex = pathIndex;
    if (part)
      pathIndex += part.length;
    if (node.kind === 1 || node.kind === 3) {
      const name = names[paramIndex++];
      if (node.kind === 3 && leaf.skipped & 1 << nodeIndex) {
        partIndex--;
        pathIndex = currentPathIndex - 1;
        continue;
      }
      const value = node.suffix || node.prefix ? part.substring(node.prefix.length, part.length - node.suffix.length) : part;
      if (value || node.kind === 1)
        rawParams[name] = decodeURIComponent(value);
    } else if (node.kind === 2) {
      const n = node;
      const value = path.substring(currentPathIndex + n.prefix.length, path.length - n.suffix.length);
      const splat = decodeURIComponent(value);
      rawParams["*"] = splat;
      rawParams._splat = splat;
      break;
    }
  }
  if (leaf.rawParams)
    Object.assign(rawParams, leaf.rawParams);
  return [rawParams, {
    part: partIndex,
    node: nodeIndex,
    path: pathIndex,
    param: paramIndex
  }];
}
function buildRouteBranch(route) {
  const list = [route];
  while (route.parentRoute) {
    route = route.parentRoute;
    list.push(route);
  }
  list.reverse();
  return list;
}
function buildBranch(node) {
  const list = Array(node.depth + 1);
  do {
    list[node.depth] = node;
    node = node.parent;
  } while (node);
  return list;
}
function getNodeMatch(path, parts, segmentTree, fuzzy) {
  if (path === "/" && segmentTree.index)
    return {
      node: segmentTree.index,
      skipped: 0
    };
  const trailingSlash = !last(parts);
  const pathIsIndex = trailingSlash && path !== "/";
  const partsLength = parts.length - (trailingSlash ? 1 : 0);
  const stack = [{
    node: segmentTree,
    index: 1,
    skipped: 0,
    statics: 0,
    dynamics: 0,
    optionals: 0
  }];
  let bestFuzzy = null;
  let bestMatch = null;
  while (stack.length) {
    const frame = stack.pop();
    const { node, index, skipped, statics, dynamics, optionals } = frame;
    let { extract, rawParams } = frame;
    if (node.kind === 2 && node.route && !isFrameMoreSpecific(bestMatch, frame))
      continue;
    if (node.parse) {
      if (!validateParseParams(path, parts, frame))
        continue;
      rawParams = frame.rawParams;
      extract = frame.extract;
    }
    if (fuzzy && node.route && node.kind !== SEGMENT_TYPE_INDEX && isFrameMoreSpecific(bestFuzzy, frame))
      bestFuzzy = frame;
    const isBeyondPath = index === partsLength;
    if (isBeyondPath) {
      if (node.route && (!pathIsIndex || node.kind === SEGMENT_TYPE_INDEX || node.kind === 2) && isFrameMoreSpecific(bestMatch, frame))
        bestMatch = frame;
      if (!node.optional && !node.wildcard && !node.index && !node.pathless)
        continue;
    }
    const part = isBeyondPath ? undefined : parts[index];
    let lowerPart;
    if (isBeyondPath && node.index) {
      const indexFrame = {
        node: node.index,
        index,
        skipped,
        statics,
        dynamics,
        optionals,
        extract,
        rawParams
      };
      let indexValid = true;
      if (node.index.parse) {
        if (!validateParseParams(path, parts, indexFrame))
          indexValid = false;
      }
      if (indexValid) {
        if (!dynamics && !optionals && !skipped && isPerfectStaticMatch(statics, partsLength))
          return indexFrame;
        if (isFrameMoreSpecific(bestMatch, indexFrame))
          bestMatch = indexFrame;
      }
    }
    if (node.wildcard)
      for (let i = node.wildcard.length - 1;i >= 0; i--) {
        const segment = node.wildcard[i];
        const { prefix, suffix } = segment;
        if (prefix) {
          if (isBeyondPath)
            continue;
          if (!(segment.caseSensitive ? part : lowerPart ??= part.toLowerCase()).startsWith(prefix))
            continue;
        }
        if (suffix) {
          if (isBeyondPath)
            continue;
          const end = parts.slice(index).join("/");
          const suffixPart = end.slice(-suffix.length);
          if ((segment.caseSensitive ? suffixPart : suffixPart.toLowerCase()) !== suffix || end.length - suffix.length < prefix.length)
            continue;
        }
        stack.push({
          node: segment,
          index: partsLength,
          skipped,
          statics,
          dynamics,
          optionals,
          extract,
          rawParams
        });
      }
    if (node.optional) {
      const nextSkipped = skipped | 1 << node.depth + 1;
      for (let i = node.optional.length - 1;i >= 0; i--) {
        const segment = node.optional[i];
        stack.push({
          node: segment,
          index,
          skipped: nextSkipped,
          statics,
          dynamics,
          optionals,
          extract,
          rawParams
        });
      }
      if (!isBeyondPath)
        for (let i = node.optional.length - 1;i >= 0; i--) {
          const segment = node.optional[i];
          const { prefix, suffix } = segment;
          if (prefix || suffix) {
            const casePart = segment.caseSensitive ? part : lowerPart ??= part.toLowerCase();
            if (prefix && !casePart.startsWith(prefix))
              continue;
            if (suffix && casePart.indexOf(suffix, casePart.length - suffix.length) < prefix.length)
              continue;
          }
          stack.push({
            node: segment,
            index: index + 1,
            skipped,
            statics,
            dynamics,
            optionals: optionals + segmentScore(partsLength, index),
            extract,
            rawParams
          });
        }
    }
    if (!isBeyondPath && node.dynamic && part)
      for (let i = node.dynamic.length - 1;i >= 0; i--) {
        const segment = node.dynamic[i];
        const { prefix, suffix } = segment;
        if (prefix || suffix) {
          const casePart = segment.caseSensitive ? part : lowerPart ??= part.toLowerCase();
          if (prefix && !casePart.startsWith(prefix))
            continue;
          if (suffix && casePart.indexOf(suffix, casePart.length - suffix.length) < prefix.length)
            continue;
        }
        stack.push({
          node: segment,
          index: index + 1,
          skipped,
          statics,
          dynamics: dynamics + segmentScore(partsLength, index),
          optionals,
          extract,
          rawParams
        });
      }
    if (!isBeyondPath && node.staticInsensitive) {
      const match = node.staticInsensitive.get(lowerPart ??= part.toLowerCase());
      if (match)
        stack.push({
          node: match,
          index: index + 1,
          skipped,
          statics: statics + segmentScore(partsLength, index),
          dynamics,
          optionals,
          extract,
          rawParams
        });
    }
    if (!isBeyondPath && node.static) {
      const match = node.static.get(part);
      if (match)
        stack.push({
          node: match,
          index: index + 1,
          skipped,
          statics: statics + segmentScore(partsLength, index),
          dynamics,
          optionals,
          extract,
          rawParams
        });
    }
    if (node.pathless)
      for (let i = node.pathless.length - 1;i >= 0; i--) {
        const segment = node.pathless[i];
        stack.push({
          node: segment,
          index,
          skipped,
          statics,
          dynamics,
          optionals,
          extract,
          rawParams
        });
      }
  }
  if (bestMatch)
    return bestMatch;
  if (fuzzy && bestFuzzy) {
    let sliceIndex = bestFuzzy.index;
    for (let i = 0;i < bestFuzzy.index; i++)
      sliceIndex += parts[i].length;
    const splat = sliceIndex === path.length ? "/" : path.slice(sliceIndex);
    bestFuzzy.rawParams ??= Object.create(null);
    bestFuzzy.rawParams["**"] = decodeURIComponent(splat);
    return bestFuzzy;
  }
  return null;
}
function segmentScore(partsLength, index) {
  return 2 ** (partsLength - index - 1);
}
function isPerfectStaticMatch(statics, partsLength) {
  return statics === 2 ** (partsLength - 1) - 1;
}
function validateParseParams(path, parts, frame) {
  let rawParams;
  let state;
  try {
    [rawParams, state] = extractParams(path, parts, frame);
  } catch {
    return null;
  }
  frame.rawParams = rawParams;
  frame.extract = state;
  if (!frame.node.parse)
    return true;
  try {
    if (frame.node.parse(rawParams) === false)
      return null;
  } catch {}
  return true;
}
function isFrameMoreSpecific(prev, next) {
  if (!prev)
    return true;
  return next.statics > prev.statics || next.statics === prev.statics && (next.dynamics > prev.dynamics || next.dynamics === prev.dynamics && (next.optionals > prev.optionals || next.optionals === prev.optionals && ((next.node.kind === SEGMENT_TYPE_INDEX) > (prev.node.kind === SEGMENT_TYPE_INDEX) || next.node.kind === SEGMENT_TYPE_INDEX === (prev.node.kind === SEGMENT_TYPE_INDEX) && next.node.depth > prev.node.depth)));
}

// examples/tanstack-router/node_modules/@tanstack/router-core/dist/esm/scroll-restoration.js
function getSafeSessionStorage() {
  try {
    return sessionStorage;
  } catch {
    return;
  }
}
var storageKey = "tsr-scroll-restoration-v1_3";
var safeSessionStorage = getSafeSessionStorage();
function createScrollRestorationCache() {
  try {
    return JSON.parse(safeSessionStorage?.getItem("tsr-scroll-restoration-v1_3") || "{}");
  } catch {
    return {};
  }
}
var scrollRestorationCache = /* @__PURE__ */ createScrollRestorationCache();
var scrollRestorationIdAttribute = "data-scroll-restoration-id";
var defaultGetScrollRestorationKey = (location) => {
  return location.state.__TSR_key || location.href;
};
function getScrollRestorationSelector(element) {
  const attrId = element.getAttribute(scrollRestorationIdAttribute);
  if (attrId)
    return `[${scrollRestorationIdAttribute}="${attrId}"]`;
  let selector = "";
  let el = element;
  let parent;
  while (parent = el.parentNode) {
    let index = 1;
    let sibling = el;
    while (sibling = sibling.previousElementSibling)
      index++;
    const part = `${el.localName}:nth-child(${index})`;
    selector = selector ? `${part} > ${selector}` : part;
    el = parent;
  }
  return selector;
}
var ignoreScroll = false;
var windowScrollTarget = "window";
function getElement(selector) {
  try {
    return typeof selector === "function" ? selector() : document.querySelector(selector);
  } catch {}
}
function getScrollToTopElements(scrollToTopSelectors) {
  const elements = /* @__PURE__ */ new Set;
  for (const selector of scrollToTopSelectors) {
    if (selector === windowScrollTarget)
      continue;
    const element = getElement(selector);
    if (element)
      elements.add(element);
  }
  return elements;
}
function setupScrollRestoration(router, force) {
  const shouldSetupScrollRestoration = force ?? router.options.scrollRestoration;
  const scroll = router._scroll;
  if (shouldSetupScrollRestoration)
    scroll.e = true;
  if (isServer ?? router.isServer)
    return;
  const getKey = router.options.getScrollRestorationKey || defaultGetScrollRestorationKey;
  const trackedScrollTargets = /* @__PURE__ */ new Set;
  const snapshotCurrentScrollTargets = (restoreKey) => {
    const keyEntry = scrollRestorationCache[restoreKey] ||= {};
    for (const target of trackedScrollTargets)
      if (target === document)
        keyEntry[windowScrollTarget] = {
          scrollX,
          scrollY
        };
      else if (target.isConnected)
        keyEntry[getScrollRestorationSelector(target)] = {
          scrollX: target.scrollLeft,
          scrollY: target.scrollTop
        };
  };
  if (shouldSetupScrollRestoration && !scroll.s) {
    scroll.s = true;
    ignoreScroll = false;
    history.scrollRestoration = "manual";
    document.addEventListener("scroll", (event) => {
      if (ignoreScroll)
        return;
      trackedScrollTargets.add(event.target);
    }, true);
    router.subscribe("onBeforeLoad", (event) => {
      if (event.fromLocation)
        snapshotCurrentScrollTargets(getKey(event.fromLocation));
      trackedScrollTargets.clear();
    });
    addEventListener("pagehide", () => {
      history.scrollRestoration = "auto";
      snapshotCurrentScrollTargets(getKey(router.stores.resolvedLocation.get() ?? router.stores.location.get()));
      try {
        safeSessionStorage?.setItem(storageKey, JSON.stringify(scrollRestorationCache));
      } catch {
        if (false)
          ;
      }
    });
    addEventListener("pageshow", (event) => {
      if (event.persisted)
        history.scrollRestoration = "manual";
    });
  }
  if (scroll.r)
    return;
  scroll.r = true;
  router.subscribe("onRendered", (event) => {
    const behavior = router.options.scrollRestorationBehavior;
    const scrollToTopSelectors = router.options.scrollToTopSelectors;
    const shouldResetScroll = scroll.n;
    const hashNavigation = scroll.h;
    let scrollToTopElements;
    trackedScrollTargets.clear();
    scroll.n = true;
    scroll.h = false;
    if (typeof router.options.scrollRestoration === "function" && !router.options.scrollRestoration({ location: router.latestLocation }))
      return;
    const cacheKey = getKey(event.toLocation);
    const fromCacheKey = event.fromLocation && getKey(event.fromLocation);
    if (scroll.e && fromCacheKey && fromCacheKey !== cacheKey) {
      const fromElementEntries = scrollRestorationCache[fromCacheKey];
      if (fromElementEntries) {
        let toElementEntries = scrollRestorationCache[cacheKey];
        for (const elementSelector in fromElementEntries) {
          if (elementSelector === windowScrollTarget) {
            if (shouldResetScroll)
              continue;
          } else {
            const element = getElement(elementSelector);
            if (!element)
              continue;
            if (shouldResetScroll && scrollToTopSelectors) {
              scrollToTopElements ??= getScrollToTopElements(scrollToTopSelectors);
              if (scrollToTopElements.has(element))
                continue;
            }
          }
          if (!toElementEntries)
            toElementEntries = scrollRestorationCache[cacheKey] = {};
          toElementEntries[elementSelector] ??= fromElementEntries[elementSelector];
        }
      }
    }
    ignoreScroll = true;
    try {
      const hash = event.toLocation.hash;
      const hashScrollIntoViewOptions = event.toLocation.state.__hashScrollIntoViewOptions ?? true;
      let windowRestored = false;
      if (shouldResetScroll) {
        if (!hash && scrollToTopSelectors)
          scrollToTopElements ??= getScrollToTopElements(scrollToTopSelectors);
        const skipWindowRestore = hash && hashScrollIntoViewOptions && hashNavigation;
        const elementEntries = scroll.e ? scrollRestorationCache[cacheKey] : undefined;
        if (elementEntries)
          for (const elementSelector in elementEntries) {
            const { scrollX: scrollX2, scrollY: scrollY2 } = elementEntries[elementSelector];
            if (elementSelector === windowScrollTarget) {
              if (skipWindowRestore)
                continue;
              scrollTo({
                top: scrollY2,
                left: scrollX2,
                behavior
              });
              windowRestored = true;
            } else {
              const element = getElement(elementSelector);
              if (element) {
                element.scrollLeft = scrollX2;
                element.scrollTop = scrollY2;
                scrollToTopElements?.delete(element);
              }
            }
          }
        if (!hash) {
          const scrollOptions = {
            top: 0,
            left: 0,
            behavior
          };
          if (!windowRestored)
            scrollTo(scrollOptions);
          if (scrollToTopElements)
            for (const element of scrollToTopElements)
              element.scrollTo(scrollOptions);
        }
      }
      if (!windowRestored && hash && hashScrollIntoViewOptions)
        document.getElementById(hash)?.scrollIntoView(hashScrollIntoViewOptions);
    } finally {
      ignoreScroll = false;
    }
  });
}

// examples/tanstack-router/node_modules/@tanstack/router-core/dist/esm/qss.js
function encode(obj, stringify = String) {
  let result;
  for (const key in obj) {
    const val = obj[key];
    if (val !== undefined)
      (result ||= new URLSearchParams).set(key, stringify(val));
  }
  return result ? result.toString() : "";
}
function toValue(str) {
  if (!str)
    return "";
  if (str === "false")
    return false;
  if (str === "true")
    return true;
  return +str * 0 === 0 && +str + "" === str ? +str : str;
}
function decode(str) {
  const searchParams = new URLSearchParams(str);
  const result = Object.create(null);
  for (const [key, value] of searchParams.entries()) {
    const previousValue = result[key];
    if (previousValue == null)
      result[key] = toValue(value);
    else if (Array.isArray(previousValue))
      previousValue.push(toValue(value));
    else
      result[key] = [previousValue, toValue(value)];
  }
  return result;
}

// examples/tanstack-router/node_modules/@tanstack/router-core/dist/esm/searchParams.js
var jsonStart = /^(?:\s|["[{\d-]|fa|nu|tr)/;
var defaultParseSearch = parseSearchWith(JSON.parse);
var defaultStringifySearch = stringifySearchWith(JSON.stringify, JSON.parse);
function parseSearchWith(parser) {
  const isJsonParser = parser === JSON.parse;
  return (searchStr) => {
    if (searchStr[0] === "?")
      searchStr = searchStr.slice(1);
    const query = decode(searchStr);
    for (const key in query) {
      const value = query[key];
      if (typeof value === "string") {
        if (isJsonParser && !jsonStart.test(value))
          continue;
        try {
          query[key] = parser(value);
        } catch (_err) {}
      }
    }
    return query;
  };
}
function stringifySearchWith(stringify, parser) {
  const isJsonParser = parser === JSON.parse;
  function stringifyValue(val) {
    if (val && typeof val === "object")
      try {
        return stringify(val);
      } catch (_err) {}
    else if (parser && typeof val === "string") {
      if (isJsonParser && !jsonStart.test(val))
        return val;
      try {
        parser(val);
        return stringify(val);
      } catch (_err) {}
    }
    return val;
  }
  return (search) => {
    const searchStr = encode(search, stringifyValue);
    return searchStr ? `?${searchStr}` : "";
  };
}

// examples/tanstack-router/node_modules/@tanstack/router-core/dist/esm/rewrite.js
function rewriteBasepath(basepath, caseSensitive, rewrite) {
  const trimmedBasepath = trimPath(basepath);
  const normalizedBasepath = `/${trimmedBasepath}`;
  const checkBasepath = caseSensitive ? normalizedBasepath : normalizedBasepath.toLowerCase();
  const checkBasepathWithSlash = `${checkBasepath}/`;
  const basepathRewrite = {
    input: ({ url }) => {
      const pathname = caseSensitive ? url.pathname : url.pathname.toLowerCase();
      if (pathname === checkBasepath)
        url.pathname = "/";
      else if (pathname.startsWith(checkBasepathWithSlash))
        url.pathname = url.pathname.slice(normalizedBasepath.length);
      return url;
    },
    output: ({ url }) => {
      url.pathname = cleanPath(`/${trimmedBasepath}${url.pathname}`);
      return url;
    }
  };
  return rewrite ? {
    input: ({ url }) => executeRewriteInput(rewrite, basepathRewrite.input({ url })),
    output: ({ url }) => basepathRewrite.output({ url: executeRewriteOutput(rewrite, url) })
  } : basepathRewrite;
}
function executeRewriteInput(rewrite, url) {
  const res = rewrite?.input?.({ url });
  if (res) {
    if (typeof res === "string")
      return new URL(res);
    else if (res instanceof URL)
      return res;
  }
  return url;
}
function executeRewriteOutput(rewrite, url) {
  const res = rewrite?.output?.({ url });
  if (res) {
    if (typeof res === "string")
      return new URL(res);
    else if (res instanceof URL)
      return res;
  }
  return url;
}

// examples/tanstack-router/node_modules/@tanstack/router-core/dist/esm/stores.js
function createNonReactiveMutableStore(initialValue) {
  let value = initialValue;
  return {
    get() {
      return value;
    },
    set(nextOrUpdater) {
      value = functionalUpdate(nextOrUpdater, value);
    }
  };
}
function createNonReactiveReadonlyStore(read) {
  return { get() {
    return read();
  } };
}
function createRouterStores(initialLocation, config) {
  const { createMutableStore, createReadonlyStore, batch } = config;
  const byRoute = /* @__PURE__ */ new Map;
  const status = createMutableStore("idle");
  const location = createMutableStore(initialLocation);
  const resolvedLocation = createMutableStore(undefined);
  const ids = createMutableStore([]);
  const matches = createReadonlyStore(() => ids.get().map((id) => byRoute.get(id).get()));
  const __store = createReadonlyStore(() => ({
    status: status.get(),
    isLoading: status.get() === "pending",
    matches: matches.get(),
    location: location.get(),
    resolvedLocation: resolvedLocation.get()
  }));
  function getMatchStore(routeId) {
    let matchStore = byRoute.get(routeId);
    if (!matchStore) {
      matchStore = createMutableStore(undefined);
      byRoute.set(routeId, matchStore);
    }
    return matchStore;
  }
  const store = {
    status,
    location,
    resolvedLocation,
    ids,
    matches,
    byRoute,
    __store,
    getMatchStore,
    setMatches
  };
  function setMatches(nextMatches) {
    const previousIds = ids.get();
    const nextIds = nextMatches.map((match) => match.routeId);
    batch(() => {
      if (!arraysEqual(previousIds, nextIds))
        ids.set(nextIds);
      for (const id of previousIds)
        if (!nextIds.includes(id))
          byRoute.get(id).set(() => {
            return;
          });
      for (const nextMatch of nextMatches) {
        const matchStore = getMatchStore(nextMatch.routeId);
        if (matchStore.get() !== nextMatch)
          matchStore.set(nextMatch);
      }
    });
  }
  return store;
}

// examples/tanstack-router/node_modules/@tanstack/history/dist/esm/index.js
var stateIndexKey = "__TSR_index";
var popStateEvent = "popstate";
var beforeUnloadEvent = "beforeunload";
var protocolRelativePrefix = /^[\x00-\x20]*(?:[\\/][\t\n\r]*){2,}/;
function normalizeProtocolRelative(url) {
  const match = protocolRelativePrefix.exec(url);
  return match ? "/" + url.slice(match[0].length) : url;
}
function normalizeHref(href) {
  if (/[\x00-\x1f\x7f]/.test(href))
    href = href.replace(/[\x00-\x1f\x7f]/g, (character) => `	
\r`.includes(character) ? "" : encodeURIComponent(character));
  return normalizeProtocolRelative(href);
}
function createHistory(opts) {
  let location = opts.getLocation();
  const subscribers = /* @__PURE__ */ new Set;
  const notify = (action) => {
    location = opts.getLocation();
    subscribers.forEach((subscriber) => subscriber({
      location,
      action
    }));
  };
  const handleIndexChange = (action) => {
    if (opts.notifyOnIndexChange ?? true)
      notify(action);
    else
      location = opts.getLocation();
  };
  const tryNavigation = async (args) => {
    const blockers = args.navigateOpts?.ignoreBlocker ? undefined : opts.getBlockers?.();
    if (typeof document !== "undefined" && blockers?.length && (args.type === "PUSH" || args.type === "REPLACE"))
      for (const blocker of blockers) {
        const nextLocation = parseHref(args.path, args.state);
        if (await blocker.blockerFn({
          currentLocation: location,
          nextLocation,
          action: args.type
        })) {
          opts.onBlocked?.();
          return;
        }
      }
    args.task();
  };
  return {
    get location() {
      return location;
    },
    get length() {
      return opts.getLength();
    },
    subscribers,
    subscribe: (cb) => {
      subscribers.add(cb);
      return () => {
        subscribers.delete(cb);
      };
    },
    push: (path, state, navigateOpts) => {
      const currentIndex = location.state[stateIndexKey];
      state = assignKeyAndIndex(currentIndex + 1, state);
      tryNavigation({
        task: () => {
          opts.pushState(path, state);
          notify({ type: "PUSH" });
        },
        navigateOpts,
        type: "PUSH",
        path,
        state
      });
    },
    replace: (path, state, navigateOpts) => {
      const currentIndex = location.state[stateIndexKey];
      state = assignKeyAndIndex(currentIndex, state);
      tryNavigation({
        task: () => {
          opts.replaceState(path, state);
          notify({ type: "REPLACE" });
        },
        navigateOpts,
        type: "REPLACE",
        path,
        state
      });
    },
    go: (index, navigateOpts) => {
      tryNavigation({
        task: () => {
          opts.go(index, navigateOpts?.ignoreBlocker ?? false);
          handleIndexChange({
            type: "GO",
            index
          });
        },
        navigateOpts,
        type: "GO"
      });
    },
    back: (navigateOpts) => {
      tryNavigation({
        task: () => {
          opts.back(navigateOpts?.ignoreBlocker ?? false);
          handleIndexChange({ type: "BACK" });
        },
        navigateOpts,
        type: "BACK"
      });
    },
    forward: (navigateOpts) => {
      tryNavigation({
        task: () => {
          opts.forward(navigateOpts?.ignoreBlocker ?? false);
          handleIndexChange({ type: "FORWARD" });
        },
        navigateOpts,
        type: "FORWARD"
      });
    },
    canGoBack: () => location.state[stateIndexKey] !== 0,
    createHref: (str) => opts.createHref(str),
    block: (blocker) => {
      if (!opts.setBlockers)
        return () => {};
      const blockers = opts.getBlockers?.() ?? [];
      opts.setBlockers([...blockers, blocker]);
      return () => {
        const blockers = opts.getBlockers?.() ?? [];
        opts.setBlockers?.(blockers.filter((b) => b !== blocker));
      };
    },
    flush: () => opts.flush?.(),
    destroy: () => opts.destroy?.(),
    notify,
    _getBlockers: () => opts.getBlockers?.() ?? []
  };
}
function assignKeyAndIndex(index, state) {
  const key = createRandomKey();
  return {
    ...state,
    key,
    __TSR_key: key,
    [stateIndexKey]: index
  };
}
function createBrowserHistory(opts) {
  const win = opts?.window ?? (typeof document !== "undefined" ? window : undefined);
  const originalPushState = win.history.pushState;
  const originalReplaceState = win.history.replaceState;
  let blockers = [];
  const _getBlockers = () => blockers;
  const _setBlockers = (newBlockers) => blockers = newBlockers;
  const createHref = (path) => normalizeHref(opts?.createHref ? opts.createHref(path) : path);
  const parseLocation = opts?.parseLocation ?? (() => parseHref(`${win.location.pathname}${win.location.search}${win.location.hash}`, win.history.state));
  if (!win.history.state?.__TSR_key && !win.history.state?.key) {
    const addedKey = createRandomKey();
    win.history.replaceState({
      [stateIndexKey]: 0,
      key: addedKey,
      __TSR_key: addedKey
    }, "");
  }
  let currentLocation = parseLocation();
  let rollbackLocation;
  let nextPopIsGo = false;
  let ignoreNextPop = false;
  let skipBlockerNextPop = false;
  let ignoreNextBeforeUnload = false;
  const getLocation = () => currentLocation;
  let next;
  const flush = () => {
    if (!next)
      return;
    history2._ignoreSubscribers = true;
    (next[2] ? win.history.pushState : win.history.replaceState)(next[1], "", next[0]);
    history2._ignoreSubscribers = false;
    next = undefined;
    rollbackLocation = undefined;
  };
  const queueHistoryAction = (isPush, destHref, state) => {
    const href = opts?.createHref ? createHref(destHref) : undefined;
    const hasPendingAction = !!next;
    if (!hasPendingAction)
      rollbackLocation = currentLocation;
    currentLocation = parseHref(destHref, state);
    next = [
      href ?? currentLocation.href,
      state,
      next?.[2] || isPush
    ];
    if (!hasPendingAction)
      queueMicrotask(() => flush());
  };
  const onPushPop = (type) => {
    currentLocation = parseLocation();
    history2.notify({ type });
  };
  const onPushPopEvent = async () => {
    ignoreNextBeforeUnload = false;
    if (ignoreNextPop) {
      ignoreNextPop = false;
      return;
    }
    const nextLocation = parseLocation();
    const delta = nextLocation.state[stateIndexKey] - currentLocation.state[stateIndexKey];
    const isForward = delta === 1;
    const isBack = delta === -1;
    const isGo = !isForward && !isBack || nextPopIsGo;
    nextPopIsGo = false;
    const action = isGo ? "GO" : isBack ? "BACK" : "FORWARD";
    const notify = isGo ? {
      type: "GO",
      index: delta
    } : { type: isBack ? "BACK" : "FORWARD" };
    if (skipBlockerNextPop)
      skipBlockerNextPop = false;
    else {
      const blockers = _getBlockers();
      if (typeof document !== "undefined" && blockers.length) {
        for (const blocker of blockers)
          if (await blocker.blockerFn({
            currentLocation,
            nextLocation,
            action
          })) {
            ignoreNextPop = true;
            win.history.go(-delta);
            history2.notify(notify);
            return;
          }
      }
    }
    currentLocation = parseLocation();
    history2.notify(notify);
  };
  const onBeforeUnload = (e) => {
    if (ignoreNextBeforeUnload) {
      ignoreNextBeforeUnload = false;
      return;
    }
    let shouldBlock = false;
    const blockers = _getBlockers();
    if (typeof document !== "undefined" && blockers.length)
      for (const blocker of blockers) {
        const shouldHaveBeforeUnload = blocker.enableBeforeUnload ?? true;
        if (shouldHaveBeforeUnload === true) {
          shouldBlock = true;
          break;
        }
        if (typeof shouldHaveBeforeUnload === "function" && shouldHaveBeforeUnload() === true) {
          shouldBlock = true;
          break;
        }
      }
    if (shouldBlock) {
      e.preventDefault();
      return e.returnValue = "";
    }
  };
  const history2 = createHistory({
    getLocation,
    getLength: () => win.history.length,
    pushState: (href, state) => queueHistoryAction(true, href, state),
    replaceState: (href, state) => queueHistoryAction(false, href, state),
    back: (ignoreBlocker) => {
      if (ignoreBlocker) {
        skipBlockerNextPop = true;
        ignoreNextBeforeUnload = true;
      }
      return win.history.back();
    },
    forward: (ignoreBlocker) => {
      if (ignoreBlocker) {
        skipBlockerNextPop = true;
        ignoreNextBeforeUnload = true;
      }
      win.history.forward();
    },
    go: (n, ignoreBlocker) => {
      nextPopIsGo = true;
      if (ignoreBlocker) {
        skipBlockerNextPop = true;
        ignoreNextBeforeUnload = true;
      }
      win.history.go(n);
    },
    createHref,
    flush,
    destroy: () => {
      win.history.pushState = originalPushState;
      win.history.replaceState = originalReplaceState;
      win.removeEventListener(beforeUnloadEvent, onBeforeUnload, { capture: true });
      win.removeEventListener(popStateEvent, onPushPopEvent);
    },
    onBlocked: () => {
      if (rollbackLocation && currentLocation !== rollbackLocation)
        currentLocation = rollbackLocation;
    },
    getBlockers: _getBlockers,
    setBlockers: _setBlockers,
    notifyOnIndexChange: false
  });
  history2._ignoreNextBeforeUnload = (href) => {
    ignoreNextBeforeUnload = false;
    try {
      href = new URL(href, win.document.baseURI).href;
      ignoreNextBeforeUnload = /^https?:/.test(href) && (!href.includes("#") || href.split("#")[0] !== win.location.href.split("#")[0]);
    } catch {}
  };
  win.addEventListener(beforeUnloadEvent, onBeforeUnload, { capture: true });
  win.addEventListener(popStateEvent, onPushPopEvent);
  win.history.pushState = function(...args) {
    const res = originalPushState.apply(win.history, args);
    if (!history2._ignoreSubscribers)
      onPushPop("PUSH");
    return res;
  };
  win.history.replaceState = function(...args) {
    const res = originalReplaceState.apply(win.history, args);
    if (!history2._ignoreSubscribers)
      onPushPop("REPLACE");
    return res;
  };
  return history2;
}
function createMemoryHistory(opts = { initialEntries: ["/"] }) {
  const entries = opts.initialEntries;
  let index = opts.initialIndex ? Math.min(Math.max(opts.initialIndex, 0), entries.length - 1) : entries.length - 1;
  const states = entries.map((_entry, index) => assignKeyAndIndex(index, undefined));
  const getLocation = () => parseHref(entries[index], states[index]);
  let blockers = [];
  const _getBlockers = () => blockers;
  const _setBlockers = (newBlockers) => blockers = newBlockers;
  return createHistory({
    getLocation,
    getLength: () => entries.length,
    pushState: (path, state) => {
      index = index < entries.length - 1 ? index + 1 : entries.length;
      states[index] = state;
      entries[index] = path;
      if (index < entries.length - 1) {
        entries.length = index + 1;
        states.length = index + 1;
      }
    },
    replaceState: (path, state) => {
      states[index] = state;
      entries[index] = path;
    },
    back: () => {
      index = Math.max(index - 1, 0);
    },
    forward: () => {
      index = Math.min(index + 1, entries.length - 1);
    },
    go: (n) => {
      index = Math.min(Math.max(index + n, 0), entries.length - 1);
    },
    createHref: normalizeHref,
    getBlockers: _getBlockers,
    setBlockers: _setBlockers
  });
}
function parseHref(href, state) {
  const sanitizedHref = normalizeHref(href);
  const hashIndex = sanitizedHref.indexOf("#");
  const searchIndex = sanitizedHref.indexOf("?");
  if (!state) {
    const key = createRandomKey();
    state = {
      [stateIndexKey]: 0,
      key,
      __TSR_key: key
    };
  }
  return {
    href: sanitizedHref,
    pathname: sanitizedHref.slice(0, hashIndex > -1 ? searchIndex > -1 ? Math.min(hashIndex, searchIndex) : hashIndex : searchIndex > -1 ? searchIndex : sanitizedHref.length),
    hash: hashIndex > -1 ? sanitizedHref.slice(hashIndex) : "",
    search: searchIndex > -1 ? sanitizedHref.slice(searchIndex, hashIndex === -1 ? undefined : hashIndex) : "",
    state
  };
}
function createRandomKey() {
  return (Math.random() + 1).toString(36).slice(7);
}

// examples/tanstack-router/node_modules/@tanstack/router-core/dist/esm/router.js
function isExternalUrl(url, origin) {
  return url.protocol !== "http:" && url.protocol !== "https:" || url.origin !== origin || !!url.username || !!url.password;
}
function getUrlPath(url) {
  return url.pathname + url.search + url.hash;
}
function routeNeedsLoad(route) {
  return route.options.loader || route.options.beforeLoad || route.lazyFn || route.options.component?.preload || route.options.pendingComponent?.preload;
}
function getLocationChangeInfo(location, resolvedLocation) {
  return {
    fromLocation: resolvedLocation,
    toLocation: location,
    pathChanged: resolvedLocation?.pathname !== location.pathname,
    hrefChanged: resolvedLocation?.href !== location.href,
    hashChanged: resolvedLocation?.hash !== location.hash
  };
}
function _getUserHistoryState({ key: _key, __TSR_key: _tsrKey, __TSR_index: _tsrIndex, __hashScrollIntoViewOptions: _hashScroll, ...state }) {
  return state;
}
function lifecycleEnd(matches) {
  return matches.findIndex((match) => match.status === "error" || match.status === "notFound" || match._notFound) + 1;
}
function runRouteLifecycle(router, previous, matches, previousEnd, nextEnd, owner) {
  if (previousEnd)
    previous = previous.slice(0, previousEnd);
  if (nextEnd)
    matches = matches.slice(0, nextEnd);
  for (const match of previous) {
    if (owner && router._tx !== owner)
      return;
    if (!matches.some((candidate) => candidate.routeId === match.routeId))
      router.routesById[match.routeId].options.onLeave?.(match);
  }
  for (const match of matches) {
    if (owner && router._tx !== owner)
      return;
    router.routesById[match.routeId].options[previous.some((candidate) => candidate.routeId === match.routeId) ? "onStay" : "onEnter"]?.(match);
  }
}
var RouterCore = class {
  constructor(options, getStoreConfig) {
    this.tempLocationKey = `${Math.round(Math.random() * 1e7)}`;
    this._scroll = { n: true };
    this.subscribers = /* @__PURE__ */ new Set;
    this._cache = /* @__PURE__ */ new Map;
    this._committed = [];
    this.startTransition = async (fn) => {
      fn();
      return false;
    };
    this.update = (newOptions) => {
      if (false) {}
      const prevOptions = this.options;
      this.options = {
        ...prevOptions,
        ...newOptions
      };
      this.isServer = this.options.isServer ?? isServer ?? typeof document === "undefined";
      if (!(isServer ?? this.isServer))
        this.staticLocations = /* @__PURE__ */ new WeakMap;
      this.protocolAllowlist = new Set(this.options.protocolAllowlist);
      if (!this.history || this.options.history && this.options.history !== this.history) {
        if (!this.options.history) {
          if (!(isServer ?? this.isServer))
            this.history = createBrowserHistory();
        } else
          this.history = this.options.history;
      }
      this.origin = this.options.origin;
      if (!this.origin) {
        if (!(isServer ?? this.isServer) && window?.origin && window.origin !== "null")
          this.origin = window.origin;
        else
          this.origin = "http://localhost";
      }
      const nextBasepath = this.options.basepath ?? "/";
      const nextRewriteOption = this.options.rewrite;
      const rewriteChanged = this.basepath !== nextBasepath || prevOptions?.rewrite !== nextRewriteOption || prevOptions?.caseSensitive !== this.options.caseSensitive;
      if (rewriteChanged) {
        this.basepath = nextBasepath;
        this.rewrite = nextBasepath !== "/" && trimPath(nextBasepath) ? rewriteBasepath(nextBasepath, this.options.caseSensitive, nextRewriteOption) : nextRewriteOption;
      }
      if (this.history)
        this.updateLatestLocation();
      if (this.options.routeTree !== this.routeTree || (isServer ?? this.isServer) && prevOptions?.caseSensitive !== this.options.caseSensitive) {
        this.routeTree = this.options.routeTree;
        let processRouteTreeResult;
        if ((isServer ?? this.isServer) && globalThis.__TSR_CACHE__ && globalThis.__TSR_CACHE__.routeTree === this.routeTree && globalThis.__TSR_CACHE__.caseSensitive === this.options.caseSensitive)
          processRouteTreeResult = globalThis.__TSR_CACHE__.processRouteTreeResult;
        else {
          processRouteTreeResult = this.buildRouteTree();
          if ((isServer ?? this.isServer) && globalThis.__TSR_CACHE__ === undefined)
            globalThis.__TSR_CACHE__ = {
              routeTree: this.routeTree,
              caseSensitive: this.options.caseSensitive,
              processRouteTreeResult
            };
        }
        this.setRoutes(processRouteTreeResult);
      }
      if (!this.stores) {
        if (this.latestLocation) {
          const config = this.getStoreConfig(this);
          this.batch = config.batch;
          this.stores = createRouterStores(this.latestLocation, config);
          if (!(isServer ?? this.isServer))
            setupScrollRestoration(this);
        }
      } else if (rewriteChanged)
        this.stores.location.set(this.latestLocation);
    };
    this.updateLatestLocation = () => {
      this.latestLocation = this.parseLocation(this.history.location, this.latestLocation);
    };
    this.buildRouteTree = () => {
      const result = processRouteTree(this.routeTree, this.options.caseSensitive);
      if (this.options.routeMasks)
        processRouteMasks(this.options.routeMasks, result.processedTree);
      return {
        ...result,
        resolvePathCache: createSieveCache(1000)
      };
    };
    this.subscribe = (eventType, fn) => {
      const listener = {
        eventType,
        fn
      };
      this.subscribers.add(listener);
      return () => {
        this.subscribers.delete(listener);
      };
    };
    this.emit = (routerEvent) => {
      for (const listener of this.subscribers)
        if (listener.eventType === routerEvent.type)
          try {
            listener.fn(routerEvent);
          } catch (e) {
            console.error(e);
          }
    };
    this.parseLocation = (locationToParse, previousLocation) => {
      const parse = ({ pathname, search, hash, href }, state) => {
        if (!this.rewrite && !/[ \x00-\x1f\x7f\u0080-\uffff]/.test(pathname)) {
          const parsedSearch = this.options.parseSearch(search);
          const searchStr = this.options.stringifySearch(parsedSearch);
          return {
            href: pathname + searchStr + hash,
            publicHref: pathname + searchStr + hash,
            pathname: decodePath(pathname),
            external: false,
            searchStr,
            search: nullReplaceEqualDeep(previousLocation?.search, parsedSearch),
            hash: decodePath(hash.slice(1)),
            state: replaceEqualDeep(previousLocation?.state, state)
          };
        }
        const url = executeRewriteInput(this.rewrite, new URL(href, this.origin));
        const parsedSearch = this.options.parseSearch(url.search);
        const searchStr = this.options.stringifySearch(parsedSearch);
        url.search = searchStr;
        return {
          href: url.href.replace(url.origin, ""),
          publicHref: href,
          pathname: decodePath(normalizeProtocolRelative(url.pathname)),
          external: !!this.rewrite && isExternalUrl(url, this.origin),
          searchStr,
          search: nullReplaceEqualDeep(previousLocation?.search, parsedSearch),
          hash: decodePath(url.hash.slice(1)),
          state: replaceEqualDeep(previousLocation?.state, state)
        };
      };
      const location = parse(locationToParse, locationToParse.state);
      const { __tempLocation, __tempKey } = location.state;
      if (__tempLocation && (!__tempKey || __tempKey === this.tempLocationKey)) {
        const parsedTempLocation = parse(__tempLocation, {
          ...__tempLocation.state,
          __tempLocation: undefined,
          key: location.state.key,
          __TSR_key: location.state.__TSR_key
        });
        parsedTempLocation.maskedLocation = location;
        return parsedTempLocation;
      }
      return location;
    };
    this.matchRoutes = (pathnameOrNext, locationSearchOrOpts, opts) => {
      if (typeof pathnameOrNext === "string")
        return this.matchRoutesInternal({
          pathname: pathnameOrNext,
          search: locationSearchOrOpts
        }, opts);
      return this.matchRoutesInternal(pathnameOrNext, locationSearchOrOpts);
    };
    this.getMatchedRoutes = (pathname) => {
      const rawParams = Object.create(null);
      const match = findRouteMatch(trimPathRight(pathname), this.processedTree, true);
      if (match)
        Object.assign(rawParams, match.rawParams);
      return [
        match?.branch || [this.routesById["__root__"]],
        rawParams,
        match?.route
      ];
    };
    this.buildLocation = (opts) => {
      if (!(isServer ?? this.isServer)) {
        const cached = this.staticLocations.get(opts);
        if (cached)
          return cached;
      }
      let usedCurrent = false;
      const build = (dest = {}) => {
        if (dest.href) {
          const parsed = parseHref(dest.href, {});
          dest = {
            ...dest,
            to: executeRewriteInput(this.rewrite, new URL(parsed.pathname, this.origin)).pathname,
            search: this.options.parseSearch(parsed.search),
            hash: parsed.hash.slice(1)
          };
        }
        const currentLocation = opts._fromLocation || this._pendingLocation || this.latestLocation;
        let lightweight;
        const current = () => {
          usedCurrent = true;
          return currentLocation;
        };
        const currentMatch = () => lightweight ??= this.matchRoutesLightweight(current());
        if (false) {}
        const to = dest.to ? `${dest.to}` : ".";
        const nextTo = resolvePath(to[0] === "/" ? "" : dest.unsafeRelative === "path" ? current().pathname : dest.from ?? currentMatch()[1], to, this.options.trailingSlash, this.resolvePathCache);
        const destRoute = this.routesByPath[trimPathRight(nextTo)];
        const isTemplate = nextTo.includes("$");
        let destRoutes;
        if (destRoute)
          destRoutes = destRoute._branch ??= buildRouteBranch(destRoute);
        else if (isTemplate)
          destRoutes = [];
        else {
          const [matchedRoutes, rawParams, foundRoute] = this.getMatchedRoutes(nextTo);
          destRoutes = matchedRoutes;
          if (this.options.notFoundRoute && (!foundRoute || foundRoute.path !== "/" && rawParams["**"]))
            destRoutes = [...destRoutes, this.options.notFoundRoute];
        }
        const interpolation = isTemplate ? destRoute?._interpolation ?? parseSegments(false, { fullPath: nextTo }, 0) : undefined;
        let nextParams;
        for (const route of destRoutes) {
          const fn = route.options.params?.stringify ?? route.options.stringifyParams;
          if (fn) {
            const fromParams = currentMatch()[3];
            nextParams ??= resolveNextParams(dest.params, fromParams);
            if (!hasKeys(nextParams))
              break;
            if (nextParams === fromParams)
              nextParams = Object.assign(createNull(), nextParams);
            try {
              Object.assign(nextParams, fn(nextParams));
            } catch {}
          }
        }
        nextParams ??= resolveNextParams(dest.params, needsInheritedParams(dest.params, interpolation) ? currentMatch()[3] : EMPTY_RECORD);
        const nextPathname = opts.leaveParams ? nextTo : normalizeProtocolRelative(decodePath(interpolation ? interpolatePath(nextTo, interpolation, nextParams, this.pathParamsDecoder) : nextTo));
        if (false)
          ;
        const middlewares = getSearchMiddlewares(destRoutes, opts._includeValidateSearch);
        const fromSearch = () => {
          let search = currentMatch()[2];
          if (opts._includeValidateSearch && this.options.search?.strict) {
            const validatedSearch = {};
            destRoutes.forEach((route) => {
              if (route.options.validateSearch)
                try {
                  Object.assign(validatedSearch, validateSearch(route.options.validateSearch, {
                    ...validatedSearch,
                    ...search
                  }));
                } catch {}
            });
            search = validatedSearch;
          }
          return search;
        };
        const nextSearch = middlewares.length ? applySearchMiddleware(middlewares, fromSearch(), dest) : dest.search === true ? fromSearch() : typeof dest.search === "function" ? dest.search(fromSearch()) : dest.search || EMPTY_RECORD;
        const searchStr = this.options.stringifySearch(nextSearch);
        const hash = dest.hash === true ? current().hash : typeof dest.hash === "function" ? dest.hash(current().hash) : dest.hash || undefined;
        const hashStr = hash ? `#${hash}` : "";
        const nextState = !dest.state ? EMPTY_RECORD : dest.state === true ? current().state : typeof dest.state === "function" ? dest.state(current().state) : dest.state;
        const fullPath = `${nextPathname}${searchStr}${hashStr}`;
        let href;
        let publicHref;
        let external = false;
        if (this.rewrite) {
          const url = new URL(fullPath, this.origin);
          const origin = url.origin;
          const rewrittenUrl = executeRewriteOutput(this.rewrite, url);
          href = getUrlPath(url);
          if (isExternalUrl(rewrittenUrl, origin)) {
            publicHref = rewrittenUrl.href;
            external = true;
          } else
            publicHref = normalizeProtocolRelative(getUrlPath(rewrittenUrl));
        } else {
          href = encodePathLikeUrl(fullPath);
          publicHref = href;
        }
        return {
          publicHref,
          href,
          pathname: nextPathname,
          search: nextSearch,
          searchStr,
          state: nextState,
          hash: hash ?? "",
          external,
          unmaskOnReload: dest.unmaskOnReload
        };
      };
      const next = build(opts);
      if (opts.mask)
        next.maskedLocation = build({
          from: opts.from,
          ...opts.mask
        });
      else if (this.options.routeMasks) {
        const match = findFlatMatch(next.pathname, this.processedTree);
        if (match) {
          const params = Object.assign(createNull(), match.rawParams);
          const { from: _from, params: maskParams, ...maskProps } = match.route;
          const nextParams = resolveNextParams(maskParams, params);
          next.maskedLocation = build({
            from: opts.from,
            ...maskProps,
            params: nextParams
          });
        }
      }
      if (!(isServer ?? this.isServer) && !usedCurrent && opts._fromLocation)
        this.staticLocations.set(opts, next);
      return next;
    };
    this.commitLocation = async ({ viewTransition, ignoreBlocker, ...next }) => {
      if (isServer ?? this.isServer)
        return;
      const nextLocation = next.maskedLocation ?? next;
      if (nextLocation.external && !(isServer ?? this.isServer))
        return documentNavigation(this, nextLocation.publicHref, {
          replace: next.replace,
          ignoreBlocker
        });
      let historyAction;
      const isSameLocation = trimPathRight(this.latestLocation.href) === trimPathRight(next.href) && deepEqual(_getUserHistoryState(next.state), _getUserHistoryState(this.latestLocation.state));
      const previousCommitPromise = this._commitPromise;
      let resolve;
      const commitPromise = new Promise((done) => {
        resolve = done;
      });
      commitPromise.resolve = () => {
        resolve();
        previousCommitPromise?.resolve();
      };
      this._commitPromise = commitPromise;
      if (isSameLocation)
        this.load();
      else {
        let { maskedLocation, hashScrollIntoView, ...nextHistory } = next;
        if (maskedLocation) {
          nextHistory = {
            ...maskedLocation,
            state: {
              ...maskedLocation.state,
              __tempKey: undefined,
              __tempLocation: {
                ...nextHistory,
                search: nextHistory.searchStr,
                state: {
                  ...nextHistory.state,
                  __tempKey: undefined,
                  __tempLocation: undefined,
                  __TSR_key: undefined,
                  key: undefined
                }
              }
            }
          };
          if (nextHistory.unmaskOnReload ?? this.options.unmaskOnReload ?? false)
            nextHistory.state.__tempKey = this.tempLocationKey;
        }
        nextHistory.state = {
          ...nextHistory.state,
          __hashScrollIntoViewOptions: hashScrollIntoView ?? this.options.defaultHashScrollIntoView ?? true
        };
        this.shouldViewTransition = viewTransition;
        historyAction = next.replace ? "REPLACE" : "PUSH";
        this.history[historyAction === "REPLACE" ? "replace" : "push"](nextHistory.publicHref, nextHistory.state, { ignoreBlocker });
        if (!this.history.subscribers.size)
          this.load({ action: { type: historyAction } });
      }
      this._scroll.n = next.resetScroll ?? true;
      return this._commitPromise;
    };
    this.buildAndCommitLocation = ({ replace, resetScroll, hashScrollIntoView, viewTransition, ignoreBlocker, ...rest } = {}) => {
      if (isServer ?? this.isServer)
        return Promise.resolve();
      const location = this.buildLocation({
        ...rest,
        _includeValidateSearch: true
      });
      this._pendingLocation = location;
      const commitPromise = this.commitLocation({
        ...location,
        viewTransition,
        replace,
        resetScroll,
        hashScrollIntoView,
        ignoreBlocker
      });
      queueMicrotask(() => {
        if (this._pendingLocation === location)
          this._pendingLocation = undefined;
      });
      return commitPromise;
    };
    this.navigate = async ({ to, reloadDocument, href, publicHref, ...rest }) => {
      if (isServer ?? this.isServer)
        return;
      const hrefScheme = href ? getUrlScheme(href) : undefined;
      if (hrefScheme || reloadDocument) {
        if (to !== undefined || !href) {
          const location = this.buildLocation({
            to,
            ...rest
          });
          const publicLocation = location.maskedLocation ?? location;
          href ??= publicLocation.publicHref;
          publicHref ??= publicLocation.publicHref;
        }
        const reloadHref = !hrefScheme && publicHref ? publicHref : href;
        return documentNavigation(this, reloadHref, rest);
      }
      return this.buildAndCommitLocation({
        ...rest,
        href,
        to,
        _isNavigate: true
      });
    };
    this.load = async (opts) => {
      if (isServer ?? this.isServer)
        return loadServerRoute(this, opts);
      this.updateLatestLocation();
      if (opts?.action)
        this._scroll.h = opts.action.type === "PUSH" || opts.action.type === "REPLACE";
      await loadClientRoute(this, opts);
    };
    this.startViewTransition = (fn) => {
      const shouldViewTransition = this.shouldViewTransition ?? this.options.defaultViewTransition;
      this.shouldViewTransition = undefined;
      if (shouldViewTransition && !(isServer ?? typeof document === "undefined") && typeof document.startViewTransition === "function") {
        let startViewTransitionParams;
        if (typeof shouldViewTransition === "object" && window.CSS?.supports?.("selector(:active-view-transition-type(a))")) {
          const next = this.latestLocation;
          const prevLocation = this.stores.resolvedLocation.get();
          const resolvedViewTransitionTypes = typeof shouldViewTransition.types === "function" ? shouldViewTransition.types(getLocationChangeInfo(next, prevLocation)) : shouldViewTransition.types;
          if (resolvedViewTransitionTypes === false)
            return fn();
          startViewTransitionParams = {
            update: fn,
            types: resolvedViewTransitionTypes
          };
        } else
          startViewTransitionParams = fn;
        return document.startViewTransition(startViewTransitionParams).updateCallbackDone;
      }
      return fn();
    };
    this.invalidate = (opts) => {
      const committedMatches = this._committed;
      const filter = opts?.filter;
      const preloads = this._preloads;
      const invalidIds = /* @__PURE__ */ new Set;
      const consider = (match) => {
        if (!filter || filter(match))
          invalidIds.add(match.id);
      };
      committedMatches.forEach(consider);
      this._cache.forEach(consider);
      preloads?.forEach((matches) => matches.forEach(consider));
      this._tx?.[3].forEach(consider);
      const abort = [];
      for (const [controller, matches] of preloads ?? [])
        if (matches.some((match) => invalidIds.has(match.id))) {
          preloads.delete(controller);
          abort.push(controller);
        }
      const invalidate = (d) => {
        if (invalidIds.has(d.id)) {
          const route = this.routesById[d.routeId];
          const next = {
            ...d,
            invalid: true,
            ...(opts?.forcePending || d.status === "error" || d.status === "notFound") && routeNeedsLoad(route) ? {
              status: "pending",
              error: undefined
            } : undefined
          };
          d._flight = undefined;
          return next;
        }
        return d;
      };
      this._committed = committedMatches.map(invalidate);
      for (const [id, match] of this._cache)
        if (invalidIds.has(id)) {
          match.invalid = true;
          if (opts?.forcePending)
            match.status = "pending";
        }
      for (const id of invalidIds) {
        const flight = this._flights?.get(id);
        this._flights?.delete(id);
        if (flight && !flight[2])
          abort.push(flight[1]);
      }
      for (const controller of abort)
        controller.abort();
      this.shouldViewTransition = false;
      return this.load({ sync: opts?.sync });
    };
    this.resolveRedirect = (redirect) => {
      const options = redirect.options;
      let href = redirect.headers.get("Location") || options.href;
      if (!href) {
        const location = this.buildLocation(options);
        href = (location.maskedLocation ?? location).publicHref || "/";
      }
      let scheme;
      if (protocolRelativePrefixRegex.test(href) || (scheme = getUrlScheme(href)) && !this.protocolAllowlist.has(scheme))
        throw new Error("Redirect blocked: unsafe protocol");
      if (scheme === "http:" || scheme === "https:") {
        const url = new URL(href);
        if (url.pathname.startsWith("//"))
          href = url.href;
        else if (!isExternalUrl(url, this.origin)) {
          href = getUrlPath(url);
          scheme = undefined;
        }
      }
      if (scheme)
        options.reloadDocument = true;
      options.href = href;
      redirect.headers.set("Location", href);
      return redirect;
    };
    this.clearCache = (opts) => {
      const cached = this._cache;
      const preloads = this._preloads;
      const filter = opts?.filter;
      const discarded = [];
      const discardedIds = [];
      for (const [id, match] of cached)
        if (!filter || filter(match)) {
          discardedIds.push(id);
          discarded.push(match);
        }
      const abort = [];
      for (const [controller, matches] of preloads ?? [])
        if (!filter || matches.some(filter)) {
          abort.push(controller);
          discarded.push(...matches);
        }
      for (const id of discardedIds)
        cached.delete(id);
      for (const controller of abort)
        preloads.delete(controller);
      for (const match of discarded) {
        const flight = match._flight;
        match._flight = undefined;
        if (flight && !--flight[2]) {
          if (this._flights?.get(match.id) === flight)
            this._flights.delete(match.id);
          abort.push(flight[1]);
        }
      }
      for (const controller of abort)
        controller.abort();
    };
    this.loadRouteChunk = loadRouteChunk;
    this.preloadRoute = (opts) => preloadClientRoute(this, opts);
    this.matchRoute = (location, opts) => {
      const matchLocation = {
        ...location,
        to: location.to ? resolvePath(location.from || "", location.to, this.options.trailingSlash, this.resolvePathCache) : undefined,
        params: location.params || {},
        leaveParams: true
      };
      const next = this.buildLocation(matchLocation);
      const isPending = this.stores.status.get() === "pending";
      if (opts?.pending && !isPending)
        return false;
      const baseLocation = opts?.pending ?? !isPending ? this.latestLocation : this.stores.resolvedLocation.get() || this.stores.location.get();
      const match = findSingleMatch(next.pathname, opts?.caseSensitive ?? false, opts?.fuzzy ?? false, baseLocation.pathname, this.processedTree);
      if (!match)
        return false;
      if (location.params) {
        if (!deepEqual(match.rawParams, location.params, true))
          return false;
      }
      if (opts?.includeSearch ?? true)
        return deepEqual(baseLocation.search, next.search, true) ? match.rawParams : false;
      return match.rawParams;
    };
    this.getStoreConfig = getStoreConfig;
    if (options.pathParamsAllowedCharacters?.length)
      this.pathParamsDecoder = compileDecodeCharMap(options.pathParamsAllowedCharacters);
    this.update({
      defaultPreloadDelay: 50,
      defaultPendingMs: 1000,
      defaultPendingMinMs: 500,
      context: undefined,
      ...options,
      caseSensitive: options.caseSensitive ?? false,
      notFoundMode: options.notFoundMode ?? "fuzzy",
      stringifySearch: options.stringifySearch ?? defaultStringifySearch,
      parseSearch: options.parseSearch ?? defaultParseSearch,
      protocolAllowlist: options.protocolAllowlist ?? DEFAULT_PROTOCOL_ALLOWLIST
    });
    if (!(isServer ?? typeof document === "undefined"))
      self.__TSR_ROUTER__ = this;
  }
  isShell() {
    return !!this.options.isShell;
  }
  get state() {
    return this.stores.__store.get();
  }
  setRoutes(caches) {
    Object.assign(this, caches);
    this.lightweightCache = /* @__PURE__ */ new WeakMap;
    if (!(isServer ?? this.isServer))
      this.staticLocations = /* @__PURE__ */ new WeakMap;
    const notFoundRoute = this.options.notFoundRoute;
    if (notFoundRoute) {
      notFoundRoute.init(99999999999);
      if (this.routesById[notFoundRoute.id] !== notFoundRoute)
        notFoundRoute._interpolation = parseSegments(false, notFoundRoute, 0);
      this.routesById[notFoundRoute.id] = notFoundRoute;
    }
  }
  matchRoutesInternal(next, opts) {
    const [initialMatchedRoutes, rawParams, foundRoute] = this.getMatchedRoutes(next.pathname);
    let matchedRoutes = initialMatchedRoutes;
    let isGlobalNotFound = false;
    if (foundRoute ? foundRoute.path !== "/" && rawParams["**"] : trimPathRight(next.pathname)) {
      if (this.options.notFoundRoute)
        matchedRoutes = [...matchedRoutes, this.options.notFoundRoute];
      else
        isGlobalNotFound = true;
    }
    const _notFoundRouteId = isGlobalNotFound ? findGlobalNotFoundRouteId(this.options.notFoundMode, matchedRoutes) : undefined;
    const matches = new Array(matchedRoutes.length);
    const committed = this._committed;
    const previousAt = (route, index) => {
      const match = committed[index];
      return match?.routeId === route.id ? match : route === this.options.notFoundRoute ? committed.find((candidate) => candidate.routeId === route.id) : undefined;
    };
    let strictParams;
    for (let index = 0;index < matchedRoutes.length; index++) {
      const route = matchedRoutes[index];
      const parentMatch = matches[index - 1];
      let preMatchSearch;
      let strictMatchSearch;
      let searchError;
      {
        const parentSearch = parentMatch?.search ?? next.search;
        const parentStrictSearch = parentMatch?._strictSearch ?? undefined;
        try {
          const strictSearch = validateSearch(route.options.validateSearch, { ...parentSearch }) ?? undefined;
          preMatchSearch = {
            ...parentSearch,
            ...strictSearch
          };
          strictMatchSearch = {
            ...parentStrictSearch,
            ...strictSearch
          };
        } catch (err) {
          let searchParamError = err;
          if (!(err instanceof SearchParamError))
            searchParamError = new SearchParamError(err.message, { cause: err });
          if (opts?.throwOnError)
            throw searchParamError;
          preMatchSearch = parentSearch;
          strictMatchSearch = {};
          searchError = searchParamError;
        }
      }
      let loaderDeps = "";
      let loaderDepsHash = "";
      try {
        loaderDeps = route.options.loaderDeps?.({ search: preMatchSearch }) ?? "";
        loaderDepsHash = loaderDeps ? JSON.stringify(loaderDeps) || "" : "";
      } catch (cause) {
        if (opts?.throwOnError)
          throw cause;
        searchError ??= cause;
      }
      const usedParams = createNull();
      const interpolatedPath = route._interpolation ? interpolatePath(route.fullPath, route._interpolation, rawParams, this.pathParamsDecoder, usedParams) : route.fullPath;
      const matchId = route.id + interpolatedPath + loaderDepsHash;
      const previousMatch = previousAt(route, index);
      const existingMatch = this._cache.get(matchId) ?? (previousMatch?.id === matchId ? previousMatch : undefined);
      strictParams = existingMatch?._strictParams ?? Object.assign(usedParams, strictParams);
      let paramsError;
      if (!existingMatch)
        try {
          extractStrictParams(route, strictParams);
        } catch (err) {
          if (isNotFound(err) || isRedirect(err))
            paramsError = err;
          else
            paramsError = new PathParamError(err.message, { cause: err });
          if (opts?.throwOnError)
            throw paramsError;
        }
      const cause = previousMatch ? "stay" : "enter";
      let match;
      if (existingMatch)
        match = {
          ...existingMatch,
          cause,
          search: previousMatch ? nullReplaceEqualDeep(previousMatch.search, preMatchSearch) : nullReplaceEqualDeep(existingMatch.search, preMatchSearch),
          _strictSearch: strictMatchSearch,
          searchError
        };
      else {
        const status = routeNeedsLoad(route) ? "pending" : "success";
        match = {
          id: matchId,
          ssr: isServer ?? this.isServer ? undefined : route.options.ssr,
          index,
          routeId: route.id,
          params: previousMatch?.params ?? strictParams,
          _strictParams: strictParams,
          pathname: interpolatedPath,
          updatedAt: Date.now(),
          search: previousMatch ? nullReplaceEqualDeep(previousMatch.search, preMatchSearch) : preMatchSearch,
          _strictSearch: strictMatchSearch,
          searchError,
          status,
          isFetching: false,
          error: undefined,
          paramsError,
          context: {},
          abortController: opts?._controller ?? new AbortController,
          cause,
          loaderDeps: previousMatch ? replaceEqualDeep(previousMatch.loaderDeps, loaderDeps) : loaderDeps,
          invalid: false,
          preload: false,
          staticData: route.options.staticData || {},
          fullPath: route.fullPath
        };
      }
      const _notFound = _notFoundRouteId === route.id;
      if (match._notFound && !_notFound)
        match.error = undefined;
      match._notFound = _notFound;
      matches[index] = match;
    }
    for (let index = 0;index < matches.length; index++) {
      const match = matches[index];
      match.params = match.cause === "stay" ? nullReplaceEqualDeep(match.params, strictParams) : strictParams;
      if (opts?._controller)
        match.context = {};
    }
    return matches;
  }
  matchRoutesLightweight(location) {
    const lastRouteId = last(this.stores.ids.get());
    const lastStateMatch = lastRouteId ? this.stores.byRoute.get(lastRouteId).get() : undefined;
    const lastStateMatchId = lastStateMatch?.id;
    const cached = this.lightweightCache.get(location);
    if (cached && cached[0] === lastStateMatchId)
      return cached[1];
    const [matchedRoutes, rawParams] = this.getMatchedRoutes(location.pathname);
    const lastRoute = last(matchedRoutes);
    const accumulatedSearch = { ...location.search };
    for (const route of matchedRoutes)
      try {
        Object.assign(accumulatedSearch, validateSearch(route.options.validateSearch, accumulatedSearch));
      } catch {}
    const canReuseParams = lastStateMatch && lastStateMatch.routeId === lastRoute.id && lastStateMatch.pathname === location.pathname;
    let params;
    if (canReuseParams)
      params = lastStateMatch.params;
    else {
      const strictParams = rawParams;
      for (const route of matchedRoutes)
        try {
          extractStrictParams(route, strictParams);
        } catch {}
      params = strictParams;
    }
    const result = [
      matchedRoutes,
      lastRoute.fullPath,
      accumulatedSearch,
      params
    ];
    this.lightweightCache.set(location, [lastStateMatchId, result]);
    return result;
  }
};
async function documentNavigation(router, href, { replace, ignoreBlocker }) {
  if (isDangerousProtocol(href, router.protocolAllowlist)) {
    if (false)
      ;
    return;
  }
  if (!ignoreBlocker) {
    const blockers = router.history._getBlockers();
    for (const blocker of blockers)
      if (blocker?.blockerFn) {
        if (await blocker.blockerFn({
          currentLocation: router.history.location,
          nextLocation: router.history.location,
          action: replace ? "REPLACE" : "PUSH"
        }))
          return;
      }
  }
  router.history._ignoreNextBeforeUnload?.(href);
  if (replace)
    window.location.replace(href);
  else
    window.location.href = href;
}
if (false) {}
var SearchParamError = class extends Error {
};
var PathParamError = class extends Error {
};
function lazyFn(fn, key) {
  return async (...args) => {
    return (await fn())[key || "default"](...args);
  };
}
function validateSearch(validateSearch, input) {
  if (validateSearch == null)
    return {};
  if ("~standard" in validateSearch) {
    const result = validateSearch["~standard"].validate(input);
    if (result instanceof Promise)
      throw new SearchParamError("Async validation not supported");
    if (result.issues)
      throw new SearchParamError(JSON.stringify(result.issues, undefined, 2), { cause: result });
    return result.value;
  }
  if ("parse" in validateSearch)
    return validateSearch.parse(input);
  if (typeof validateSearch === "function")
    return validateSearch(input);
  return {};
}
function resolveNextParams(spec, base) {
  if (spec === undefined || spec === true)
    return base;
  const next = Object.create(null);
  if (spec === false || spec === null)
    return next;
  if (typeof spec === "function") {
    Object.assign(next, base);
    return Object.assign(next, spec(next));
  }
  return Object.assign(next, base, spec);
}
function needsInheritedParams(spec, interpolation) {
  if (typeof spec === "function")
    return true;
  if (!interpolation || spec === false || spec === null)
    return false;
  return spec === undefined || spec === true || interpolation.some((part) => typeof part !== "string" && !hasOwn.call(spec, part[1]));
}
var EMPTY_RECORD = Object.freeze({});
function getSearchMiddlewares(destRoutes, includeValidateSearch) {
  const middlewares = [];
  for (let i = 0;i < destRoutes.length; i++) {
    const routeOptions = destRoutes[i].options;
    if ("search" in routeOptions) {
      if (routeOptions.search?.middlewares)
        middlewares.push(...routeOptions.search.middlewares);
    } else if (routeOptions.preSearchFilters || routeOptions.postSearchFilters) {
      const legacyMiddleware = ({ search, next }) => {
        const result = next(routeOptions.preSearchFilters ? routeOptions.preSearchFilters.reduce((prev, next) => next(prev), search) : search);
        return routeOptions.postSearchFilters ? routeOptions.postSearchFilters.reduce((prev, next) => next(prev), result) : result;
      };
      middlewares.push(legacyMiddleware);
    }
    const routeValidateSearch = routeOptions.validateSearch;
    if (includeValidateSearch && routeValidateSearch) {
      const validate = ({ search, next, meta }) => {
        const result = next(search);
        try {
          const validated = validateSearch(routeValidateSearch, result);
          if (meta && validated) {
            for (const key in validated)
              if (!(key in result))
                (meta.defaulted ||= /* @__PURE__ */ new Map).set(key, validated[key]);
          }
          return {
            ...result,
            ...validated
          };
        } catch {}
        return result;
      };
      middlewares.push(validate);
    }
  }
  return middlewares;
}
function applySearchMiddleware(middlewares, search, dest) {
  const applyNext = (index, currentSearch, meta) => {
    if (index >= middlewares.length) {
      if (!dest.search)
        return {};
      if (dest.search === true)
        return currentSearch;
      const result = functionalUpdate(dest.search, currentSearch);
      if (meta)
        meta.explicit = result;
      return result;
    }
    const next = (newSearch, collectMeta) => {
      if (collectMeta) {
        const nextMeta = meta || {};
        return {
          search: applyNext(index + 1, newSearch, nextMeta),
          meta: nextMeta
        };
      }
      return applyNext(index + 1, newSearch, meta);
    };
    return middlewares[index]({
      search: currentSearch,
      next,
      meta
    });
  };
  return applyNext(0, search);
}
function findGlobalNotFoundRouteId(notFoundMode, routes) {
  if (notFoundMode !== "root") {
    let fallback;
    for (let i = routes.length - 1;i >= 0; i--) {
      const route = routes[i];
      if (route.options.notFoundComponent)
        return route.id;
      fallback ||= route.children && route.id;
    }
    if (fallback)
      return fallback;
  }
  return rootRouteId;
}
function extractStrictParams(route, accumulatedParams) {
  const parseParams = route.options.params?.parse ?? route.options.parseParams;
  if (parseParams)
    Object.assign(accumulatedParams, parseParams(accumulatedParams));
}

// examples/tanstack-router/node_modules/@tanstack/router-core/dist/esm/link.js
var preloadWarning = "Error preloading route! \u261D\uFE0F";
// examples/tanstack-router/node_modules/@tanstack/router-core/dist/esm/route.js
var BaseRoute = class {
  get to() {
    return this._to;
  }
  get id() {
    return this._id;
  }
  get path() {
    return this._path;
  }
  get fullPath() {
    return this._fullPath;
  }
  constructor(options) {
    this.init = (originalIndex) => {
      this.originalIndex = originalIndex;
      this._branch = undefined;
      const options = this.options;
      const isRoot = !options?.path && !options?.id;
      this.parentRoute = this.options.getParentRoute?.();
      if (isRoot)
        this._path = rootRouteId;
      else if (!this.parentRoute) {
        if (false)
          ;
        invariant();
      }
      let path = isRoot ? rootRouteId : options?.path;
      if (path && path !== "/")
        path = trimPathLeft(path);
      const customId = options?.id || path;
      const id = isRoot ? rootRouteId : cleanPath((this.parentRoute.id === "__root__" ? "" : this.parentRoute.id) + "/" + (customId ?? ""));
      if (path === "__root__")
        path = "/";
      const fullPath = id === "__root__" ? "/" : path === undefined ? this.parentRoute.fullPath : cleanPath(this.parentRoute.fullPath + "/" + path);
      this._path = path;
      this._id = id;
      this._fullPath = fullPath;
      this._to = trimPathRight(fullPath);
    };
    this.addChildren = (children) => {
      return this._addFileChildren(children);
    };
    this._addFileChildren = (children) => {
      if (Array.isArray(children))
        this.children = children;
      if (typeof children === "object" && children !== null)
        this.children = Object.values(children);
      return this;
    };
    this._addFileTypes = () => {
      return this;
    };
    this.updateLoader = (options) => {
      Object.assign(this.options, options);
      return this;
    };
    this.update = (options) => {
      Object.assign(this.options, options);
      return this;
    };
    this.lazy = (lazyFn) => {
      this.lazyFn = lazyFn;
      return this;
    };
    this.redirect = (opts) => redirect({
      from: this.fullPath,
      ...opts
    });
    this.options = options || {};
    this.isRoot = !options?.getParentRoute;
    if (options?.id && options?.path)
      throw new Error(`Route cannot have both an 'id' and a 'path' option.`);
  }
};
var BaseRootRoute = class extends BaseRoute {
  constructor(options) {
    super(options);
  }
};
// examples/tanstack-router/node_modules/@tanstack/react-router/dist/esm/matchContext.js
var React$1 = __toESM(require_react(), 1);
function createLinkScope(router, routeId) {
  const store = router.stores.location;
  const listeners = /* @__PURE__ */ new Set;
  let source;
  let unsubscribe;
  const update = (location) => {
    if (!_isRouteDeparting(router, routeId, location)) {
      source = location;
      listeners.forEach((listener) => listener());
    }
  };
  return [() => source ?? store.get(), (listener) => {
    if (!listeners.size) {
      source = store.get();
      unsubscribe = store.subscribe(update).unsubscribe;
    }
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (!listeners.size) {
        unsubscribe();
        source = undefined;
      }
    };
  }];
}
var matchContext = React$1.createContext(undefined);
var dummyMatchContext = React$1.createContext(undefined);

// examples/tanstack-router/node_modules/@tanstack/react-router/dist/esm/routerContext.js
var React$12 = __toESM(require_react(), 1);
var routerContext = React$12.createContext(null);

// examples/tanstack-router/node_modules/@tanstack/react-router/dist/esm/useRouter.js
var React$13 = __toESM(require_react(), 1);
function useRouter(opts) {
  const value = React$13.useContext(routerContext);
  if (!value)
    warnMissingRouter(opts);
  return value;
}
function warnMissingRouter(opts) {
  if (false)
    ;
}

// examples/tanstack-router/node_modules/@tanstack/react-router/dist/esm/useMatch.js
var React$14 = __toESM(require_react(), 1);
// examples/tanstack-router/node_modules/@tanstack/react-store/dist/useSelector.js
var import_react = __toESM(require_react(), 1);
var import_with_selector = __toESM(require_with_selector(), 1);
function defaultCompare(a, b) {
  return a === b;
}
function useSelector(source, selector = (s) => s, options) {
  const compare = options?.compare ?? defaultCompare;
  const subscribe = import_react.useCallback((handleStoreChange) => {
    const { unsubscribe } = source.subscribe(handleStoreChange);
    return unsubscribe;
  }, [source]);
  const getSnapshot = import_react.useCallback(() => source.get(), [source]);
  return import_with_selector.useSyncExternalStoreWithSelector(subscribe, getSnapshot, getSnapshot, selector, compare);
}
// examples/tanstack-router/node_modules/@tanstack/react-router/dist/esm/useMatch.js
var dummyMatch = {};
function useStructuralSharing(opts, router) {
  const previousResult = React$14.useRef();
  return (slice) => {
    const selected = opts?.select ? opts.select(slice) : slice;
    if (opts?.structuralSharing ?? router.options.defaultStructuralSharing)
      return previousResult.current = replaceEqualDeep(previousResult.current, selected);
    return selected;
  };
}
function useMatch(opts) {
  const router = useRouter();
  const nearestRouteId = React$14.useContext(opts.from ? dummyMatchContext : matchContext);
  const routeId = opts.from ?? nearestRouteId;
  const matchStore = router.stores.getMatchStore(routeId);
  if (isServer ?? router.isServer) {
    const match = matchStore.get();
    if (!match) {
      if (opts.shouldThrow ?? true) {
        if (false)
          ;
        invariant();
      }
      return;
    }
    return opts.select ? opts.select(match) : match;
  }
  const selector = useStructuralSharing(opts, router);
  const matchSelection = useSelector(matchStore, (match) => match ? selector(match) : dummyMatch);
  if (matchSelection !== dummyMatch)
    return matchSelection;
  if (opts.shouldThrow ?? true) {
    if (false)
      ;
    invariant();
  }
}

// examples/tanstack-router/node_modules/@tanstack/react-router/dist/esm/useLoaderData.js
function useLoaderData(opts) {
  return useMatch({
    from: opts.from,
    strict: opts.strict,
    structuralSharing: opts.structuralSharing,
    select: (match) => {
      return opts.select ? opts.select(match.loaderData) : match.loaderData;
    }
  });
}

// examples/tanstack-router/node_modules/@tanstack/react-router/dist/esm/useLoaderDeps.js
function useLoaderDeps(opts) {
  const { select, ...rest } = opts;
  return useMatch({
    ...rest,
    select: (match) => {
      return select ? select(match.loaderDeps) : match.loaderDeps;
    }
  });
}

// examples/tanstack-router/node_modules/@tanstack/react-router/dist/esm/useParams.js
function useParams(opts) {
  return useMatch({
    from: opts.from,
    shouldThrow: opts.shouldThrow,
    structuralSharing: opts.structuralSharing,
    strict: opts.strict,
    select: (match) => {
      const params = opts.strict === false ? match.params : match._strictParams;
      return opts.select ? opts.select(params) : params;
    }
  });
}

// examples/tanstack-router/node_modules/@tanstack/react-router/dist/esm/useSearch.js
function useSearch(opts) {
  return useMatch({
    from: opts.from,
    strict: opts.strict,
    shouldThrow: opts.shouldThrow,
    structuralSharing: opts.structuralSharing,
    select: (match) => {
      return opts.select ? opts.select(match.search) : match.search;
    }
  });
}

// examples/tanstack-router/node_modules/@tanstack/react-router/dist/esm/useNavigate.js
var React$15 = __toESM(require_react(), 1);
function useNavigate(_defaultOpts) {
  const router = useRouter();
  return React$15.useCallback((options) => {
    return router.navigate({
      ...options,
      from: options.from ?? _defaultOpts?.from
    });
  }, [_defaultOpts?.from, router]);
}

// examples/tanstack-router/node_modules/@tanstack/react-router/dist/esm/useRouteContext.js
function useRouteContext(opts) {
  return useMatch({
    ...opts,
    select: (match) => opts.select ? opts.select(match.context) : match.context
  });
}

// examples/tanstack-router/node_modules/@tanstack/react-router/dist/esm/link.js
var React$16 = __toESM(require_react(), 1);
var import_jsx_runtime = __toESM(require_jsx_runtime(), 1);
function useStableValues(...values) {
  const ref = React$16.useRef(values);
  const stable = ref.current;
  values.forEach((value, index) => {
    if (!deepEqual(stable[index], value, false, true))
      stable[index] = value;
  });
  return ref.current;
}
function preloadLink(router, options) {
  router.preloadRoute(options).catch((err) => {
    console.warn(err);
    console.warn(preloadWarning);
  });
}
function resolveExternalLink(to, protocolAllowlist) {
  const scheme = typeof to === "string" && getUrlScheme(to);
  if (!scheme)
    return;
  if (!protocolAllowlist.has(scheme)) {
    if (false)
      ;
    return null;
  }
  return to;
}
function resolveIsActive(location, next, activeOptions, basepath) {
  const currentPath = removeTrailingSlash(location.pathname, basepath);
  const nextPath = removeTrailingSlash(next.pathname, basepath);
  if (activeOptions?.exact ? currentPath !== nextPath : !(currentPath.startsWith(nextPath) && (currentPath.length === nextPath.length || currentPath[nextPath.length] === "/")))
    return false;
  if (activeOptions?.includeSearch ?? true) {
    if (!deepEqual(location.search, next.search, !activeOptions?.exact, activeOptions?.explicitUndefined))
      return false;
  }
  return !activeOptions?.includeHash || location.hash === next.hash;
}
function useLinkProps(options, forwardedRef, host) {
  const router = useRouter();
  if (isServer ?? router.isServer)
    return getServerLinkProps(router, options, forwardedRef, host);
  const innerRef = React$16.useRef(null);
  const mergedRef = React$16.useCallback((element) => {
    innerRef.current = element;
    if (typeof forwardedRef === "function")
      return forwardedRef(element);
    if (forwardedRef)
      forwardedRef.current = element;
  }, [forwardedRef]);
  const { activeOptions, to, preload: userPreload, preloadDelay: userPreloadDelay, disabled, target, onClick, onBlur, onFocus, onMouseEnter, onMouseLeave, onTouchStart } = options;
  const [stableSearch, stableParams, stableActiveOptions] = useStableValues(options.search, options.params, activeOptions);
  const routeId = React$16.useContext(matchContext);
  const scope = (router.stores._linkScopes ??= {})[routeId] ??= createLinkScope(router, routeId);
  const [dest, getLinkState, getHydrationState] = React$16.useMemo(() => {
    const directExternalLink = resolveExternalLink(to, router.protocolAllowlist);
    if (directExternalLink !== undefined) {
      const state = [directExternalLink ?? undefined];
      return [options, () => state];
    }
    const dest = { ...options };
    let source;
    let state;
    let hydrationState;
    const getLinkState = () => {
      const location = scope[0]();
      if (location !== source) {
        dest._fromLocation = location;
        const next = router.buildLocation(dest);
        const href = getHrefOption(next, router, disabled);
        const isActive = disabled || href && !getUrlScheme(href) ? resolveIsActive(location, next, stableActiveOptions, router.basepath) : undefined;
        if (!state || state[0] !== href || state[1] !== isActive)
          state = [href, isActive];
        source = location;
      }
      return state;
    };
    return [
      dest,
      getLinkState,
      stableActiveOptions?.includeHash && (() => {
        const state = getLinkState();
        return state[1] ? hydrationState ??= [state[0], false] : state;
      })
    ];
  }, [
    router,
    scope,
    options.from,
    options.hash,
    options.href,
    to,
    stableSearch,
    stableParams,
    options.state,
    options.mask,
    options.unsafeRelative,
    stableActiveOptions,
    disabled
  ]);
  const [href, isActive] = React$16.useSyncExternalStore(scope[1], getLinkState, getHydrationState || getLinkState);
  const externalLink = isActive === undefined && href;
  const linkDisabled = disabled || href === undefined;
  const hasRenderFetched = React$16.useRef(false);
  const preload = options.reloadDocument || externalLink || linkDisabled ? false : userPreload ?? router.options.defaultPreload;
  const preloadDelay = userPreloadDelay ?? router.options.defaultPreloadDelay ?? 0;
  const enqueuePreload = React$16.useCallback((e) => {
    const isIntersecting = e?.isIntersecting;
    if (!(isIntersecting ?? preload === "intent")) {
      if (isIntersecting === false)
        cancelPreload(innerRef);
      return;
    }
    if (!preloadDelay) {
      preloadLink(router, dest);
      return;
    }
    innerRef.t ??= setTimeout(() => {
      innerRef.t = undefined;
      preloadLink(router, dest);
    }, preloadDelay);
  }, [
    router,
    dest,
    innerRef,
    preload,
    preloadDelay
  ]);
  React$16.useEffect(() => {
    if (!preload)
      return;
    if (preload === "render" && !hasRenderFetched.current) {
      hasRenderFetched.current = true;
      preloadLink(router, dest);
    }
    let active = true;
    let observer;
    if (preload === "viewport" && innerRef.current && typeof IntersectionObserver === "function") {
      observer = new IntersectionObserver((entries) => {
        if (active)
          enqueuePreload(entries.pop());
      }, { rootMargin: "100px" });
      observer.observe(innerRef.current);
    }
    return () => {
      active = false;
      observer?.disconnect();
      cancelPreload(innerRef);
    };
  }, [
    router,
    dest,
    preload,
    enqueuePreload,
    innerRef
  ]);
  const props = collectElementProps(options, host);
  props.ref = forwardedRef ? mergedRef : innerRef;
  if (externalLink) {
    props.href = externalLink;
    return props;
  }
  const handleClick = (e) => {
    const effectiveTarget = target ?? e.currentTarget.getAttribute("target");
    if (!linkDisabled && !(e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) && !e.defaultPrevented && (!effectiveTarget || effectiveTarget === "_self") && e.button === 0) {
      e.preventDefault();
      cancelPreload(innerRef);
      router.navigate({
        ...options,
        _fromLocation: dest._fromLocation
      });
    }
  };
  const handleTouchStart = () => {
    if (preload === "intent")
      preloadLink(router, dest);
  };
  const handleLeave = () => {
    if (preload === "intent")
      cancelPreload(innerRef);
  };
  props.onClick = composeHandlers(onClick, handleClick);
  props.onBlur = composeHandlers(onBlur, handleLeave);
  props.onFocus = composeHandlers(onFocus, enqueuePreload);
  props.onMouseEnter = composeHandlers(onMouseEnter, enqueuePreload);
  props.onMouseLeave = composeHandlers(onMouseLeave, handleLeave);
  props.onTouchStart = composeHandlers(onTouchStart, handleTouchStart);
  return applyLinkState(props, options, isActive, href, linkDisabled, host);
}
var STATIC_EMPTY_OBJECT = {};
var STATIC_ACTIVE_OBJECT = { className: "active" };
var ROUTER_OPTION_KEYS = /* @__PURE__ */ new Set([
  "to",
  "params",
  "search",
  "hash",
  "state",
  "mask",
  "from",
  "unsafeRelative",
  "reloadDocument",
  "preload",
  "preloadDelay",
  "hashScrollIntoView",
  "replace",
  "startTransition",
  "resetScroll",
  "viewTransition",
  "ignoreBlocker",
  "activeProps",
  "inactiveProps",
  "activeOptions",
  "_asChild"
]);
function collectElementProps(options, host) {
  const props = {};
  for (const key in options) {
    if (ROUTER_OPTION_KEYS.has(key) || key === "type" && host !== undefined || key === "disabled" && host === "a")
      continue;
    props[key] = options[key];
  }
  return props;
}
function applyLinkState(props, options, isActive, href, linkDisabled, host) {
  const { activeProps, inactiveProps, className, style, target } = options;
  const stateProps = functionalUpdate(isActive ? activeProps : inactiveProps, {}) ?? (isActive ? STATIC_ACTIVE_OBJECT : STATIC_EMPTY_OBJECT);
  Object.assign(props, stateProps);
  props.href = href;
  if (host !== "a")
    props.disabled = linkDisabled;
  props.target = target;
  const stateStyle = stateProps.style;
  if (style || stateStyle)
    props.style = style && stateStyle ? {
      ...style,
      ...stateStyle
    } : style || stateStyle;
  const stateClassName = stateProps.className;
  if (className || stateClassName)
    props.className = className ? stateClassName ? `${className} ${stateClassName}` : className : stateClassName;
  if (linkDisabled) {
    props.role = "link";
    props["aria-disabled"] = true;
  }
  if (isActive) {
    props["data-status"] = "active";
    props["aria-current"] = "page";
  }
  return props;
}
function getServerLinkProps(router, options, forwardedRef, host) {
  const { to, disabled, activeOptions } = options;
  const directExternalLink = resolveExternalLink(to, router.protocolAllowlist);
  const next = directExternalLink === undefined ? router.buildLocation(options) : undefined;
  const hrefOption = next ? getHrefOption(next, router, disabled) : directExternalLink ?? undefined;
  const linkDisabled = disabled || !hrefOption;
  const externalLink = directExternalLink ?? (hrefOption && getUrlScheme(hrefOption) ? hrefOption : undefined);
  const props = collectElementProps(options, host);
  props.ref = forwardedRef;
  if (externalLink) {
    props.href = externalLink;
    return props;
  }
  return applyLinkState(props, options, !!next && !(!disabled && !hrefOption) && !activeOptions?.includeHash && resolveIsActive(router.stores.location.get(), next, activeOptions, router.basepath), hrefOption, linkDisabled, host);
}
var cancelPreload = (ref) => {
  clearTimeout(ref.t);
  ref.t = undefined;
};
var composeHandlers = (first, second) => {
  if (!first)
    return second;
  return (event) => event.defaultPrevented || (first(event), event.defaultPrevented || second(event));
};
function getHrefOption(next, router, disabled) {
  if (disabled)
    return;
  const location = next.maskedLocation ?? next;
  const href = location.external ? location.publicHref : router.history.createHref(location.publicHref) || "/";
  if ((location.external || href !== location.publicHref) && isDangerousProtocol(href, router.protocolAllowlist)) {
    if (false)
      ;
    return;
  }
  return href;
}
var Link = React$16.memo(React$16.forwardRef((props, ref) => {
  const host = props._asChild || "a";
  const linkProps = useLinkProps(props, ref, host);
  const children = typeof props.children === "function" ? props.children({ isActive: linkProps["data-status"] === "active" }) : props.children;
  return React$16.createElement(host, linkProps, children);
}), areLinkPropsEqual);
function areLinkPropsEqual(prev, next) {
  let extraKeys = 0;
  for (const key in next) {
    extraKeys++;
    if (prev[key] === next[key])
      continue;
    if (!ROUTER_OPTION_KEYS.has(key) || !deepEqual(prev[key], next[key], false, true))
      return false;
  }
  for (const _key in prev)
    extraKeys--;
  return extraKeys === 0;
}

// examples/tanstack-router/node_modules/@tanstack/react-router/dist/esm/route.js
var import_react2 = __toESM(require_react(), 1);
var import_jsx_runtime2 = __toESM(require_jsx_runtime(), 1);
var Route = class extends BaseRoute {
  constructor(options) {
    super(options);
    this.useMatch = (opts) => {
      return useMatch({
        ...opts,
        from: this.id
      });
    };
    this.useRouteContext = (opts) => {
      return useRouteContext({
        ...opts,
        from: this.id
      });
    };
    this.useSearch = (opts) => {
      return useSearch({
        ...opts,
        from: this.id
      });
    };
    this.useParams = (opts) => {
      return useParams({
        ...opts,
        from: this.id
      });
    };
    this.useLoaderDeps = (opts) => {
      return useLoaderDeps({
        ...opts,
        from: this.id
      });
    };
    this.useLoaderData = (opts) => {
      return useLoaderData({
        ...opts,
        from: this.id
      });
    };
    this.useNavigate = () => {
      return useNavigate({ from: this.fullPath });
    };
    this.Link = import_react2.default.forwardRef((props, ref) => {
      return /* @__PURE__ */ import_jsx_runtime2.jsx(Link, {
        ref,
        from: this.fullPath,
        ...props
      });
    });
  }
};
function createRoute(options) {
  return new Route(options);
}
var RootRoute = class extends BaseRootRoute {
  constructor(options) {
    super(options);
    this.useMatch = (opts) => {
      return useMatch({
        ...opts,
        from: this.id
      });
    };
    this.useRouteContext = (opts) => {
      return useRouteContext({
        ...opts,
        from: this.id
      });
    };
    this.useSearch = (opts) => {
      return useSearch({
        ...opts,
        from: this.id
      });
    };
    this.useParams = (opts) => {
      return useParams({
        ...opts,
        from: this.id
      });
    };
    this.useLoaderDeps = (opts) => {
      return useLoaderDeps({
        ...opts,
        from: this.id
      });
    };
    this.useLoaderData = (opts) => {
      return useLoaderData({
        ...opts,
        from: this.id
      });
    };
    this.useNavigate = () => {
      return useNavigate({ from: this.fullPath });
    };
    this.Link = import_react2.default.forwardRef((props, ref) => {
      return /* @__PURE__ */ import_jsx_runtime2.jsx(Link, {
        ref,
        from: this.fullPath,
        ...props
      });
    });
  }
};
function createRootRoute(options) {
  return new RootRoute(options);
}

// examples/tanstack-router/node_modules/@tanstack/react-router/dist/esm/fileRoute.js
function createFileRoute(path) {
  return (options) => {
    const route = createRoute(options);
    route.isRoot = false;
    return route;
  };
}
var LazyRoute = class {
  constructor(opts) {
    this.useMatch = (opts) => {
      return useMatch({
        ...opts,
        from: this.options.id
      });
    };
    this.useRouteContext = (opts) => {
      return useRouteContext({
        ...opts,
        from: this.options.id
      });
    };
    this.useSearch = (opts) => {
      return useSearch({
        ...opts,
        from: this.options.id
      });
    };
    this.useParams = (opts) => {
      return useParams({
        ...opts,
        from: this.options.id
      });
    };
    this.useLoaderDeps = (opts) => {
      return useLoaderDeps({
        ...opts,
        from: this.options.id
      });
    };
    this.useLoaderData = (opts) => {
      return useLoaderData({
        ...opts,
        from: this.options.id
      });
    };
    this.useNavigate = () => {
      const router = useRouter();
      return useNavigate({ from: router.routesById[this.options.id].fullPath });
    };
    this.options = opts;
  }
};
function createLazyFileRoute(id) {
  if (typeof id === "object")
    return new LazyRoute(id);
  return (opts) => new LazyRoute({
    id,
    ...opts
  });
}
export { __toESM, isServer, isModuleNotFoundError, createNonReactiveMutableStore, createNonReactiveReadonlyStore, createMemoryHistory, RouterCore, lazyFn, require_react, createRootRoute, createFileRoute, createLazyFileRoute };
