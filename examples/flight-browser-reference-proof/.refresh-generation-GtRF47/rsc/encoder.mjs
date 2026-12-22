import { createRequire } from "node:module";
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
var __require = /* @__PURE__ */ createRequire(import.meta.url);

// examples/flight-browser-reference-proof/node_modules/react/cjs/react.react-server.production.js
var exports_react_react_server_production = {};
__exportCjs(exports_react_react_server_production, {
  Activity: () => $Activity,
  Children: () => $Children,
  Fragment: () => $Fragment,
  Profiler: () => $Profiler,
  StrictMode: () => $StrictMode,
  Suspense: () => $Suspense,
  ViewTransition: () => $ViewTransition,
  __SERVER_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: () => $__SERVER_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE,
  cache: () => $cache,
  cacheSignal: () => $cacheSignal,
  captureOwnerStack: () => $captureOwnerStack,
  cloneElement: () => $cloneElement,
  createElement: () => $createElement,
  createRef: () => $createRef,
  forwardRef: () => $forwardRef,
  isValidElement: () => $isValidElement,
  lazy: () => $lazy,
  memo: () => $memo,
  use: () => $use,
  useCallback: () => $useCallback,
  useDebugValue: () => $useDebugValue,
  useId: () => $useId,
  useMemo: () => $useMemo,
  version: () => $version
}, {
  Activity: (value) => $Activity = value,
  Children: (value) => $Children = value,
  Fragment: (value) => $Fragment = value,
  Profiler: (value) => $Profiler = value,
  StrictMode: (value) => $StrictMode = value,
  Suspense: (value) => $Suspense = value,
  ViewTransition: (value) => $ViewTransition = value,
  __SERVER_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: (value) => $__SERVER_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = value,
  cache: (value) => $cache = value,
  cacheSignal: (value) => $cacheSignal = value,
  captureOwnerStack: (value) => $captureOwnerStack = value,
  cloneElement: (value) => $cloneElement = value,
  createElement: (value) => $createElement = value,
  createRef: (value) => $createRef = value,
  forwardRef: (value) => $forwardRef = value,
  isValidElement: (value) => $isValidElement = value,
  lazy: (value) => $lazy = value,
  memo: (value) => $memo = value,
  use: (value) => $use = value,
  useCallback: (value) => $useCallback = value,
  useDebugValue: (value) => $useDebugValue = value,
  useId: (value) => $useId = value,
  useMemo: (value) => $useMemo = value,
  version: (value) => $version = value
});
function formatProdErrorMessage(code) {
  var url = "https://react.dev/errors/" + code;
  if (1 < arguments.length) {
    url += "?args[]=" + encodeURIComponent(arguments[1]);
    for (var i = 2;i < arguments.length; i++)
      url += "&args[]=" + encodeURIComponent(arguments[i]);
  }
  return "Minified React error #" + code + "; visit " + url + " for the full message or use the non-minified dev environment for full errors and additional helpful warnings.";
}
function noop() {}
function getIteratorFn(maybeIterable) {
  if (maybeIterable === null || typeof maybeIterable !== "object")
    return null;
  maybeIterable = MAYBE_ITERATOR_SYMBOL && maybeIterable[MAYBE_ITERATOR_SYMBOL] || maybeIterable["@@iterator"];
  return typeof maybeIterable === "function" ? maybeIterable : null;
}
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
    throw Error(formatProdErrorMessage(31, array === "[object Object]" ? "object with keys {" + Object.keys(children).join(", ") + "}" : array));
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
function createCacheRoot() {
  return new WeakMap;
}
function createCacheNode() {
  return { s: 0, v: undefined, o: null, p: null };
}
var ReactSharedInternals, isArrayImpl, REACT_ELEMENT_TYPE, REACT_PORTAL_TYPE, REACT_FRAGMENT_TYPE, REACT_STRICT_MODE_TYPE, REACT_PROFILER_TYPE, REACT_FORWARD_REF_TYPE, REACT_SUSPENSE_TYPE, REACT_MEMO_TYPE, REACT_LAZY_TYPE, REACT_ACTIVITY_TYPE, REACT_VIEW_TRANSITION_TYPE, MAYBE_ITERATOR_SYMBOL, hasOwnProperty, assign, userProvidedKeyEscapeRegex, Children, $Activity, $Children, $Fragment, $Profiler, $StrictMode, $Suspense, $ViewTransition, $__SERVER_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, $cache = function(fn) {
  return function() {
    var dispatcher = ReactSharedInternals.A;
    if (!dispatcher)
      return fn.apply(null, arguments);
    var fnMap = dispatcher.getCacheForType(createCacheRoot);
    dispatcher = fnMap.get(fn);
    dispatcher === undefined && (dispatcher = createCacheNode(), fnMap.set(fn, dispatcher));
    fnMap = 0;
    for (var l = arguments.length;fnMap < l; fnMap++) {
      var arg = arguments[fnMap];
      if (typeof arg === "function" || typeof arg === "object" && arg !== null) {
        var objectCache = dispatcher.o;
        objectCache === null && (dispatcher.o = objectCache = new WeakMap);
        dispatcher = objectCache.get(arg);
        dispatcher === undefined && (dispatcher = createCacheNode(), objectCache.set(arg, dispatcher));
      } else
        objectCache = dispatcher.p, objectCache === null && (dispatcher.p = objectCache = new Map), dispatcher = objectCache.get(arg), dispatcher === undefined && (dispatcher = createCacheNode(), objectCache.set(arg, dispatcher));
    }
    if (dispatcher.s === 1)
      return dispatcher.v;
    if (dispatcher.s === 2)
      throw dispatcher.v;
    try {
      var result = fn.apply(null, arguments);
      fnMap = dispatcher;
      fnMap.s = 1;
      return fnMap.v = result;
    } catch (error) {
      throw result = dispatcher, result.s = 2, result.v = error, error;
    }
  };
}, $cacheSignal = function() {
  var dispatcher = ReactSharedInternals.A;
  return dispatcher ? dispatcher.cacheSignal() : null;
}, $captureOwnerStack = function() {
  return null;
}, $cloneElement = function(element, config, children) {
  if (element === null || element === undefined)
    throw Error(formatProdErrorMessage(267, element));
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
}, $use = function(usable) {
  return ReactSharedInternals.H.use(usable);
}, $useCallback = function(callback, deps) {
  return ReactSharedInternals.H.useCallback(callback, deps);
}, $useDebugValue = function() {}, $useId = function() {
  return ReactSharedInternals.H.useId();
}, $useMemo = function(create, deps) {
  return ReactSharedInternals.H.useMemo(create, deps);
}, $version = "19.3.1";
var init_react_react_server_production = __esm(() => {
  ReactSharedInternals = { H: null, A: null };
  isArrayImpl = Array.isArray;
  REACT_ELEMENT_TYPE = Symbol.for("react.transitional.element");
  REACT_PORTAL_TYPE = Symbol.for("react.portal");
  REACT_FRAGMENT_TYPE = Symbol.for("react.fragment");
  REACT_STRICT_MODE_TYPE = Symbol.for("react.strict_mode");
  REACT_PROFILER_TYPE = Symbol.for("react.profiler");
  REACT_FORWARD_REF_TYPE = Symbol.for("react.forward_ref");
  REACT_SUSPENSE_TYPE = Symbol.for("react.suspense");
  REACT_MEMO_TYPE = Symbol.for("react.memo");
  REACT_LAZY_TYPE = Symbol.for("react.lazy");
  REACT_ACTIVITY_TYPE = Symbol.for("react.activity");
  REACT_VIEW_TRANSITION_TYPE = Symbol.for("react.view_transition");
  MAYBE_ITERATOR_SYMBOL = Symbol.iterator;
  hasOwnProperty = Object.prototype.hasOwnProperty;
  assign = Object.assign;
  userProvidedKeyEscapeRegex = /\/+/g;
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
        throw Error(formatProdErrorMessage(143));
      return children;
    }
  };
  $Activity = REACT_ACTIVITY_TYPE;
  $Children = Children;
  $Fragment = REACT_FRAGMENT_TYPE;
  $Profiler = REACT_PROFILER_TYPE;
  $StrictMode = REACT_STRICT_MODE_TYPE;
  $Suspense = REACT_SUSPENSE_TYPE;
  $ViewTransition = REACT_VIEW_TRANSITION_TYPE;
  $__SERVER_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = ReactSharedInternals;
  $isValidElement = isValidElement;
});

// examples/flight-browser-reference-proof/node_modules/react/react.react-server.js
var require_react_react_server = __commonJS(function(exports, module) {
  init_react_react_server_production();
  if (true) {
    module.exports = exports_react_react_server_production;
  }
});

// examples/flight-browser-reference-proof/node_modules/react-dom/cjs/react-dom.react-server.production.js
var exports_react_dom_react_server_production = {};
__exportCjs(exports_react_dom_react_server_production, {
  __DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: () => $__DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE,
  preconnect: () => $preconnect,
  prefetchDNS: () => $prefetchDNS,
  preinit: () => $preinit,
  preinitModule: () => $preinitModule,
  preload: () => $preload,
  preloadModule: () => $preloadModule,
  version: () => $version2
}, {
  __DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: (value2) => $__DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = value2,
  preconnect: (value2) => $preconnect = value2,
  prefetchDNS: (value2) => $prefetchDNS = value2,
  preinit: (value2) => $preinit = value2,
  preinitModule: (value2) => $preinitModule = value2,
  preload: (value2) => $preload = value2,
  preloadModule: (value2) => $preloadModule = value2,
  version: (value2) => $version2 = value2
});
function noop2() {}
function getCrossOriginStringAs(as, input) {
  if (as === "font")
    return "";
  if (typeof input === "string")
    return input === "use-credentials" ? input : "";
}
var React, Internals, $__DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, $preconnect = function(href, options) {
  typeof href === "string" && (options ? (options = options.crossOrigin, options = typeof options === "string" ? options === "use-credentials" ? options : "" : undefined) : options = null, Internals.d.C(href, options));
}, $prefetchDNS = function(href) {
  typeof href === "string" && Internals.d.D(href);
}, $preinit = function(href, options) {
  if (typeof href === "string" && options && typeof options.as === "string") {
    var as = options.as, crossOrigin = getCrossOriginStringAs(as, options.crossOrigin), integrity = typeof options.integrity === "string" ? options.integrity : undefined, fetchPriority = typeof options.fetchPriority === "string" ? options.fetchPriority : undefined;
    as === "style" ? Internals.d.S(href, typeof options.precedence === "string" ? options.precedence : undefined, {
      crossOrigin,
      integrity,
      fetchPriority
    }) : as === "script" && Internals.d.X(href, {
      crossOrigin,
      integrity,
      fetchPriority,
      nonce: typeof options.nonce === "string" ? options.nonce : undefined
    });
  }
}, $preinitModule = function(href, options) {
  if (typeof href === "string")
    if (typeof options === "object" && options !== null) {
      if (options.as == null || options.as === "script") {
        var crossOrigin = getCrossOriginStringAs(options.as, options.crossOrigin);
        Internals.d.M(href, {
          crossOrigin,
          integrity: typeof options.integrity === "string" ? options.integrity : undefined,
          nonce: typeof options.nonce === "string" ? options.nonce : undefined,
          fetchPriority: typeof options.fetchPriority === "string" ? options.fetchPriority : undefined
        });
      }
    } else
      options == null && Internals.d.M(href);
}, $preload = function(href, options) {
  if (typeof href === "string" && typeof options === "object" && options !== null && typeof options.as === "string") {
    var as = options.as, crossOrigin = getCrossOriginStringAs(as, options.crossOrigin);
    Internals.d.L(href, as, {
      crossOrigin,
      integrity: typeof options.integrity === "string" ? options.integrity : undefined,
      nonce: typeof options.nonce === "string" ? options.nonce : undefined,
      type: typeof options.type === "string" ? options.type : undefined,
      fetchPriority: typeof options.fetchPriority === "string" ? options.fetchPriority : undefined,
      referrerPolicy: typeof options.referrerPolicy === "string" ? options.referrerPolicy : undefined,
      imageSrcSet: typeof options.imageSrcSet === "string" ? options.imageSrcSet : undefined,
      imageSizes: typeof options.imageSizes === "string" ? options.imageSizes : undefined,
      media: typeof options.media === "string" ? options.media : undefined
    });
  }
}, $preloadModule = function(href, options) {
  if (typeof href === "string")
    if (options) {
      var crossOrigin = getCrossOriginStringAs(options.as, options.crossOrigin);
      Internals.d.m(href, {
        as: typeof options.as === "string" && options.as !== "script" ? options.as : undefined,
        crossOrigin,
        integrity: typeof options.integrity === "string" ? options.integrity : undefined,
        nonce: typeof options.nonce === "string" ? options.nonce : undefined,
        fetchPriority: typeof options.fetchPriority === "string" ? options.fetchPriority : undefined
      });
    } else
      Internals.d.m(href);
}, $version2 = "19.3.1";
var init_react_dom_react_server_production = __esm(() => {
  React = __toESM(require_react_react_server());
  Internals = {
    d: {
      f: noop2,
      r: function() {
        throw Error("Invalid form element. requestFormReset must be passed a form that was rendered by React.");
      },
      D: noop2,
      C: noop2,
      L: noop2,
      m: noop2,
      X: noop2,
      S: noop2,
      M: noop2
    },
    p: 0,
    findDOMNode: null
  };
  if (!React.__SERVER_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE)
    throw Error('The "react" package in this environment is not configured correctly. The "react-server" condition must be enabled in any environment that runs React Server Components.');
  $__DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = Internals;
});

// examples/flight-browser-reference-proof/node_modules/react-dom/react-dom.react-server.js
var require_react_dom_react_server = __commonJS(function(exports, module) {
  init_react_dom_react_server_production();
  if (true) {
    module.exports = exports_react_dom_react_server_production;
  }
});

// examples/flight-browser-reference-proof/node_modules/react-server-dom-parcel/cjs/react-server-dom-parcel-server.node.production.js
var require_react_server_dom_parcel_server_node_production = __commonJS(function(exports) {
  var ReactDOM = __toESM(require_react_dom_react_server());
  var React = __toESM(require_react_react_server());
  var stream = __require("stream");
  var util = __require("util");
  __require("crypto");
  var async_hooks = __require("async_hooks");
  function noop() {}
  var REACT_LEGACY_ELEMENT_TYPE = Symbol.for("react.element");
  var REACT_ELEMENT_TYPE = Symbol.for("react.transitional.element");
  var REACT_FRAGMENT_TYPE = Symbol.for("react.fragment");
  var REACT_CONTEXT_TYPE = Symbol.for("react.context");
  var REACT_FORWARD_REF_TYPE = Symbol.for("react.forward_ref");
  var REACT_SUSPENSE_TYPE = Symbol.for("react.suspense");
  var REACT_SUSPENSE_LIST_TYPE = Symbol.for("react.suspense_list");
  var REACT_MEMO_TYPE = Symbol.for("react.memo");
  var REACT_LAZY_TYPE = Symbol.for("react.lazy");
  var REACT_MEMO_CACHE_SENTINEL = Symbol.for("react.memo_cache_sentinel");
  var REACT_VIEW_TRANSITION_TYPE = Symbol.for("react.view_transition");
  var MAYBE_ITERATOR_SYMBOL = Symbol.iterator;
  function getIteratorFn(maybeIterable) {
    if (maybeIterable === null || typeof maybeIterable !== "object")
      return null;
    maybeIterable = MAYBE_ITERATOR_SYMBOL && maybeIterable[MAYBE_ITERATOR_SYMBOL] || maybeIterable["@@iterator"];
    return typeof maybeIterable === "function" ? maybeIterable : null;
  }
  var ASYNC_ITERATOR = Symbol.asyncIterator;
  var REACT_OPTIMISTIC_KEY = Symbol.for("react.optimistic_key");
  var hasOwnProperty = Object.prototype.hasOwnProperty;
  var supportsArrayBufferDetached = hasOwnProperty.call(ArrayBuffer.prototype, "detached");
  var scheduleMicrotask = queueMicrotask;
  var currentView = null;
  var writtenBytes = 0;
  var destinationHasCapacity = true;
  function writeChunk(destination, chunk) {
    if (typeof chunk === "string") {
      if (chunk.length !== 0)
        if (4096 < 3 * chunk.length)
          0 < writtenBytes && (writeToDestination(destination, currentView.subarray(0, writtenBytes)), currentView = new Uint8Array(4096), writtenBytes = 0), writeToDestination(destination, chunk);
        else {
          var target = currentView;
          0 < writtenBytes && (target = currentView.subarray(writtenBytes));
          target = textEncoder.encodeInto(chunk, target);
          var read = target.read;
          writtenBytes += target.written;
          read < chunk.length && (writeToDestination(destination, currentView.subarray(0, writtenBytes)), currentView = new Uint8Array(4096), writtenBytes = textEncoder.encodeInto(chunk.slice(read), currentView).written);
          writtenBytes === 4096 && (writeToDestination(destination, currentView), currentView = new Uint8Array(4096), writtenBytes = 0);
        }
    } else if (chunk.byteLength === 0) {
      if (supportsArrayBufferDetached && chunk.buffer.detached)
        throw Error("Cannot transport a detached buffer. This usually happens when trying to transport multiple buffer-spanning views on the same underyling buffer. Either reuse the exact same view by identity or copy the underlying buffer manually via `view.slice()`.");
    } else
      4096 < chunk.byteLength ? (0 < writtenBytes && (writeToDestination(destination, currentView.subarray(0, writtenBytes)), currentView = new Uint8Array(4096), writtenBytes = 0), writeToDestination(destination, chunk)) : (target = currentView.length - writtenBytes, target < chunk.byteLength && (target === 0 ? writeToDestination(destination, currentView) : (currentView.set(chunk.subarray(0, target), writtenBytes), writtenBytes += target, writeToDestination(destination, currentView), chunk = chunk.subarray(target)), currentView = new Uint8Array(4096), writtenBytes = 0), currentView.set(chunk, writtenBytes), writtenBytes += chunk.byteLength, writtenBytes === 4096 && (writeToDestination(destination, currentView), currentView = new Uint8Array(4096), writtenBytes = 0));
  }
  function writeToDestination(destination, view) {
    destination = destination.write(view);
    destinationHasCapacity = destinationHasCapacity && destination;
  }
  function writeChunkAndReturn(destination, chunk) {
    writeChunk(destination, chunk);
    return destinationHasCapacity;
  }
  var textEncoder = new util.TextEncoder;
  function byteLengthOfChunk(chunk) {
    return typeof chunk === "string" ? Buffer.byteLength(chunk, "utf8") : chunk.byteLength;
  }
  var CLIENT_REFERENCE_TAG$1 = Symbol.for("react.client.reference");
  var SERVER_REFERENCE_TAG = Symbol.for("react.server.reference");
  var FunctionBind = Function.prototype.bind;
  var ArraySlice = Array.prototype.slice;
  function bind() {
    var newFn = FunctionBind.apply(this, arguments);
    if (this.$$typeof === SERVER_REFERENCE_TAG) {
      var args = ArraySlice.call(arguments, 1), $$typeof = { value: SERVER_REFERENCE_TAG }, $$id = { value: this.$$id };
      args = { value: this.$$bound ? this.$$bound.concat(args) : args };
      return Object.defineProperties(newFn, {
        $$typeof,
        $$id,
        $$bound: args,
        bind: { value: bind, configurable: true }
      });
    }
    return newFn;
  }
  var serverReferenceToString = {
    value: function() {
      return "function () { [omitted code] }";
    },
    configurable: true,
    writable: true
  };
  var ReactDOMSharedInternals = ReactDOM.__DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  var previousDispatcher = ReactDOMSharedInternals.d;
  ReactDOMSharedInternals.d = {
    f: previousDispatcher.f,
    r: previousDispatcher.r,
    D: prefetchDNS,
    C: preconnect,
    L: preload,
    m: preloadModule$1,
    X: preinitScript,
    S: preinitStyle,
    M: preinitModuleScript
  };
  function prefetchDNS(href) {
    if (typeof href === "string" && href) {
      var request = resolveRequest();
      if (request) {
        var hints = request.hints, key = "D|" + href;
        hints.has(key) || (hints.add(key), emitHint(request, "D", href));
      } else
        previousDispatcher.D(href);
    }
  }
  function preconnect(href, crossOrigin) {
    if (typeof href === "string") {
      var request = resolveRequest();
      if (request) {
        var hints = request.hints, key = "C|" + (crossOrigin == null ? "null" : crossOrigin) + "|" + href;
        hints.has(key) || (hints.add(key), typeof crossOrigin === "string" ? emitHint(request, "C", [href, crossOrigin]) : emitHint(request, "C", href));
      } else
        previousDispatcher.C(href, crossOrigin);
    }
  }
  function preload(href, as, options) {
    if (typeof href === "string") {
      var request = resolveRequest();
      if (request) {
        var hints = request.hints, key = "L";
        if (as === "image" && options) {
          var imageSrcSet = options.imageSrcSet, imageSizes = options.imageSizes, uniquePart = "";
          typeof imageSrcSet === "string" && imageSrcSet !== "" ? (uniquePart += "[" + imageSrcSet + "]", typeof imageSizes === "string" && (uniquePart += "[" + imageSizes + "]")) : uniquePart += "[][]" + href;
          key += "[image]" + uniquePart;
        } else
          key += "[" + as + "]" + href;
        hints.has(key) || (hints.add(key), (options = trimOptions(options)) ? emitHint(request, "L", [href, as, options]) : emitHint(request, "L", [href, as]));
      } else
        previousDispatcher.L(href, as, options);
    }
  }
  function preloadModule$1(href, options) {
    if (typeof href === "string") {
      var request = resolveRequest();
      if (request) {
        var hints = request.hints, key = "m|" + href;
        if (hints.has(key))
          return;
        hints.add(key);
        return (options = trimOptions(options)) ? emitHint(request, "m", [href, options]) : emitHint(request, "m", href);
      }
      previousDispatcher.m(href, options);
    }
  }
  function preinitStyle(href, precedence, options) {
    if (typeof href === "string") {
      var request = resolveRequest();
      if (request) {
        var hints = request.hints, key = "S|" + href;
        if (hints.has(key))
          return;
        hints.add(key);
        return (options = trimOptions(options)) ? emitHint(request, "S", [
          href,
          typeof precedence === "string" ? precedence : 0,
          options
        ]) : typeof precedence === "string" ? emitHint(request, "S", [href, precedence]) : emitHint(request, "S", href);
      }
      previousDispatcher.S(href, precedence, options);
    }
  }
  function preinitScript(src, options) {
    if (typeof src === "string") {
      var request = resolveRequest();
      if (request) {
        var hints = request.hints, key = "X|" + src;
        if (hints.has(key))
          return;
        hints.add(key);
        return (options = trimOptions(options)) ? emitHint(request, "X", [src, options]) : emitHint(request, "X", src);
      }
      previousDispatcher.X(src, options);
    }
  }
  function preinitModuleScript(src, options) {
    if (typeof src === "string") {
      var request = resolveRequest();
      if (request) {
        var hints = request.hints, key = "M|" + src;
        if (hints.has(key))
          return;
        hints.add(key);
        return (options = trimOptions(options)) ? emitHint(request, "M", [src, options]) : emitHint(request, "M", src);
      }
      previousDispatcher.M(src, options);
    }
  }
  function trimOptions(options) {
    if (options == null)
      return null;
    var hasProperties = false, trimmed = {}, key;
    for (key in options)
      options[key] != null && (hasProperties = true, trimmed[key] = options[key]);
    return hasProperties ? trimmed : null;
  }
  function getChildFormatContext(parentContext, type, props) {
    switch (type) {
      case "img":
        type = props.src;
        var srcSet = props.srcSet;
        if (!(props.loading === "lazy" || !type && !srcSet || typeof type !== "string" && type != null || typeof srcSet !== "string" && srcSet != null || props.fetchPriority === "low" || parentContext & 3) && (typeof type !== "string" || type[4] !== ":" || type[0] !== "d" && type[0] !== "D" || type[1] !== "a" && type[1] !== "A" || type[2] !== "t" && type[2] !== "T" || type[3] !== "a" && type[3] !== "A") && (typeof srcSet !== "string" || srcSet[4] !== ":" || srcSet[0] !== "d" && srcSet[0] !== "D" || srcSet[1] !== "a" && srcSet[1] !== "A" || srcSet[2] !== "t" && srcSet[2] !== "T" || srcSet[3] !== "a" && srcSet[3] !== "A")) {
          var sizes = typeof props.sizes === "string" ? props.sizes : undefined;
          var input = props.crossOrigin;
          preload(type || "", "image", {
            imageSrcSet: srcSet,
            imageSizes: sizes,
            crossOrigin: typeof input === "string" ? input === "use-credentials" ? input : "" : undefined,
            integrity: props.integrity,
            type: props.type,
            fetchPriority: props.fetchPriority,
            referrerPolicy: props.referrerPolicy
          });
        }
        return parentContext;
      case "link":
        type = props.rel;
        srcSet = props.href;
        if (!(parentContext & 1 || props.itemProp != null || typeof type !== "string" || typeof srcSet !== "string" || srcSet === ""))
          switch (type) {
            case "preload":
              preload(srcSet, props.as, {
                crossOrigin: props.crossOrigin,
                integrity: props.integrity,
                nonce: props.nonce,
                type: props.type,
                fetchPriority: props.fetchPriority,
                referrerPolicy: props.referrerPolicy,
                imageSrcSet: props.imageSrcSet,
                imageSizes: props.imageSizes,
                media: props.media
              });
              break;
            case "modulepreload":
              preloadModule$1(srcSet, {
                as: props.as,
                crossOrigin: props.crossOrigin,
                integrity: props.integrity,
                nonce: props.nonce
              });
              break;
            case "stylesheet":
              preload(srcSet, "style", {
                crossOrigin: props.crossOrigin,
                integrity: props.integrity,
                nonce: props.nonce,
                type: props.type,
                fetchPriority: props.fetchPriority,
                referrerPolicy: props.referrerPolicy,
                media: props.media
              });
          }
        return parentContext;
      case "picture":
        return parentContext | 2;
      case "noscript":
        return parentContext | 1;
      default:
        return parentContext;
    }
  }
  var requestStorage = new async_hooks.AsyncLocalStorage;
  var TEMPORARY_REFERENCE_TAG = Symbol.for("react.temporary.reference");
  var proxyHandlers = {
    get: function(target, name, receiver) {
      switch (name) {
        case "$$typeof":
          return target.$$typeof;
        case "name":
          return;
        case "displayName":
          return;
        case "defaultProps":
          return;
        case "_debugInfo":
          return;
        case "toJSON":
          return;
        case Symbol.toPrimitive:
          return Object.prototype[Symbol.toPrimitive];
        case Symbol.toStringTag:
          return Object.prototype[Symbol.toStringTag];
        case "Provider":
          return receiver;
        case "then":
          return;
      }
      throw Error("Cannot access " + String(name) + " on the server. You cannot dot into a temporary client reference from a server component. You can only pass the value through to the client.");
    },
    set: function() {
      throw Error("Cannot assign to a temporary client reference from a server module.");
    }
  };
  function createTemporaryReference(temporaryReferences, id) {
    var reference = Object.defineProperties(function() {
      throw Error("Attempted to call a temporary Client Reference from the server but it is on the client. It's not possible to invoke a client function from the server, it can only be rendered as a Component or passed to props of a Client Component.");
    }, { $$typeof: { value: TEMPORARY_REFERENCE_TAG } });
    reference = new Proxy(reference, proxyHandlers);
    temporaryReferences.set(reference, id);
    return reference;
  }
  var SuspenseException = Error("Suspense Exception: This is not a real error! It's an implementation detail of `use` to interrupt the current render. You must either rethrow it immediately, or move the `use` call outside of the `try/catch` block. Capturing without rethrowing will lead to unexpected behavior.\n\nTo handle async errors, wrap your component in an error boundary, or call the promise's `.catch` method and pass the result to `use`.");
  function trackUsedThenable(thenableState, thenable, index) {
    index = thenableState[index];
    index === undefined ? thenableState.push(thenable) : index !== thenable && (thenable.then(noop, noop), thenable = index);
    switch (thenable.status) {
      case "fulfilled":
        return thenable.value;
      case "rejected":
        thenableState = thenable.reason;
        if (thenableState === undefined && !("reason" in thenable))
          throw Error("A rejected Promise was passed to React without a `reason` property. React threw a generic error from where the Promise was used to assist in identifying the problematic Promise. Make sure that instrumented Promises correctly set the `reason` property when setting `status` to `'rejected'`.");
        throw thenableState;
      default:
        typeof thenable.status === "string" ? thenable.then(noop, noop) : (thenableState = thenable, thenableState.status = "pending", thenableState.then(function(fulfilledValue) {
          if (thenable.status === "pending") {
            var fulfilledThenable = thenable;
            fulfilledThenable.status = "fulfilled";
            fulfilledThenable.value = fulfilledValue;
          }
        }, function(error) {
          if (thenable.status === "pending") {
            var rejectedThenable = thenable;
            rejectedThenable.status = "rejected";
            rejectedThenable.reason = error;
          }
        }));
        switch (thenable.status) {
          case "fulfilled":
            return thenable.value;
          case "rejected":
            throw thenable.reason;
        }
        suspendedThenable = thenable;
        throw SuspenseException;
    }
  }
  var suspendedThenable = null;
  function getSuspendedThenable() {
    if (suspendedThenable === null)
      throw Error("Expected a suspended thenable. This is a bug in React. Please file an issue.");
    var thenable = suspendedThenable;
    suspendedThenable = null;
    return thenable;
  }
  var currentRequest$1 = null;
  var thenableIndexCounter = 0;
  var thenableState = null;
  function getThenableStateAfterSuspending() {
    var state = thenableState || [];
    thenableState = null;
    return state;
  }
  var HooksDispatcher = {
    readContext: unsupportedContext,
    use,
    useCallback: function(callback) {
      return callback;
    },
    useContext: unsupportedContext,
    useEffect: unsupportedHook,
    useImperativeHandle: unsupportedHook,
    useLayoutEffect: unsupportedHook,
    useInsertionEffect: unsupportedHook,
    useMemo: function(nextCreate) {
      return nextCreate();
    },
    useReducer: unsupportedHook,
    useRef: unsupportedHook,
    useState: unsupportedHook,
    useDebugValue: function() {},
    useDeferredValue: unsupportedHook,
    useTransition: unsupportedHook,
    useSyncExternalStore: unsupportedHook,
    useId,
    useHostTransitionStatus: unsupportedHook,
    useFormState: unsupportedHook,
    useActionState: unsupportedHook,
    useOptimistic: unsupportedHook,
    useMemoCache: function(size) {
      for (var data = Array(size), i = 0;i < size; i++)
        data[i] = REACT_MEMO_CACHE_SENTINEL;
      return data;
    },
    useCacheRefresh: function() {
      return unsupportedRefresh;
    },
    useEffectEvent: unsupportedHook
  };
  function unsupportedHook() {
    throw Error("This Hook is not supported in Server Components.");
  }
  function unsupportedRefresh() {
    throw Error("Refreshing the cache is not supported in Server Components.");
  }
  function unsupportedContext() {
    throw Error("Cannot read a Client Context from a Server Component.");
  }
  function useId() {
    if (currentRequest$1 === null)
      throw Error("useId can only be used while React is rendering");
    var id = currentRequest$1.identifierCount++;
    return "_" + currentRequest$1.identifierPrefix + "S_" + id.toString(32) + "_";
  }
  function use(usable) {
    if (usable !== null && typeof usable === "object" || typeof usable === "function") {
      if (typeof usable.then === "function") {
        var index = thenableIndexCounter;
        thenableIndexCounter += 1;
        thenableState === null && (thenableState = []);
        return trackUsedThenable(thenableState, usable, index);
      }
      usable.$$typeof === REACT_CONTEXT_TYPE && unsupportedContext();
    }
    if (usable.$$typeof === CLIENT_REFERENCE_TAG$1) {
      if (usable.value != null && usable.value.$$typeof === REACT_CONTEXT_TYPE)
        throw Error("Cannot read a Client Context from a Server Component.");
      throw Error("Cannot use() an already resolved Client Reference.");
    }
    throw Error("An unsupported type was passed to use(): " + String(usable));
  }
  var DefaultAsyncDispatcher = {
    getCacheForType: function(resourceType) {
      var JSCompiler_inline_result = (JSCompiler_inline_result = resolveRequest()) ? JSCompiler_inline_result.cache : new Map;
      var entry = JSCompiler_inline_result.get(resourceType);
      entry === undefined && (entry = resourceType(), JSCompiler_inline_result.set(resourceType, entry));
      return entry;
    },
    cacheSignal: function() {
      var request = resolveRequest();
      return request ? request.cacheController.signal : null;
    }
  };
  var ReactSharedInternalsServer = React.__SERVER_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  if (!ReactSharedInternalsServer)
    throw Error('The "react" package in this environment is not configured correctly. The "react-server" condition must be enabled in any environment that runs React Server Components.');
  var isArrayImpl = Array.isArray;
  var getPrototypeOf = Object.getPrototypeOf;
  function objectName(object) {
    object = Object.prototype.toString.call(object);
    return object.slice(8, object.length - 1);
  }
  function describeValueForErrorMessage(value) {
    switch (typeof value) {
      case "string":
        return JSON.stringify(10 >= value.length ? value : value.slice(0, 10) + "...");
      case "object":
        if (isArrayImpl(value))
          return "[...]";
        if (value !== null && value.$$typeof === CLIENT_REFERENCE_TAG)
          return "client";
        value = objectName(value);
        return value === "Object" ? "{...}" : value;
      case "function":
        return value.$$typeof === CLIENT_REFERENCE_TAG ? "client" : (value = value.displayName || value.name) ? "function " + value : "function";
      default:
        return String(value);
    }
  }
  function describeElementType(type) {
    if (typeof type === "string")
      return type;
    switch (type) {
      case REACT_SUSPENSE_TYPE:
        return "Suspense";
      case REACT_SUSPENSE_LIST_TYPE:
        return "SuspenseList";
      case REACT_VIEW_TRANSITION_TYPE:
        return "ViewTransition";
    }
    if (typeof type === "object")
      switch (type.$$typeof) {
        case REACT_FORWARD_REF_TYPE:
          return describeElementType(type.render);
        case REACT_MEMO_TYPE:
          return describeElementType(type.type);
        case REACT_LAZY_TYPE:
          var payload = type._payload;
          type = type._init;
          try {
            return describeElementType(type(payload));
          } catch (x) {}
      }
    return "";
  }
  var CLIENT_REFERENCE_TAG = Symbol.for("react.client.reference");
  function describeObjectForErrorMessage(objectOrArray, expandedName) {
    var objKind = objectName(objectOrArray);
    if (objKind !== "Object" && objKind !== "Array")
      return objKind;
    objKind = -1;
    var length = 0;
    if (isArrayImpl(objectOrArray)) {
      var str = "[";
      for (var i = 0;i < objectOrArray.length; i++) {
        0 < i && (str += ", ");
        var value = objectOrArray[i];
        value = typeof value === "object" && value !== null ? describeObjectForErrorMessage(value) : describeValueForErrorMessage(value);
        "" + i === expandedName ? (objKind = str.length, length = value.length, str += value) : str = 10 > value.length && 40 > str.length + value.length ? str + value : str + "...";
      }
      str += "]";
    } else if (objectOrArray.$$typeof === REACT_ELEMENT_TYPE)
      str = "<" + describeElementType(objectOrArray.type) + "/>";
    else {
      if (objectOrArray.$$typeof === CLIENT_REFERENCE_TAG)
        return "client";
      str = "{";
      i = Object.keys(objectOrArray);
      for (value = 0;value < i.length; value++) {
        0 < value && (str += ", ");
        var name = i[value], encodedKey = JSON.stringify(name);
        str += ('"' + name + '"' === encodedKey ? name : encodedKey) + ": ";
        encodedKey = objectOrArray[name];
        encodedKey = typeof encodedKey === "object" && encodedKey !== null ? describeObjectForErrorMessage(encodedKey) : describeValueForErrorMessage(encodedKey);
        name === expandedName ? (objKind = str.length, length = encodedKey.length, str += encodedKey) : str = 10 > encodedKey.length && 40 > str.length + encodedKey.length ? str + encodedKey : str + "...";
      }
      str += "}";
    }
    return expandedName === undefined ? str : -1 < objKind && 0 < length ? (objectOrArray = " ".repeat(objKind) + "^".repeat(length), `
  ` + str + `
  ` + objectOrArray) : `
  ` + str;
  }
  var ObjectPrototype$1 = Object.prototype;
  var stringify = JSON.stringify;
  var NEXT_TWO_CHUNKS_ARE_ATOMIC = /* @__PURE__ */ Symbol();
  function defaultErrorHandler(error) {
    console.error(error);
  }
  function RequestInstance(type, model, bundlerConfig, onError, onAllReady, onFatalError, identifierPrefix, temporaryReferences) {
    if (ReactSharedInternalsServer.A !== null && ReactSharedInternalsServer.A !== DefaultAsyncDispatcher)
      throw Error("Currently React only supports one RSC renderer at a time.");
    ReactSharedInternalsServer.A = DefaultAsyncDispatcher;
    var abortSet = new Set, pingedTasks = [], hints = new Set;
    this.type = type;
    this.status = 10;
    this.flushScheduled = false;
    this.destination = this.fatalError = null;
    this.bundlerConfig = bundlerConfig;
    this.cache = new Map;
    this.cacheController = new AbortController;
    this.pendingChunks = this.nextChunkId = 0;
    this.hints = hints;
    this.abortableTasks = abortSet;
    this.pingedTasks = pingedTasks;
    this.completedImportChunks = [];
    this.completedHintChunks = [];
    this.completedRegularChunks = [];
    this.completedErrorChunks = [];
    this.writtenSymbols = new Map;
    this.writtenClientReferences = new Map;
    this.writtenServerReferences = new Map;
    this.writtenObjects = new WeakMap;
    this.writtenImportStrings = new Map;
    this.writtenImportStringsSize = 0;
    this.temporaryReferences = temporaryReferences;
    this.identifierPrefix = identifierPrefix || "";
    this.identifierCount = 1;
    this.taintCleanupQueue = [];
    this.onError = onError === undefined ? defaultErrorHandler : onError;
    this.onAllReady = onAllReady;
    this.onFatalError = onFatalError;
    type = createTask(this, model, null, false, 0, abortSet);
    pingedTasks.push(type);
  }
  var currentRequest = null;
  function resolveRequest() {
    if (currentRequest)
      return currentRequest;
    var store = requestStorage.getStore();
    return store ? store : null;
  }
  function serializeThenable(request, task, thenable) {
    switch (thenable.status) {
      case "fulfilled":
        return task = createTask(request, thenable, task.keyPath, task.implicitSlot, task.formatContext, request.abortableTasks), task.model = thenable.value, pingTask(request, task), task.id;
      case "rejected":
        return task = createTask(request, thenable, task.keyPath, task.implicitSlot, task.formatContext, request.abortableTasks), erroredTask(request, task, thenable.reason), task.id;
      default:
        var newTask$12 = createTask(request, thenable, task.keyPath, task.implicitSlot, task.formatContext, request.abortableTasks);
        if (request.status === 12)
          return request.abortableTasks.delete(newTask$12), request.type === 21 ? (haltTask(newTask$12), finishHaltedTask(newTask$12, request)) : (task = request.fatalError, abortTask(newTask$12), finishAbortedTask(newTask$12, request, task)), newTask$12.id;
        typeof thenable.status !== "string" && (thenable.status = "pending", thenable.then(function(fulfilledValue) {
          thenable.status === "pending" && (thenable.status = "fulfilled", thenable.value = fulfilledValue);
        }, function(error) {
          thenable.status === "pending" && (thenable.status = "rejected", thenable.reason = error);
        }));
        thenable.then(function(value) {
          newTask$12.model = value;
          pingTask(request, newTask$12);
        }, function(reason) {
          newTask$12.status === 0 && (erroredTask(request, newTask$12, reason), enqueueFlush(request));
        });
        return newTask$12.id;
    }
  }
  function serializeReadableStream(request, task, stream) {
    function progress(entry) {
      if (streamTask.status === 0)
        if (entry.done)
          streamTask.status = 1, entry = streamTask.id.toString(16) + `:C
`, request.completedRegularChunks.push(entry), request.abortableTasks.delete(streamTask), request.cacheController.signal.removeEventListener("abort", abortStream), enqueueFlush(request), callOnAllReadyIfReady(request);
        else
          try {
            request.pendingChunks++, streamTask.model = entry.value, isByteStream ? emitTypedArrayChunk(request, streamTask.id, "b", streamTask.model, false) : tryStreamTask(request, streamTask), enqueueFlush(request), reader.read().then(progress, error);
          } catch (x$13) {
            error(x$13);
          }
    }
    function error(reason) {
      streamTask.status === 0 && (request.cacheController.signal.removeEventListener("abort", abortStream), erroredTask(request, streamTask, reason), enqueueFlush(request), reader.cancel(reason).then(error, error));
    }
    function abortStream() {
      if (streamTask.status === 0) {
        var signal = request.cacheController.signal;
        signal.removeEventListener("abort", abortStream);
        signal = signal.reason;
        request.type === 21 ? (request.abortableTasks.delete(streamTask), haltTask(streamTask), finishHaltedTask(streamTask, request)) : (erroredTask(request, streamTask, signal), enqueueFlush(request));
        reader.cancel(signal).then(error, error);
      }
    }
    var supportsBYOB = stream.supportsBYOB;
    if (supportsBYOB === undefined)
      try {
        stream.getReader({ mode: "byob" }).releaseLock(), supportsBYOB = true;
      } catch (x) {
        supportsBYOB = false;
      }
    var isByteStream = supportsBYOB, reader = stream.getReader(), streamTask = createTask(request, task.model, task.keyPath, task.implicitSlot, task.formatContext, request.abortableTasks);
    request.pendingChunks++;
    task = streamTask.id.toString(16) + ":" + (isByteStream ? "r" : "R") + `
`;
    request.completedRegularChunks.push(task);
    request.cacheController.signal.addEventListener("abort", abortStream);
    reader.read().then(progress, error);
    return serializeByValueID(streamTask.id);
  }
  function serializeAsyncIterable(request, task, iterable, iterator) {
    function progress(entry) {
      if (streamTask.status === 0)
        if (entry.done) {
          streamTask.status = 1;
          if (entry.value === undefined)
            var endStreamRow = streamTask.id.toString(16) + `:C
`;
          else
            try {
              var chunkId = outlineModelWithFormatContext(request, entry.value, 0);
              endStreamRow = streamTask.id.toString(16) + ":C" + stringify(serializeByValueID(chunkId)) + `
`;
            } catch (x) {
              error(x);
              return;
            }
          request.completedRegularChunks.push(endStreamRow);
          request.abortableTasks.delete(streamTask);
          request.cacheController.signal.removeEventListener("abort", abortIterable);
          enqueueFlush(request);
          callOnAllReadyIfReady(request);
        } else
          try {
            streamTask.model = entry.value, request.pendingChunks++, tryStreamTask(request, streamTask), enqueueFlush(request), iterator.next().then(progress, error);
          } catch (x$14) {
            error(x$14);
          }
    }
    function error(reason) {
      streamTask.status === 0 && (request.cacheController.signal.removeEventListener("abort", abortIterable), erroredTask(request, streamTask, reason), enqueueFlush(request), typeof iterator.throw === "function" && iterator.throw(reason).then(noop, noop));
    }
    function abortIterable() {
      if (streamTask.status === 0) {
        var signal = request.cacheController.signal;
        signal.removeEventListener("abort", abortIterable);
        var reason = signal.reason;
        request.type === 21 ? (request.abortableTasks.delete(streamTask), haltTask(streamTask), finishHaltedTask(streamTask, request)) : (erroredTask(request, streamTask, signal.reason), enqueueFlush(request));
        typeof iterator.throw === "function" && iterator.throw(reason).then(noop, noop);
      }
    }
    iterable = iterable === iterator;
    var streamTask = createTask(request, task.model, task.keyPath, task.implicitSlot, task.formatContext, request.abortableTasks);
    request.pendingChunks++;
    task = streamTask.id.toString(16) + ":" + (iterable ? "x" : "X") + `
`;
    request.completedRegularChunks.push(task);
    request.cacheController.signal.addEventListener("abort", abortIterable);
    iterator.next().then(progress, error);
    return serializeByValueID(streamTask.id);
  }
  function emitHint(request, code, model) {
    model = stringify(model);
    request.completedHintChunks.push(":H" + code + model + `
`);
    enqueueFlush(request);
  }
  function readThenable(thenable) {
    if (thenable.status === "fulfilled")
      return thenable.value;
    if (thenable.status === "rejected")
      throw thenable.reason;
    throw thenable;
  }
  function createLazyWrapperAroundWakeable(request, task, wakeable) {
    switch (wakeable.status) {
      case "fulfilled":
        return wakeable.value;
      case "rejected":
        break;
      default:
        typeof wakeable.status !== "string" && (wakeable.status = "pending", wakeable.then(function(fulfilledValue) {
          wakeable.status === "pending" && (wakeable.status = "fulfilled", wakeable.value = fulfilledValue);
        }, function(error) {
          wakeable.status === "pending" && (wakeable.status = "rejected", wakeable.reason = error);
        }));
    }
    return { $$typeof: REACT_LAZY_TYPE, _payload: wakeable, _init: readThenable };
  }
  function voidHandler() {}
  function processServerComponentReturnValue(request, task, Component, result) {
    if (typeof result !== "object" || result === null || result.$$typeof === CLIENT_REFERENCE_TAG$1)
      return result;
    if (typeof result.then === "function")
      return createLazyWrapperAroundWakeable(request, task, result);
    var iteratorFn = getIteratorFn(result);
    return iteratorFn ? (request = {}, request[Symbol.iterator] = function() {
      return iteratorFn.call(result);
    }, request) : typeof result[ASYNC_ITERATOR] !== "function" || typeof ReadableStream === "function" && result instanceof ReadableStream ? result : (request = {}, request[ASYNC_ITERATOR] = function() {
      return result[ASYNC_ITERATOR]();
    }, request);
  }
  function renderFunctionComponent(request, task, key, Component, props) {
    var prevThenableState = task.thenableState;
    task.thenableState = null;
    thenableIndexCounter = 0;
    thenableState = prevThenableState;
    props = Component(props, undefined);
    if (request.status === 12)
      throw typeof props === "object" && props !== null && typeof props.then === "function" && props.$$typeof !== CLIENT_REFERENCE_TAG$1 && props.then(voidHandler, voidHandler), null;
    props = processServerComponentReturnValue(request, task, Component, props);
    Component = task.keyPath;
    prevThenableState = task.implicitSlot;
    key !== null ? task.keyPath = key === REACT_OPTIMISTIC_KEY || Component === REACT_OPTIMISTIC_KEY ? REACT_OPTIMISTIC_KEY : Component === null ? key : Component + "," + key : Component === null && (task.implicitSlot = true);
    request = renderModelDestructive(request, task, emptyRoot, "", props);
    task.keyPath = Component;
    task.implicitSlot = prevThenableState;
    return request;
  }
  function renderFragment(request, task, children) {
    return task.keyPath !== null ? (request = [
      REACT_ELEMENT_TYPE,
      REACT_FRAGMENT_TYPE,
      task.keyPath,
      { children }
    ], task.implicitSlot ? [request] : request) : children;
  }
  var serializedSize = 0;
  function deferTask(request, task) {
    task = createTask(request, task.model, task.keyPath, task.implicitSlot, task.formatContext, request.abortableTasks);
    pingTask(request, task);
    return serializeLazyID(task.id);
  }
  function renderElement(request, task, type, key, ref, props) {
    if (ref !== null && ref !== undefined)
      throw Error("Refs cannot be used in Server Components, nor passed to Client Components.");
    if (typeof type === "function" && type.$$typeof !== CLIENT_REFERENCE_TAG$1 && type.$$typeof !== TEMPORARY_REFERENCE_TAG)
      return renderFunctionComponent(request, task, key, type, props);
    if (type === REACT_FRAGMENT_TYPE && key === null)
      return type = task.implicitSlot, task.keyPath === null && (task.implicitSlot = true), props = renderModelDestructive(request, task, emptyRoot, "", props.children), task.implicitSlot = type, props;
    if (type != null && typeof type === "object" && type.$$typeof !== CLIENT_REFERENCE_TAG$1)
      switch (type.$$typeof) {
        case REACT_LAZY_TYPE:
          var init = type._init;
          type = init(type._payload);
          if (request.status === 12)
            throw null;
          return renderElement(request, task, type, key, ref, props);
        case REACT_FORWARD_REF_TYPE:
          return renderFunctionComponent(request, task, key, type.render, props);
        case REACT_MEMO_TYPE:
          return renderElement(request, task, type.type, key, ref, props);
      }
    else
      typeof type === "string" && (ref = task.formatContext, init = getChildFormatContext(ref, type, props), ref !== init && props.children != null && outlineModelWithFormatContext(request, props.children, init));
    request = key;
    key = task.keyPath;
    request === null ? request = key : key !== null && (request = key === REACT_OPTIMISTIC_KEY || request === REACT_OPTIMISTIC_KEY ? REACT_OPTIMISTIC_KEY : key + "," + request);
    props = [REACT_ELEMENT_TYPE, type, request, props];
    task = task.implicitSlot && request !== null ? [props] : props;
    return task;
  }
  function pingTask(request, task) {
    var pingedTasks = request.pingedTasks;
    pingedTasks.push(task);
    pingedTasks.length === 1 && (request.flushScheduled = request.destination !== null, request.type === 21 || request.status === 10 ? scheduleMicrotask(function() {
      return performWork(request);
    }) : setImmediate(function() {
      return performWork(request);
    }));
  }
  function createTask(request, model, keyPath, implicitSlot, formatContext, abortSet) {
    return createTaskWithID(request, request.nextChunkId++, model, keyPath, implicitSlot, formatContext, abortSet);
  }
  function createTaskWithID(request, id, model, keyPath, implicitSlot, formatContext, abortSet) {
    request.pendingChunks++;
    typeof model !== "object" || model === null || keyPath !== null || implicitSlot || request.writtenObjects.set(model, serializeByValueID(id));
    var task = {
      id,
      status: 0,
      model,
      keyPath,
      implicitSlot,
      formatContext,
      ping: function() {
        return pingTask(request, task);
      },
      thenableState: null
    };
    abortSet.add(task);
    return task;
  }
  function resolveModel(request, task, parent, parentPropertyName, value) {
    var jsonValue = value;
    value !== null && typeof value === "object" && typeof value.toJSON === "function" && (jsonValue = value.toJSON(parentPropertyName));
    serializedSize += parentPropertyName.length;
    value = task.keyPath;
    var prevImplicitSlot = task.implicitSlot;
    try {
      var JSCompiler_inline_result = renderModelDestructive(request, task, parent, parentPropertyName, jsonValue);
    } catch (thrownValue) {
      parent = task.model, parent = typeof parent === "object" && parent !== null && (parent.$$typeof === REACT_ELEMENT_TYPE || parent.$$typeof === REACT_LAZY_TYPE), request.status === 12 ? (task.status = 3, request.type === 21 ? (value = request.nextChunkId++, value = parent ? serializeLazyID(value) : serializeByValueID(value), JSCompiler_inline_result = value) : (value = request.fatalError, JSCompiler_inline_result = parent ? serializeLazyID(value) : serializeByValueID(value))) : (parentPropertyName = thrownValue === SuspenseException ? getSuspendedThenable() : thrownValue, typeof parentPropertyName === "object" && parentPropertyName !== null && typeof parentPropertyName.then === "function" ? (jsonValue = createTask(request, task.model, task.keyPath, task.implicitSlot, task.formatContext, request.abortableTasks), JSCompiler_inline_result = jsonValue.ping, parentPropertyName.then(JSCompiler_inline_result, JSCompiler_inline_result), jsonValue.thenableState = getThenableStateAfterSuspending(), task.keyPath = value, task.implicitSlot = prevImplicitSlot, JSCompiler_inline_result = parent ? serializeLazyID(jsonValue.id) : serializeByValueID(jsonValue.id)) : (task.keyPath = value, task.implicitSlot = prevImplicitSlot, request.pendingChunks++, value = request.nextChunkId++, prevImplicitSlot = logRecoverableError(request, parentPropertyName, task), emitErrorChunk(request, value, prevImplicitSlot), JSCompiler_inline_result = parent ? serializeLazyID(value) : serializeByValueID(value)));
    }
    value = JSCompiler_inline_result;
    if (value === null || typeof value !== "object")
      return value;
    if (isArrayImpl(value)) {
      var resolved$16 = [];
      for (prevImplicitSlot = 0;prevImplicitSlot < value.length; prevImplicitSlot++)
        resolved$16[prevImplicitSlot] = resolveModel(request, task, value, "" + prevImplicitSlot, value[prevImplicitSlot]);
      return resolved$16;
    }
    prevImplicitSlot = {};
    for (resolved$16 in value)
      hasOwnProperty.call(value, resolved$16) && (parent = resolveModel(request, task, value, resolved$16, value[resolved$16]), resolved$16 === "__proto__" ? Object.defineProperty(prevImplicitSlot, resolved$16, {
        value: parent,
        enumerable: true,
        writable: true,
        configurable: true
      }) : prevImplicitSlot[resolved$16] = parent);
    return prevImplicitSlot;
  }
  function serializeByValueID(id) {
    return "$" + id.toString(16);
  }
  function serializeLazyID(id) {
    return "$L" + id.toString(16);
  }
  function encodeReferenceChunk(request, id, reference) {
    request = stringify(reference);
    return id.toString(16) + ":" + request + `
`;
  }
  function serializeClientReference(request, parent, parentPropertyName, clientReference) {
    var clientReferenceKey = clientReference.$$id + "#" + clientReference.$$name, writtenClientReferences = request.writtenClientReferences, existingId = writtenClientReferences.get(clientReferenceKey);
    if (existingId !== undefined)
      return parent[0] === REACT_ELEMENT_TYPE && parentPropertyName === "1" ? serializeLazyID(existingId) : serializeByValueID(existingId);
    try {
      var JSCompiler_inline_result = clientReference.$$importMap ? [
        clientReference.$$id,
        clientReference.$$name,
        clientReference.$$bundles,
        clientReference.$$importMap
      ] : [
        clientReference.$$id,
        clientReference.$$name,
        clientReference.$$bundles
      ];
      var copy = transformImportMetadata(request, JSCompiler_inline_result, 0);
      if (copy !== NOT_PLAIN_IMPORT_METADATA)
        var JSCompiler_temp = stringify(copy);
      else
        b: {
          clientReference = importStringRequest;
          importStringRequest = request;
          try {
            JSCompiler_temp = stringify(JSCompiler_inline_result, importMetadataReplacer);
            break b;
          } finally {
            importStringRequest = clientReference;
          }
          JSCompiler_temp = undefined;
        }
      var JSCompiler_inline_result$jscomp$0 = JSCompiler_temp;
      request.pendingChunks++;
      var importId = request.nextChunkId++, processedChunk = importId.toString(16) + ":I" + JSCompiler_inline_result$jscomp$0 + `
`;
      request.completedImportChunks.push(processedChunk);
      writtenClientReferences.set(clientReferenceKey, importId);
      return parent[0] === REACT_ELEMENT_TYPE && parentPropertyName === "1" ? serializeLazyID(importId) : serializeByValueID(importId);
    } catch (x) {
      return request.pendingChunks++, parent = request.nextChunkId++, parentPropertyName = logRecoverableError(request, x, null), emitErrorChunk(request, parent, parentPropertyName), serializeByValueID(parent);
    }
  }
  function outlineModelWithFormatContext(request, value, formatContext) {
    value = createTask(request, value, null, false, formatContext, request.abortableTasks);
    retryTask(request, value);
    return value.id;
  }
  function serializeTypedArray(request, tag, typedArray) {
    request.pendingChunks++;
    var bufferId = request.nextChunkId++;
    emitTypedArrayChunk(request, bufferId, tag, typedArray, false);
    return serializeByValueID(bufferId);
  }
  function serializeBlob(request, blob) {
    function progress(entry) {
      if (newTask.status === 0)
        if (entry.done)
          request.cacheController.signal.removeEventListener("abort", abortBlob), pingTask(request, newTask);
        else
          return model.push(entry.value), reader.read().then(progress).catch(error);
    }
    function error(reason) {
      newTask.status === 0 && (request.cacheController.signal.removeEventListener("abort", abortBlob), erroredTask(request, newTask, reason), enqueueFlush(request), reader.cancel(reason).then(error, error));
    }
    function abortBlob() {
      if (newTask.status === 0) {
        var signal = request.cacheController.signal;
        signal.removeEventListener("abort", abortBlob);
        signal = signal.reason;
        request.type === 21 ? (request.abortableTasks.delete(newTask), haltTask(newTask), finishHaltedTask(newTask, request)) : (erroredTask(request, newTask, signal), enqueueFlush(request));
        reader.cancel(signal).then(error, error);
      }
    }
    var model = [blob.type], newTask = createTask(request, model, null, false, 0, request.abortableTasks), reader = blob.stream().getReader();
    request.cacheController.signal.addEventListener("abort", abortBlob);
    reader.read().then(progress).catch(error);
    return "$B" + newTask.id.toString(16);
  }
  function escapeStringValue(value) {
    return value[0] === "$" ? "$" + value : value;
  }
  function serializeImportString(request, value) {
    if (16 > value.length)
      return escapeStringValue(value);
    var writtenStrings = request.writtenImportStrings, existing = writtenStrings.get(value);
    if (existing !== undefined)
      return existing;
    existing = request.writtenImportStringsSize + value.length;
    if (32768 < existing)
      return escapeStringValue(value);
    request.writtenImportStringsSize = existing;
    request.pendingChunks++;
    existing = request.nextChunkId++;
    var json = stringify(escapeStringValue(value));
    request.completedImportChunks.push(existing.toString(16) + ":" + json + `
`);
    request = serializeByValueID(existing);
    writtenStrings.set(value, request);
    return request;
  }
  var modelRoot = false;
  function renderModelDestructive(request, task, parent, parentPropertyName, value) {
    task.model = value;
    if (value === REACT_ELEMENT_TYPE)
      return "$";
    if (value === null)
      return null;
    if (typeof value === "object") {
      switch (value.$$typeof) {
        case REACT_ELEMENT_TYPE:
          var elementReference = null, writtenObjects = request.writtenObjects;
          if (task.keyPath === null && !task.implicitSlot) {
            var existingReference = writtenObjects.get(value);
            if (existingReference !== undefined)
              if (modelRoot === value)
                modelRoot = null;
              else
                return existingReference;
            else
              parentPropertyName.indexOf(":") === -1 && (parent = writtenObjects.get(parent), parent !== undefined && (elementReference = parent + ":" + parentPropertyName, writtenObjects.set(value, elementReference)));
          }
          if (3200 < serializedSize)
            return deferTask(request, task);
          parentPropertyName = value.props;
          parent = parentPropertyName.ref;
          request = renderElement(request, task, value.type, value.key, parent !== undefined ? parent : null, parentPropertyName);
          typeof request === "object" && request !== null && elementReference !== null && (writtenObjects.has(request) || writtenObjects.set(request, elementReference));
          return request;
        case REACT_LAZY_TYPE:
          if (3200 < serializedSize)
            return deferTask(request, task);
          task.thenableState = null;
          elementReference = value._init;
          value = elementReference(value._payload);
          if (request.status === 12)
            throw null;
          return renderModelDestructive(request, task, parent, parentPropertyName, value);
        case REACT_LEGACY_ELEMENT_TYPE:
          throw Error(`A React Element from an older version of React was rendered. This is not supported. It can happen if:
- Multiple copies of the "react" package is used.
- A library pre-bundled an old copy of "react" or "react/jsx-runtime".
- A compiler tries to "inline" JSX instead of using the runtime.`);
      }
      if (value.$$typeof === CLIENT_REFERENCE_TAG$1)
        return serializeClientReference(request, parent, parentPropertyName, value);
      if (request.temporaryReferences !== undefined && (elementReference = request.temporaryReferences.get(value), elementReference !== undefined))
        return "$T" + elementReference;
      elementReference = request.writtenObjects;
      writtenObjects = elementReference.get(value);
      if (typeof value.then === "function") {
        if (writtenObjects !== undefined) {
          if (task.keyPath !== null || task.implicitSlot)
            return "$@" + serializeThenable(request, task, value).toString(16);
          if (modelRoot === value)
            modelRoot = null;
          else
            return writtenObjects;
        }
        request = "$@" + serializeThenable(request, task, value).toString(16);
        elementReference.set(value, request);
        return request;
      }
      if (writtenObjects !== undefined)
        if (modelRoot === value) {
          if (writtenObjects !== serializeByValueID(task.id))
            return writtenObjects;
          modelRoot = null;
        } else
          return writtenObjects;
      else if (parentPropertyName.indexOf(":") === -1 && (writtenObjects = elementReference.get(parent), writtenObjects !== undefined)) {
        existingReference = parentPropertyName;
        if (isArrayImpl(parent) && parent[0] === REACT_ELEMENT_TYPE)
          switch (parentPropertyName) {
            case "1":
              existingReference = "type";
              break;
            case "2":
              existingReference = "key";
              break;
            case "3":
              existingReference = "props";
              break;
            case "4":
              existingReference = "_owner";
          }
        elementReference.set(value, writtenObjects + ":" + existingReference);
      }
      if (isArrayImpl(value))
        return renderFragment(request, task, value);
      if (value instanceof Map)
        return value = Array.from(value), "$Q" + outlineModelWithFormatContext(request, value, 0).toString(16);
      if (value instanceof Set)
        return value = Array.from(value), "$W" + outlineModelWithFormatContext(request, value, 0).toString(16);
      if (typeof FormData === "function" && value instanceof FormData)
        return value = Array.from(value.entries()), "$K" + outlineModelWithFormatContext(request, value, 0).toString(16);
      if (value instanceof Error)
        return "$Z";
      if (value instanceof ArrayBuffer)
        return serializeTypedArray(request, "A", new Uint8Array(value));
      if (value instanceof Int8Array)
        return serializeTypedArray(request, "O", value);
      if (value instanceof Uint8Array)
        return serializeTypedArray(request, "o", value);
      if (value instanceof Uint8ClampedArray)
        return serializeTypedArray(request, "U", value);
      if (value instanceof Int16Array)
        return serializeTypedArray(request, "S", value);
      if (value instanceof Uint16Array)
        return serializeTypedArray(request, "s", value);
      if (value instanceof Int32Array)
        return serializeTypedArray(request, "L", value);
      if (value instanceof Uint32Array)
        return serializeTypedArray(request, "l", value);
      if (value instanceof Float32Array)
        return serializeTypedArray(request, "G", value);
      if (value instanceof Float64Array)
        return serializeTypedArray(request, "g", value);
      if (value instanceof BigInt64Array)
        return serializeTypedArray(request, "M", value);
      if (value instanceof BigUint64Array)
        return serializeTypedArray(request, "m", value);
      if (value instanceof DataView)
        return serializeTypedArray(request, "V", value);
      if (typeof Blob === "function" && value instanceof Blob)
        return serializeBlob(request, value);
      if (elementReference = getIteratorFn(value))
        return parentPropertyName = elementReference.call(value), parentPropertyName === value ? (value = Array.from(parentPropertyName), "$i" + outlineModelWithFormatContext(request, value, 0).toString(16)) : renderFragment(request, task, Array.from(parentPropertyName));
      if (typeof ReadableStream === "function" && value instanceof ReadableStream)
        return serializeReadableStream(request, task, value);
      elementReference = value[ASYNC_ITERATOR];
      if (typeof elementReference === "function")
        return task.keyPath !== null ? (request = [
          REACT_ELEMENT_TYPE,
          REACT_FRAGMENT_TYPE,
          task.keyPath,
          { children: value }
        ], request = task.implicitSlot ? [request] : request) : (parentPropertyName = elementReference.call(value), request = serializeAsyncIterable(request, task, value, parentPropertyName)), request;
      if (value instanceof Date)
        return "$D" + value.toJSON();
      request = getPrototypeOf(value);
      if (request !== ObjectPrototype$1 && (request === null || getPrototypeOf(request) !== null))
        throw Error("Only plain objects, and a few built-ins, can be passed to Client Components from Server Components. Classes or null prototypes are not supported." + describeObjectForErrorMessage(parent, parentPropertyName));
      return value;
    }
    if (typeof value === "string")
      return serializedSize += value.length, value[value.length - 1] === "Z" && parent[parentPropertyName] instanceof Date ? "$D" + value : 1024 <= value.length && byteLengthOfChunk !== null ? (request.pendingChunks++, task = request.nextChunkId++, emitTextChunk(request, task, value, false), serializeByValueID(task)) : escapeStringValue(value);
    if (typeof value === "boolean")
      return value;
    if (typeof value === "number")
      return Number.isFinite(value) ? value === 0 && 1 / value === -Infinity ? "$-0" : value : value === Infinity ? "$Infinity" : value === -Infinity ? "$-Infinity" : "$NaN";
    if (typeof value === "undefined")
      return "$undefined";
    if (typeof value === "function") {
      if (value.$$typeof === CLIENT_REFERENCE_TAG$1)
        return serializeClientReference(request, parent, parentPropertyName, value);
      if (value.$$typeof === SERVER_REFERENCE_TAG)
        return task = request.writtenServerReferences, parentPropertyName = task.get(value), parentPropertyName !== undefined ? request = "$h" + parentPropertyName.toString(16) : (parentPropertyName = value.$$bound, parentPropertyName = parentPropertyName === null ? null : Promise.resolve(parentPropertyName), request = outlineModelWithFormatContext(request, { id: value.$$id, bound: parentPropertyName }, 0), task.set(value, request), request = "$h" + request.toString(16)), request;
      if (request.temporaryReferences !== undefined && (request = request.temporaryReferences.get(value), request !== undefined))
        return "$T" + request;
      if (value.$$typeof === TEMPORARY_REFERENCE_TAG)
        throw Error("Could not reference an opaque temporary reference. This is likely due to misconfiguring the temporaryReferences options on the server.");
      if (/^on[A-Z]/.test(parentPropertyName))
        throw Error("Event handlers cannot be passed to Client Component props." + describeObjectForErrorMessage(parent, parentPropertyName) + `
If you need interactivity, consider converting part of this to a Client Component.`);
      throw Error('Functions cannot be passed directly to Client Components unless you explicitly expose it by marking it with "use server". Or maybe you meant to call this function rather than return it.' + describeObjectForErrorMessage(parent, parentPropertyName));
    }
    if (typeof value === "symbol") {
      task = request.writtenSymbols;
      elementReference = task.get(value);
      if (elementReference !== undefined)
        return serializeByValueID(elementReference);
      elementReference = value.description;
      if (Symbol.for(elementReference) !== value)
        throw Error("Only global symbols received from Symbol.for(...) can be passed to Client Components. The symbol Symbol.for(" + (value.description + ") cannot be found among global symbols.") + describeObjectForErrorMessage(parent, parentPropertyName));
      request.pendingChunks++;
      parentPropertyName = request.nextChunkId++;
      parent = encodeReferenceChunk(request, parentPropertyName, "$S" + elementReference);
      request.completedImportChunks.push(parent);
      task.set(value, parentPropertyName);
      return serializeByValueID(parentPropertyName);
    }
    if (typeof value === "bigint")
      return "$n" + value.toString(10);
    throw Error("Type " + typeof value + " is not supported in Client Component props." + describeObjectForErrorMessage(parent, parentPropertyName));
  }
  function logRecoverableError(request, error) {
    var prevRequest = currentRequest;
    currentRequest = null;
    try {
      var errorDigest = requestStorage.run(undefined, request.onError, error);
    } finally {
      currentRequest = prevRequest;
    }
    if (errorDigest != null && typeof errorDigest !== "string")
      throw Error('onError returned something with a type other than "string". onError should return a string and may return null or undefined but must not return anything else. It received something of type "' + typeof errorDigest + '" instead');
    return errorDigest || "";
  }
  function fatalError(request, error) {
    var onFatalError = request.onFatalError;
    onFatalError(error);
    request.destination !== null ? (request.status = 14, request.destination.destroy(error)) : (request.status = 13, request.fatalError = error);
    request.cacheController.abort(Error("The render was aborted due to a fatal error.", { cause: error }));
  }
  function emitErrorChunk(request, id, digest) {
    digest = { digest };
    id = id.toString(16) + ":E" + stringify(digest) + `
`;
    request.completedErrorChunks.push(id);
  }
  var importStringRequest = null;
  function importMetadataReplacer(key, value) {
    return typeof value === "string" ? (key = importStringRequest, key === null ? escapeStringValue(value) : serializeImportString(key, value)) : value;
  }
  var NOT_PLAIN_IMPORT_METADATA = {};
  function transformImportMetadata(request, value, depth) {
    switch (typeof value) {
      case "string":
        return serializeImportString(request, value);
      case "number":
      case "boolean":
      case "undefined":
        return value;
      case "object":
        if (value === null)
          return null;
        if (16 < depth || typeof value.toJSON === "function")
          return NOT_PLAIN_IMPORT_METADATA;
        if (isArrayImpl(value)) {
          for (var length = value.length, copy = Array(length), i = 0;i < length; i++) {
            var element = value[i];
            if (typeof element === "string")
              copy[i] = serializeImportString(request, element);
            else {
              element = transformImportMetadata(request, element, depth + 1);
              if (element === NOT_PLAIN_IMPORT_METADATA)
                return NOT_PLAIN_IMPORT_METADATA;
              copy[i] = element;
            }
          }
          return copy;
        }
        length = getPrototypeOf(value);
        if (length !== ObjectPrototype$1 && length !== null)
          return NOT_PLAIN_IMPORT_METADATA;
        length = Object.keys(value);
        copy = {};
        for (i = 0;i < length.length; i++) {
          element = length[i];
          if (element in ObjectPrototype$1)
            return NOT_PLAIN_IMPORT_METADATA;
          var element$25 = value[element];
          if (typeof element$25 === "string")
            copy[element] = serializeImportString(request, element$25);
          else {
            element$25 = transformImportMetadata(request, element$25, depth + 1);
            if (element$25 === NOT_PLAIN_IMPORT_METADATA)
              return NOT_PLAIN_IMPORT_METADATA;
            copy[element] = element$25;
          }
        }
        return copy;
      default:
        return NOT_PLAIN_IMPORT_METADATA;
    }
  }
  function emitTypedArrayChunk(request, id, tag, typedArray, debug) {
    debug ? request.pendingDebugChunks++ : request.pendingChunks++;
    a: {
      debug = new Uint8Array(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
      if (4096 < typedArray.byteLength) {
        if (typedArray.byteOffset !== 0 || typedArray.byteLength !== typedArray.buffer.byteLength || typedArray.buffer.resizable) {
          typedArray = debug.slice();
          break a;
        }
        if (!supportsArrayBufferDetached) {
          typedArray = debug.slice();
          break a;
        }
      }
      typedArray = debug;
    }
    debug = typedArray.byteLength;
    id = id.toString(16) + ":" + tag + debug.toString(16) + ",";
    request.completedRegularChunks.push(NEXT_TWO_CHUNKS_ARE_ATOMIC, id, typedArray);
  }
  function emitTextChunk(request, id, text, debug) {
    if (byteLengthOfChunk === null)
      throw Error("Existence of byteLengthOfChunk should have already been checked. This is a bug in React.");
    debug ? request.pendingDebugChunks++ : request.pendingChunks++;
    debug = byteLengthOfChunk(text);
    id = id.toString(16) + ":T" + debug.toString(16) + ",";
    request.completedRegularChunks.push(NEXT_TWO_CHUNKS_ARE_ATOMIC, id, text);
  }
  function emitChunk(request, task, value) {
    var id = task.id;
    typeof value === "string" && byteLengthOfChunk !== null ? emitTextChunk(request, id, value, false) : value instanceof ArrayBuffer ? emitTypedArrayChunk(request, id, "A", new Uint8Array(value), false) : value instanceof Int8Array ? emitTypedArrayChunk(request, id, "O", value, false) : value instanceof Uint8Array ? emitTypedArrayChunk(request, id, "o", value, false) : value instanceof Uint8ClampedArray ? emitTypedArrayChunk(request, id, "U", value, false) : value instanceof Int16Array ? emitTypedArrayChunk(request, id, "S", value, false) : value instanceof Uint16Array ? emitTypedArrayChunk(request, id, "s", value, false) : value instanceof Int32Array ? emitTypedArrayChunk(request, id, "L", value, false) : value instanceof Uint32Array ? emitTypedArrayChunk(request, id, "l", value, false) : value instanceof Float32Array ? emitTypedArrayChunk(request, id, "G", value, false) : value instanceof Float64Array ? emitTypedArrayChunk(request, id, "g", value, false) : value instanceof BigInt64Array ? emitTypedArrayChunk(request, id, "M", value, false) : value instanceof BigUint64Array ? emitTypedArrayChunk(request, id, "m", value, false) : value instanceof DataView ? emitTypedArrayChunk(request, id, "V", value, false) : (value = resolveModel(request, task, { "": value }, "", value), value = stringify(value), task = task.id.toString(16) + ":" + value + `
`, request.completedRegularChunks.push(task));
  }
  function erroredTask(request, task, error) {
    task.status = 4;
    error = logRecoverableError(request, error, task);
    emitErrorChunk(request, task.id, error);
    request.abortableTasks.delete(task);
    callOnAllReadyIfReady(request);
  }
  var emptyRoot = {};
  function retryTask(request, task) {
    if (task.status === 0) {
      task.status = 5;
      var parentSerializedSize = serializedSize;
      try {
        modelRoot = task.model;
        var resolvedModel = renderModelDestructive(request, task, emptyRoot, "", task.model);
        modelRoot = resolvedModel;
        task.keyPath = null;
        task.implicitSlot = false;
        if (typeof resolvedModel === "object" && resolvedModel !== null)
          request.writtenObjects.set(resolvedModel, serializeByValueID(task.id)), emitChunk(request, task, resolvedModel);
        else {
          var json = stringify(resolvedModel), processedChunk = task.id.toString(16) + ":" + json + `
`;
          request.completedRegularChunks.push(processedChunk);
        }
        task.status = 1;
        request.abortableTasks.delete(task);
        callOnAllReadyIfReady(request);
      } catch (thrownValue) {
        if (request.status === 12)
          if (request.abortableTasks.delete(task), task.status = 0, request.type === 21)
            haltTask(task), finishHaltedTask(task, request);
          else {
            var errorId = request.fatalError;
            abortTask(task);
            finishAbortedTask(task, request, errorId);
          }
        else {
          var x = thrownValue === SuspenseException ? getSuspendedThenable() : thrownValue;
          if (typeof x === "object" && x !== null && typeof x.then === "function") {
            task.status = 0;
            task.thenableState = getThenableStateAfterSuspending();
            var ping = task.ping;
            x.then(ping, ping);
          } else
            erroredTask(request, task, x);
        }
      } finally {
        serializedSize = parentSerializedSize;
      }
    }
  }
  function tryStreamTask(request, task) {
    var parentSerializedSize = serializedSize;
    try {
      emitChunk(request, task, task.model);
    } finally {
      serializedSize = parentSerializedSize;
    }
  }
  function performWork(request) {
    var prevDispatcher = ReactSharedInternalsServer.H;
    ReactSharedInternalsServer.H = HooksDispatcher;
    var prevRequest = currentRequest;
    currentRequest$1 = currentRequest = request;
    try {
      var pingedTasks = request.pingedTasks;
      request.pingedTasks = [];
      for (var i = 0;i < pingedTasks.length; i++)
        retryTask(request, pingedTasks[i]);
      flushCompletedChunks(request);
    } catch (error) {
      logRecoverableError(request, error, null), fatalError(request, error);
    } finally {
      ReactSharedInternalsServer.H = prevDispatcher, currentRequest$1 = null, currentRequest = prevRequest;
    }
  }
  function abortTask(task) {
    task.status === 0 && (task.status = 3);
  }
  function finishAbortedTask(task, request, errorId) {
    task.status === 3 && (errorId = serializeByValueID(errorId), task = encodeReferenceChunk(request, task.id, errorId), request.completedErrorChunks.push(task));
  }
  function haltTask(task) {
    task.status === 0 && (task.status = 3);
  }
  function finishHaltedTask(task, request) {
    task.status === 3 && request.pendingChunks--;
  }
  function flushCompletedChunks(request) {
    var destination = request.destination;
    if (destination !== null) {
      currentView = new Uint8Array(4096);
      writtenBytes = 0;
      destinationHasCapacity = true;
      try {
        for (var importsChunks = request.completedImportChunks, i = 0;i < importsChunks.length; i++)
          if (request.pendingChunks--, !writeChunkAndReturn(destination, importsChunks[i])) {
            request.destination = null;
            i++;
            break;
          }
        importsChunks.splice(0, i);
        var hintChunks = request.completedHintChunks;
        for (i = 0;i < hintChunks.length; i++)
          if (!writeChunkAndReturn(destination, hintChunks[i])) {
            request.destination = null;
            i++;
            break;
          }
        hintChunks.splice(0, i);
        var regularChunks = request.completedRegularChunks;
        for (i = 0;i < regularChunks.length; i++) {
          var item = regularChunks[i];
          importsChunks = undefined;
          if (item === NEXT_TWO_CHUNKS_ARE_ATOMIC) {
            if (i + 2 >= regularChunks.length)
              throw Error("A chunk pair is incomplete. This is a bug in React.");
            request.pendingChunks -= 2;
            writeChunk(destination, regularChunks[i + 1]);
            importsChunks = writeChunkAndReturn(destination, regularChunks[i + 2]);
            i += 2;
          } else
            request.pendingChunks--, importsChunks = writeChunkAndReturn(destination, item);
          if (!importsChunks) {
            request.destination = null;
            i++;
            break;
          }
        }
        regularChunks.splice(0, i);
        var errorChunks = request.completedErrorChunks;
        for (i = 0;i < errorChunks.length; i++)
          if (request.pendingChunks--, !writeChunkAndReturn(destination, errorChunks[i])) {
            request.destination = null;
            i++;
            break;
          }
        errorChunks.splice(0, i);
      } finally {
        request.flushScheduled = false, currentView && 0 < writtenBytes && destination.write(currentView.subarray(0, writtenBytes)), currentView = null, writtenBytes = 0, destinationHasCapacity = true;
      }
      typeof destination.flush === "function" && destination.flush();
    }
    request.pendingChunks === 0 && (12 > request.status && request.cacheController.abort(Error("This render completed successfully. All cacheSignals are now aborted to allow clean up of any unused resources.")), request.destination !== null && (request.status = 14, request.destination.end(), request.destination = null));
  }
  function startWork(request) {
    request.flushScheduled = request.destination !== null;
    scheduleMicrotask(function() {
      requestStorage.run(request, performWork, request);
    });
    setImmediate(function() {
      request.status === 10 && (request.status = 11);
    });
  }
  function enqueueFlush(request) {
    request.flushScheduled === false && request.pingedTasks.length === 0 && request.destination !== null && (request.flushScheduled = true, setImmediate(function() {
      request.flushScheduled = false;
      flushCompletedChunks(request);
    }));
  }
  function callOnAllReadyIfReady(request) {
    request.abortableTasks.size === 0 && (request = request.onAllReady, request());
  }
  function startFlowing(request, destination) {
    if (request.status === 13)
      request.status = 14, destination.destroy(request.fatalError);
    else if (request.status !== 14 && request.destination === null) {
      request.destination = destination;
      try {
        flushCompletedChunks(request);
      } catch (error) {
        logRecoverableError(request, error, null), fatalError(request, error);
      }
    }
  }
  function finishHalt(request, abortedTasks) {
    try {
      abortedTasks.forEach(function(task) {
        return finishHaltedTask(task, request);
      });
      var onAllReady = request.onAllReady;
      onAllReady();
      flushCompletedChunks(request);
    } catch (error) {
      logRecoverableError(request, error, null), fatalError(request, error);
    }
  }
  function finishAbort(request, abortedTasks, errorId) {
    try {
      abortedTasks.forEach(function(task) {
        return finishAbortedTask(task, request, errorId);
      });
      var onAllReady = request.onAllReady;
      onAllReady();
      flushCompletedChunks(request);
    } catch (error) {
      logRecoverableError(request, error, null), fatalError(request, error);
    }
  }
  function attachAbortSignal(request, signal) {
    signal.aborted ? abort(request, signal.reason) : signal.addEventListener("abort", function() {
      abort(request, signal.reason);
    }, { signal: request.cacheController.signal });
  }
  function abort(request, reason) {
    if (!(11 < request.status))
      try {
        request.status = 12;
        request.cacheController.abort(reason);
        var abortableTasks = request.abortableTasks;
        if (0 < abortableTasks.size)
          if (request.type === 21)
            abortableTasks.forEach(function(task) {
              return haltTask(task, request);
            }), setImmediate(function() {
              return finishHalt(request, abortableTasks);
            });
          else {
            var error = reason === undefined ? Error("The render was aborted by the server without a reason.") : typeof reason === "object" && reason !== null && typeof reason.then === "function" ? Error("The render was aborted by the server with a promise.") : reason, digest = logRecoverableError(request, error, null), errorId = request.nextChunkId++;
            request.fatalError = errorId;
            request.pendingChunks++;
            emitErrorChunk(request, errorId, digest, error, false, null);
            abortableTasks.forEach(function(task) {
              return abortTask(task, request, errorId);
            });
            setImmediate(function() {
              return finishAbort(request, abortableTasks, errorId);
            });
          }
        else {
          var onAllReady = request.onAllReady;
          onAllReady();
          flushCompletedChunks(request);
        }
      } catch (error$32) {
        logRecoverableError(request, error$32, null), fatalError(request, error$32);
      }
  }
  function resolveServerReference(bundlerConfig, ref) {
    var idx = ref.lastIndexOf("#"), id = ref.slice(0, idx);
    idx = ref.slice(idx + 1);
    bundlerConfig = bundlerConfig[id];
    if (!bundlerConfig)
      throw Error("Invalid server action: " + ref);
    return [id, idx, bundlerConfig];
  }
  function preloadModule(metadata) {
    metadata[3] && parcelRequire.extendImportMap(metadata[3]);
    return metadata[2].length === 0 ? null : Promise.all(metadata[2].map(function(url) {
      return parcelRequire.load(url);
    }));
  }
  function requireModule(metadata) {
    var moduleExports = parcelRequire(metadata[0]);
    if (hasOwnProperty.call(moduleExports, metadata[1]))
      return moduleExports[metadata[1]];
  }
  function appendBackingEntry(backingStore, value, key) {
    var prefix = backingStore.prefix;
    if (key.startsWith(prefix)) {
      switch (key[prefix.length]) {
        case "_":
          prefix = backingStore.referencedEntries;
          prefix === null && (prefix = backingStore.referencedEntries = []);
          prefix.push([key, value]);
          return;
        case "S":
          typeof value === "string" && (prefix = backingStore.streamChunks, prefix === null && (prefix = backingStore.streamChunks = new Map), backingStore = prefix.get(key), backingStore === undefined ? prefix.set(key, [value]) : backingStore.push(value));
          return;
      }
      typeof value === "string" ? (prefix = backingStore.stringChunks, prefix === null && (prefix = backingStore.stringChunks = new Map), prefix.set(key, value)) : (prefix = backingStore.blobs, prefix === null && (prefix = backingStore.blobs = new Map), prefix.set(key, value));
    }
  }
  function getBackingBlob(backingStore, key) {
    backingStore = backingStore.blobs;
    return backingStore === null ? undefined : backingStore.get(key);
  }
  var RESPONSE_SYMBOL = /* @__PURE__ */ Symbol();
  function ReactPromise(status, value, reason) {
    this.status = status;
    this.value = value;
    this.reason = reason;
  }
  ReactPromise.prototype = Object.create(Promise.prototype);
  Object.defineProperty(ReactPromise.prototype, "then", {
    writable: true,
    enumerable: true,
    configurable: true,
    value: function(resolve, reject) {
      switch (this.status) {
        case "resolved_model":
          initializeModelChunk(this);
      }
      switch (this.status) {
        case "fulfilled":
          if (typeof resolve === "function") {
            for (var inspectedValue = this.value, cycleProtection = 0, visited = new Set;inspectedValue instanceof ReactPromise; ) {
              cycleProtection++;
              if (inspectedValue === this || visited.has(inspectedValue) || 1000 < cycleProtection) {
                typeof reject === "function" && reject(Error("Cannot have cyclic thenables."));
                return;
              }
              visited.add(inspectedValue);
              if (inspectedValue.status === "fulfilled")
                inspectedValue = inspectedValue.value;
              else
                break;
            }
            resolve(this.value);
          }
          break;
        case "pending":
        case "blocked":
          typeof resolve === "function" && (this.value === null && (this.value = []), this.value.push(resolve));
          typeof reject === "function" && (this.reason === null && (this.reason = []), this.reason.push(reject));
          break;
        default:
          typeof reject === "function" && reject(this.reason);
      }
    }
  });
  var ObjectPrototype = Object.prototype;
  var ArrayPrototype = Array.prototype;
  function wakeChunk(response, listeners, value, chunk) {
    for (var i = 0;i < listeners.length; i++) {
      var listener = listeners[i];
      typeof listener === "function" ? listener(value) : fulfillReference(response, listener, value, chunk.reason);
    }
  }
  function rejectChunk(response, listeners, error) {
    for (var i = 0;i < listeners.length; i++) {
      var listener = listeners[i];
      typeof listener === "function" ? listener(error) : rejectReference(response, listener.handler, error);
    }
  }
  function triggerErrorOnChunk(response, chunk, error) {
    if (chunk.status !== "pending" && chunk.status !== "blocked")
      chunk.reason.error(error);
    else {
      var listeners = chunk.reason;
      chunk.status = "rejected";
      chunk.reason = error;
      listeners !== null && rejectChunk(response, listeners, error);
    }
  }
  function createResolvedModelChunk(response, value, id) {
    var $jscomp$compprop2 = {};
    return new ReactPromise("resolved_model", value, ($jscomp$compprop2.id = id, $jscomp$compprop2[RESPONSE_SYMBOL] = response, $jscomp$compprop2));
  }
  function resolveModelChunk(response, chunk, value, id) {
    if (chunk.status !== "pending")
      chunk = chunk.reason, value[0] === "C" ? chunk.close(value === "C" ? '"$undefined"' : value.slice(1)) : chunk.enqueueModel(value);
    else {
      var resolveListeners = chunk.value, rejectListeners = chunk.reason;
      chunk.status = "resolved_model";
      chunk.value = value;
      value = {};
      chunk.reason = (value.id = id, value[RESPONSE_SYMBOL] = response, value);
      if (resolveListeners !== null)
        switch (initializeModelChunk(chunk), chunk.status) {
          case "fulfilled":
            wakeChunk(response, resolveListeners, chunk.value, chunk);
            break;
          case "blocked":
          case "pending":
            if (chunk.value)
              for (response = 0;response < resolveListeners.length; response++)
                chunk.value.push(resolveListeners[response]);
            else
              chunk.value = resolveListeners;
            if (chunk.reason) {
              if (rejectListeners)
                for (resolveListeners = 0;resolveListeners < rejectListeners.length; resolveListeners++)
                  chunk.reason.push(rejectListeners[resolveListeners]);
            } else
              chunk.reason = rejectListeners;
            break;
          case "rejected":
            rejectListeners && rejectChunk(response, rejectListeners, chunk.reason);
        }
    }
  }
  function createResolvedIteratorResultChunk(response, value, done) {
    var $jscomp$compprop4 = {};
    return new ReactPromise("resolved_model", (done ? '{"done":true,"value":' : '{"done":false,"value":') + value + "}", ($jscomp$compprop4.id = -1, $jscomp$compprop4[RESPONSE_SYMBOL] = response, $jscomp$compprop4));
  }
  function resolveIteratorResultChunk(response, chunk, value, done) {
    resolveModelChunk(response, chunk, (done ? '{"done":true,"value":' : '{"done":false,"value":') + value + "}", -1);
  }
  function loadServerReference$1(response, metaData, parentObject, key) {
    function reject(error) {
      var rejectListeners = blockedPromise.reason, erroredPromise = blockedPromise;
      erroredPromise.status = "rejected";
      erroredPromise.value = null;
      erroredPromise.reason = error;
      rejectListeners !== null && rejectChunk(response, rejectListeners, error);
      rejectReference(response, handler, error);
    }
    var id = metaData.id;
    if (typeof id !== "string" || key === "then")
      return null;
    var cachedPromise = metaData.$$promise;
    if (cachedPromise !== undefined) {
      if (cachedPromise.status === "fulfilled")
        return cachedPromise = cachedPromise.value, key === "__proto__" ? null : parentObject[key] = cachedPromise;
      initializingHandler ? (id = initializingHandler, id.deps++) : id = initializingHandler = { chunk: null, value: null, reason: null, deps: 1, errored: false };
      cachedPromise.then(resolveReference.bind(null, response, id, parentObject, key), rejectReference.bind(null, response, id));
      return null;
    }
    var blockedPromise = new ReactPromise("blocked", null, null);
    metaData.$$promise = blockedPromise;
    var serverReference = resolveServerReference(response._bundlerConfig, id);
    cachedPromise = metaData.bound;
    if (id = preloadModule(serverReference))
      cachedPromise instanceof ReactPromise && (id = Promise.all([id, cachedPromise]));
    else if (cachedPromise instanceof ReactPromise)
      id = Promise.resolve(cachedPromise);
    else
      return cachedPromise = requireModule(serverReference), id = blockedPromise, id.status = "fulfilled", id.value = cachedPromise, id.reason = null, cachedPromise;
    if (initializingHandler) {
      var handler = initializingHandler;
      handler.deps++;
    } else
      handler = initializingHandler = {
        chunk: null,
        value: null,
        reason: null,
        deps: 1,
        errored: false
      };
    id.then(function() {
      var resolvedValue = requireModule(serverReference);
      if (metaData.bound) {
        var promiseValue = metaData.bound.value;
        promiseValue = isArrayImpl(promiseValue) ? promiseValue.slice(0) : [];
        if (1000 < promiseValue.length) {
          reject(Error("Server Function has too many bound arguments. Received " + promiseValue.length + " but the limit is 1000."));
          return;
        }
        promiseValue.unshift(null);
        resolvedValue = resolvedValue.bind.apply(resolvedValue, promiseValue);
      }
      promiseValue = blockedPromise.value;
      var initializedPromise = blockedPromise;
      initializedPromise.status = "fulfilled";
      initializedPromise.value = resolvedValue;
      initializedPromise.reason = null;
      promiseValue !== null && wakeChunk(response, promiseValue, resolvedValue, initializedPromise);
      resolveReference(response, handler, parentObject, key, resolvedValue);
    }, reject);
    return null;
  }
  function reviveModel(response, parentObj, parentKey, value, reference, arrayRoot) {
    if (typeof value === "string")
      return parseModelString(response, parentObj, parentKey, value, reference, arrayRoot);
    if (typeof value === "object" && value !== null)
      if (reference !== undefined && response._temporaryReferences !== undefined && response._temporaryReferences.set(value, reference), isArrayImpl(value)) {
        if (arrayRoot === null) {
          var childContext = { count: 0, fork: false };
          response._rootArrayContexts.set(value, childContext);
        } else
          childContext = arrayRoot;
        1 < value.length && (childContext.fork = true);
        bumpArrayCount(childContext, value.length + 1, response);
        for (parentObj = 0;parentObj < value.length; parentObj++)
          value[parentObj] = reviveModel(response, value, "" + parentObj, value[parentObj], reference !== undefined ? reference + ":" + parentObj : undefined, childContext);
      } else
        for (childContext in value)
          hasOwnProperty.call(value, childContext) && (childContext === "__proto__" ? delete value[childContext] : (parentObj = reference !== undefined && childContext.indexOf(":") === -1 ? reference + ":" + childContext : undefined, parentObj = reviveModel(response, value, childContext, value[childContext], parentObj, null), parentObj !== undefined ? value[childContext] = parentObj : delete value[childContext]));
    return value;
  }
  function bumpArrayCount(arrayContext, slots, response) {
    if ((arrayContext.count += slots) > response._arraySizeLimit && arrayContext.fork)
      throw Error("Maximum array nesting exceeded. Large nested arrays can be dangerous. Try adding intermediate objects.");
  }
  var initializingHandler = null;
  function initializeModelChunk(chunk) {
    var prevHandler = initializingHandler;
    initializingHandler = null;
    var _chunk$reason = chunk.reason, response = _chunk$reason[RESPONSE_SYMBOL];
    _chunk$reason = _chunk$reason.id;
    _chunk$reason = _chunk$reason === -1 ? undefined : _chunk$reason.toString(16);
    var resolvedModel = chunk.value;
    chunk.status = "blocked";
    chunk.value = null;
    chunk.reason = null;
    try {
      var rawModel = JSON.parse(resolvedModel);
      resolvedModel = { count: 0, fork: false };
      var value = reviveModel(response, { "": rawModel }, "", rawModel, _chunk$reason, resolvedModel), resolveListeners = chunk.value;
      if (resolveListeners !== null)
        for (chunk.value = null, chunk.reason = null, rawModel = 0;rawModel < resolveListeners.length; rawModel++) {
          var listener = resolveListeners[rawModel];
          typeof listener === "function" ? listener(value) : fulfillReference(response, listener, value, resolvedModel);
        }
      if (initializingHandler !== null) {
        if (initializingHandler.errored)
          throw initializingHandler.reason;
        if (0 < initializingHandler.deps) {
          initializingHandler.value = value;
          initializingHandler.reason = resolvedModel;
          initializingHandler.chunk = chunk;
          return;
        }
      }
      chunk.status = "fulfilled";
      chunk.value = value;
      chunk.reason = resolvedModel;
    } catch (error) {
      chunk.status = "rejected", chunk.reason = error;
    } finally {
      initializingHandler = prevHandler;
    }
  }
  function reportGlobalError(response, error) {
    response._closed = true;
    response._closedReason = error;
    response._chunks.forEach(function(chunk) {
      chunk.status === "pending" ? triggerErrorOnChunk(response, chunk, error) : chunk.status === "fulfilled" && chunk.reason !== null && (chunk = chunk.reason, typeof chunk.error === "function" && chunk.error(error));
    });
  }
  function getChunk(response, id) {
    var chunks = response._chunks, chunk = chunks.get(id);
    if (!chunk) {
      chunk = response._prefix;
      var stringChunks = response._formData.stringChunks;
      chunk = stringChunks === null ? undefined : stringChunks.get(chunk + id);
      chunk = typeof chunk === "string" ? createResolvedModelChunk(response, chunk, id) : response._closed ? new ReactPromise("rejected", null, response._closedReason) : new ReactPromise("pending", null, null);
      chunks.set(id, chunk);
    }
    return chunk;
  }
  function fulfillReference(response, reference, value, arrayRoot) {
    var { handler, parentObject, key, map, path } = reference;
    try {
      for (var localLength = 0, rootArrayContexts = response._rootArrayContexts, i = 1;i < path.length; i++) {
        var name = path[i];
        if (typeof value !== "object" || value === null || getPrototypeOf(value) !== ObjectPrototype && getPrototypeOf(value) !== ArrayPrototype || !hasOwnProperty.call(value, name))
          throw Error("Invalid reference.");
        value = value[name];
        if (isArrayImpl(value))
          localLength = 0, arrayRoot = rootArrayContexts.get(value) || arrayRoot;
        else if (arrayRoot = null, typeof value === "string")
          localLength = value.length;
        else if (typeof value === "bigint") {
          var n = Math.abs(Number(value));
          localLength = n === 0 ? 1 : Math.floor(Math.log10(n)) + 1;
        } else
          localLength = ArrayBuffer.isView(value) ? value.byteLength : 0;
      }
      var resolvedValue = map(response, value, parentObject, key);
      var referenceArrayRoot = reference.arrayRoot;
      referenceArrayRoot !== null && (arrayRoot !== null ? (arrayRoot.fork && (referenceArrayRoot.fork = true), bumpArrayCount(referenceArrayRoot, arrayRoot.count, response)) : 0 < localLength && bumpArrayCount(referenceArrayRoot, localLength, response));
    } catch (error) {
      rejectReference(response, handler, error);
      return;
    }
    resolveReference(response, handler, parentObject, key, resolvedValue);
  }
  function resolveReference(response, handler, parentObject, key, resolvedValue) {
    key !== "__proto__" && (parentObject[key] = resolvedValue);
    key === "" && handler.value === null && (handler.value = resolvedValue);
    handler.deps--;
    handler.deps === 0 && (parentObject = handler.chunk, parentObject !== null && parentObject.status === "blocked" && (key = parentObject.value, parentObject.status = "fulfilled", parentObject.value = handler.value, parentObject.reason = handler.reason, key !== null && wakeChunk(response, key, handler.value, parentObject)));
  }
  function rejectReference(response, handler, error) {
    handler.errored || (handler.errored = true, handler.value = null, handler.reason = error, handler = handler.chunk, handler !== null && handler.status === "blocked" && triggerErrorOnChunk(response, handler, error));
  }
  function getOutlinedModel(response, reference, parentObject, key, referenceArrayRoot, map) {
    reference = reference.split(":");
    var id = parseInt(reference[0], 16), chunk = getChunk(response, id);
    switch (chunk.status) {
      case "resolved_model":
        initializeModelChunk(chunk);
    }
    switch (chunk.status) {
      case "fulfilled":
        id = chunk.value;
        chunk = chunk.reason;
        if (chunk !== null && "error" in chunk)
          throw Error("Expected an initialized chunk but got an initialized stream chunk instead. This payload may have been submitted by an older version of React.");
        for (var localLength = 0, rootArrayContexts = response._rootArrayContexts, i = 1;i < reference.length; i++) {
          localLength = reference[i];
          if (typeof id !== "object" || id === null || getPrototypeOf(id) !== ObjectPrototype && getPrototypeOf(id) !== ArrayPrototype || !hasOwnProperty.call(id, localLength))
            throw Error("Invalid reference.");
          id = id[localLength];
          isArrayImpl(id) ? (localLength = 0, chunk = rootArrayContexts.get(id) || chunk) : (chunk = null, typeof id === "string" ? localLength = id.length : typeof id === "bigint" ? (localLength = Math.abs(Number(id)), localLength = localLength === 0 ? 1 : Math.floor(Math.log10(localLength)) + 1) : localLength = ArrayBuffer.isView(id) ? id.byteLength : 0);
        }
        parentObject = map(response, id, parentObject, key);
        referenceArrayRoot !== null && (chunk !== null ? (chunk.fork && (referenceArrayRoot.fork = true), bumpArrayCount(referenceArrayRoot, chunk.count, response)) : 0 < localLength && bumpArrayCount(referenceArrayRoot, localLength, response));
        return parentObject;
      case "blocked":
        return initializingHandler ? (response = initializingHandler, response.deps++) : response = initializingHandler = { chunk: null, value: null, reason: null, deps: 1, errored: false }, referenceArrayRoot = {
          handler: response,
          parentObject,
          key,
          map,
          path: reference,
          arrayRoot: referenceArrayRoot
        }, chunk.value === null ? chunk.value = [referenceArrayRoot] : chunk.value.push(referenceArrayRoot), chunk.reason === null ? chunk.reason = [referenceArrayRoot] : chunk.reason.push(referenceArrayRoot), null;
      case "pending":
        throw Error("Invalid forward reference.");
      default:
        return initializingHandler ? (initializingHandler.errored = true, initializingHandler.value = null, initializingHandler.reason = chunk.reason) : initializingHandler = {
          chunk: null,
          value: null,
          reason: chunk.reason,
          deps: 0,
          errored: true
        }, null;
    }
  }
  function createMap(response, model) {
    if (!isArrayImpl(model))
      throw Error("Invalid Map initializer.");
    if (model.$$consumed === true)
      throw Error("Already initialized Map.");
    model.$$consumed = true;
    return new Map(model);
  }
  function createSet(response, model) {
    if (!isArrayImpl(model))
      throw Error("Invalid Set initializer.");
    if (model.$$consumed === true)
      throw Error("Already initialized Set.");
    model.$$consumed = true;
    return new Set(model);
  }
  function extractIterator(response, model) {
    if (!isArrayImpl(model))
      throw Error("Invalid Iterator initializer.");
    if (model.$$consumed === true)
      throw Error("Already initialized Iterator.");
    model.$$consumed = true;
    return model[Symbol.iterator]();
  }
  function createModel(response, model, parentObject, key) {
    return key === "then" && typeof model === "function" ? null : model;
  }
  function parseTypedArray(response, reference, constructor, bytesPerElement, parentObject, parentKey, referenceArrayRoot) {
    function reject(error) {
      if (!handler.errored) {
        handler.errored = true;
        handler.value = null;
        handler.reason = error;
        var chunk = handler.chunk;
        chunk !== null && chunk.status === "blocked" && triggerErrorOnChunk(response, chunk, error);
      }
    }
    reference = parseInt(reference.slice(2), 16);
    var key = response._prefix + reference;
    bytesPerElement = response._chunks;
    if (bytesPerElement.has(reference))
      throw Error("Already initialized typed array.");
    bytesPerElement.set(reference, new ReactPromise("rejected", null, Error("Already initialized typed array.")));
    reference = getBackingBlob(response._formData, key).arrayBuffer();
    if (initializingHandler) {
      var handler = initializingHandler;
      handler.deps++;
    } else
      handler = initializingHandler = {
        chunk: null,
        value: null,
        reason: null,
        deps: 1,
        errored: false
      };
    reference.then(function(buffer) {
      try {
        referenceArrayRoot !== null && bumpArrayCount(referenceArrayRoot, buffer.byteLength, response);
        var resolvedValue = constructor === ArrayBuffer ? buffer : new constructor(buffer);
        key !== "__proto__" && (parentObject[parentKey] = resolvedValue);
        parentKey === "" && handler.value === null && (handler.value = resolvedValue);
      } catch (x) {
        reject(x);
        return;
      }
      handler.deps--;
      handler.deps === 0 && (buffer = handler.chunk, buffer !== null && buffer.status === "blocked" && (resolvedValue = buffer.value, buffer.status = "fulfilled", buffer.value = handler.value, buffer.reason = null, resolvedValue !== null && wakeChunk(response, resolvedValue, handler.value, buffer)));
    }, reject);
    return null;
  }
  function resolveStream(response, id, stream, controller) {
    var chunks = response._chunks;
    stream = new ReactPromise("fulfilled", stream, controller);
    chunks.set(id, stream);
    chunks = response._prefix;
    response = response._formData.streamChunks;
    id = response === null ? undefined : response.get(chunks + "S" + id);
    if (id !== undefined)
      for (response = 0;response < id.length; response++)
        chunks = id[response], chunks[0] === "C" ? controller.close(chunks === "C" ? '"$undefined"' : chunks.slice(1)) : controller.enqueueModel(chunks);
  }
  function parseReadableStream(response, reference, type) {
    function enqueue(value) {
      type !== "bytes" || ArrayBuffer.isView(value) ? controller.enqueue(value) : flightController.error(Error("Invalid data for bytes stream."));
    }
    reference = parseInt(reference.slice(2), 16);
    if (response._chunks.has(reference))
      throw Error("Already initialized stream.");
    var controller = null, closed = false, stream = new ReadableStream({
      type,
      start: function(c) {
        controller = c;
      }
    }), previousBlockedChunk = null, flightController = {
      enqueueModel: function(json) {
        if (previousBlockedChunk === null) {
          var chunk = createResolvedModelChunk(response, json, -1);
          initializeModelChunk(chunk);
          chunk.status === "fulfilled" ? enqueue(chunk.value) : (chunk.then(enqueue, flightController.error), previousBlockedChunk = chunk);
        } else {
          chunk = previousBlockedChunk;
          var chunk$37 = new ReactPromise("pending", null, null);
          chunk$37.then(enqueue, flightController.error);
          previousBlockedChunk = chunk$37;
          chunk.then(function() {
            previousBlockedChunk === chunk$37 && (previousBlockedChunk = null);
            resolveModelChunk(response, chunk$37, json, -1);
          });
        }
      },
      close: function() {
        if (!closed)
          if (closed = true, previousBlockedChunk === null)
            controller.close();
          else {
            var blockedChunk = previousBlockedChunk;
            previousBlockedChunk = null;
            blockedChunk.then(function() {
              return controller.close();
            });
          }
      },
      error: function(error) {
        if (!closed)
          if (closed = true, previousBlockedChunk === null)
            controller.error(error);
          else {
            var blockedChunk = previousBlockedChunk;
            previousBlockedChunk = null;
            blockedChunk.then(function() {
              return controller.error(error);
            });
          }
      }
    };
    resolveStream(response, reference, stream, flightController);
    return stream;
  }
  function FlightIterator(next) {
    this.next = next;
  }
  FlightIterator.prototype = {};
  FlightIterator.prototype[ASYNC_ITERATOR] = function() {
    return this;
  };
  function parseAsyncIterable(response, reference, iterator) {
    reference = parseInt(reference.slice(2), 16);
    if (response._chunks.has(reference))
      throw Error("Already initialized stream.");
    var buffer = [], closed = false, nextWriteIndex = 0, $jscomp$compprop5 = {};
    $jscomp$compprop5 = ($jscomp$compprop5[ASYNC_ITERATOR] = function() {
      var nextReadIndex = 0;
      return new FlightIterator(function(arg) {
        if (arg !== undefined)
          throw Error("Values cannot be passed to next() of AsyncIterables passed to Client Components.");
        if (nextReadIndex === buffer.length) {
          if (closed)
            return new ReactPromise("fulfilled", { done: true, value: undefined }, null);
          buffer[nextReadIndex] = new ReactPromise("pending", null, null);
        }
        return buffer[nextReadIndex++];
      });
    }, $jscomp$compprop5);
    iterator = iterator ? $jscomp$compprop5[ASYNC_ITERATOR]() : $jscomp$compprop5;
    resolveStream(response, reference, iterator, {
      enqueueModel: function(value) {
        nextWriteIndex === buffer.length ? buffer[nextWriteIndex] = createResolvedIteratorResultChunk(response, value, false) : resolveIteratorResultChunk(response, buffer[nextWriteIndex], value, false);
        nextWriteIndex++;
      },
      close: function(value) {
        if (!closed)
          for (closed = true, nextWriteIndex === buffer.length ? buffer[nextWriteIndex] = createResolvedIteratorResultChunk(response, value, true) : resolveIteratorResultChunk(response, buffer[nextWriteIndex], value, true), nextWriteIndex++;nextWriteIndex < buffer.length; )
            resolveIteratorResultChunk(response, buffer[nextWriteIndex++], '"$undefined"', true);
      },
      error: function(error) {
        if (!closed)
          for (closed = true, nextWriteIndex === buffer.length && (buffer[nextWriteIndex] = new ReactPromise("pending", null, null));nextWriteIndex < buffer.length; )
            triggerErrorOnChunk(response, buffer[nextWriteIndex++], error);
      }
    });
    return iterator;
  }
  function parseModelString(response, obj, key$jscomp$0, value, reference, arrayRoot) {
    if (value[0] === "$") {
      switch (value[1]) {
        case "$":
          return arrayRoot !== null && bumpArrayCount(arrayRoot, value.length - 1, response), value.slice(1);
        case "@":
          return obj = parseInt(value.slice(2), 16), getChunk(response, obj);
        case "h":
          return arrayRoot = value.slice(2), getOutlinedModel(response, arrayRoot, obj, key$jscomp$0, null, loadServerReference$1);
        case "T":
          if (reference === undefined || response._temporaryReferences === undefined)
            throw Error("Could not reference an opaque temporary reference. This is likely due to misconfiguring the temporaryReferences options on the server.");
          return createTemporaryReference(response._temporaryReferences, reference);
        case "Q":
          return arrayRoot = value.slice(2), getOutlinedModel(response, arrayRoot, obj, key$jscomp$0, null, createMap);
        case "W":
          return arrayRoot = value.slice(2), getOutlinedModel(response, arrayRoot, obj, key$jscomp$0, null, createSet);
        case "K":
          obj = value.slice(2);
          obj = response._prefix + "_" + obj + "_";
          response = response._formData;
          key$jscomp$0 = new FormData;
          arrayRoot = response.referencedEntries;
          if (arrayRoot !== null) {
            for (value = response.keyPointer;value < arrayRoot.length; ) {
              reference = arrayRoot[value];
              var key = reference[0];
              if (!key.startsWith(obj))
                break;
              key$jscomp$0.append(key.slice(obj.length), reference[1]);
              value++;
            }
            response.keyPointer = value;
          }
          return key$jscomp$0;
        case "i":
          return arrayRoot = value.slice(2), getOutlinedModel(response, arrayRoot, obj, key$jscomp$0, null, extractIterator);
        case "I":
          return Infinity;
        case "-":
          return value === "$-0" ? -0 : -Infinity;
        case "N":
          return NaN;
        case "u":
          return;
        case "D":
          return new Date(Date.parse(value.slice(2)));
        case "n":
          obj = value.slice(2);
          if (300 < obj.length)
            throw Error("BigInt is too large. Received " + obj.length + " digits but the limit is 300.");
          arrayRoot !== null && bumpArrayCount(arrayRoot, obj.length, response);
          return BigInt(obj);
        case "A":
          return parseTypedArray(response, value, ArrayBuffer, 1, obj, key$jscomp$0, arrayRoot);
        case "O":
          return parseTypedArray(response, value, Int8Array, 1, obj, key$jscomp$0, arrayRoot);
        case "o":
          return parseTypedArray(response, value, Uint8Array, 1, obj, key$jscomp$0, arrayRoot);
        case "U":
          return parseTypedArray(response, value, Uint8ClampedArray, 1, obj, key$jscomp$0, arrayRoot);
        case "S":
          return parseTypedArray(response, value, Int16Array, 2, obj, key$jscomp$0, arrayRoot);
        case "s":
          return parseTypedArray(response, value, Uint16Array, 2, obj, key$jscomp$0, arrayRoot);
        case "L":
          return parseTypedArray(response, value, Int32Array, 4, obj, key$jscomp$0, arrayRoot);
        case "l":
          return parseTypedArray(response, value, Uint32Array, 4, obj, key$jscomp$0, arrayRoot);
        case "G":
          return parseTypedArray(response, value, Float32Array, 4, obj, key$jscomp$0, arrayRoot);
        case "g":
          return parseTypedArray(response, value, Float64Array, 8, obj, key$jscomp$0, arrayRoot);
        case "M":
          return parseTypedArray(response, value, BigInt64Array, 8, obj, key$jscomp$0, arrayRoot);
        case "m":
          return parseTypedArray(response, value, BigUint64Array, 8, obj, key$jscomp$0, arrayRoot);
        case "V":
          return parseTypedArray(response, value, DataView, 1, obj, key$jscomp$0, arrayRoot);
        case "B":
          obj = parseInt(value.slice(2), 16);
          response = getBackingBlob(response._formData, response._prefix + obj);
          if (!(response instanceof Blob))
            throw Error("Referenced Blob is not a Blob.");
          return response;
        case "R":
          return parseReadableStream(response, value, undefined);
        case "r":
          return parseReadableStream(response, value, "bytes");
        case "X":
          return parseAsyncIterable(response, value, false);
        case "x":
          return parseAsyncIterable(response, value, true);
      }
      value = value.slice(1);
      return getOutlinedModel(response, value, obj, key$jscomp$0, arrayRoot, createModel);
    }
    arrayRoot !== null && bumpArrayCount(arrayRoot, value.length, response);
    return value;
  }
  function createResponse(bundlerConfig, formFieldPrefix, temporaryReferences) {
    var backingFormData = 3 < arguments.length && arguments[3] !== undefined ? arguments[3] : new FormData, arraySizeLimit = 4 < arguments.length && arguments[4] !== undefined ? arguments[4] : 1e6, chunks = new Map, backingStore = {
      prefix: formFieldPrefix,
      referencedEntries: null,
      keyPointer: 0,
      stringChunks: null,
      streamChunks: null,
      blobs: null
    };
    backingFormData.forEach(appendBackingEntry.bind(null, backingStore));
    return {
      _bundlerConfig: bundlerConfig,
      _prefix: formFieldPrefix,
      _formData: backingStore,
      _chunks: chunks,
      _closed: false,
      _closedReason: null,
      _temporaryReferences: temporaryReferences,
      _rootArrayContexts: new WeakMap,
      _arraySizeLimit: arraySizeLimit
    };
  }
  function resolveField(response, key, value) {
    var prefix = response._prefix;
    if (key.startsWith(prefix)) {
      var chunks = response._chunks;
      if (key[prefix.length] === "S") {
        if (key.length > prefix.length + 1 && (prefix = +key.slice(prefix.length + 1), chunks = chunks.get(prefix))) {
          resolveModelChunk(response, chunks, value, prefix);
          return;
        }
      } else if (prefix = +key.slice(prefix.length), chunks = chunks.get(prefix)) {
        resolveModelChunk(response, chunks, value, prefix);
        return;
      }
    }
    appendBackingEntry(response._formData, value, key);
  }
  function close(response) {
    reportGlobalError(response, Error("Connection closed."));
  }
  function loadServerReference(bundlerConfig, metaData) {
    var id = metaData.id;
    if (typeof id !== "string")
      return null;
    var serverReference = resolveServerReference(bundlerConfig, id);
    bundlerConfig = preloadModule(serverReference);
    metaData = metaData.bound;
    return metaData instanceof Promise ? Promise.all([metaData, bundlerConfig]).then(function(_ref) {
      _ref = _ref[0];
      var fn = requireModule(serverReference);
      if (1000 < _ref.length)
        throw Error("Server Function has too many bound arguments. Received " + _ref.length + " but the limit is 1000.");
      return fn.bind.apply(fn, [null].concat(_ref));
    }) : bundlerConfig ? Promise.resolve(bundlerConfig).then(function() {
      return requireModule(serverReference);
    }) : Promise.resolve(requireModule(serverReference));
  }
  function decodeBoundActionMetaData(body, serverManifest, formFieldPrefix, arraySizeLimit) {
    body = createResponse(serverManifest, formFieldPrefix, undefined, body, arraySizeLimit);
    close(body);
    body = getChunk(body, 0);
    body.then(function() {});
    if (body.status !== "fulfilled")
      throw body.reason;
    return body.value;
  }
  function decodeAction$1(body, serverManifest) {
    var formData = new FormData, maybeActionKey = null;
    body.forEach(function(value, key) {
      key.startsWith("$ACTION_") ? key.startsWith("$ACTION_REF_") ? maybeActionKey = key : key.startsWith("$ACTION_ID_") && (maybeActionKey = key) : formData.append(key, value);
    });
    if (maybeActionKey === null)
      return null;
    var actionKey = maybeActionKey, action = null;
    if (actionKey.startsWith("$ACTION_REF_"))
      actionKey = "$ACTION_" + actionKey.slice(12) + ":", body = decodeBoundActionMetaData(body, serverManifest, actionKey), action = loadServerReference(serverManifest, body);
    else if (actionKey.startsWith("$ACTION_ID_"))
      body = actionKey.slice(11), action = loadServerReference(serverManifest, { id: body, bound: null });
    else
      throw Error("Cannot handle action key. This is a bug in React.");
    return action.then(function(fn) {
      return fn.bind(null, formData);
    });
  }
  function decodeFormState$1(actionResult, body, serverManifest) {
    var keyPath = body.get("$ACTION_KEY");
    if (typeof keyPath !== "string")
      return Promise.resolve(null);
    var actionKey = null;
    body.forEach(function(value, key) {
      key.startsWith("$ACTION_REF_") && (actionKey = key);
    });
    if (actionKey === null)
      return Promise.resolve(null);
    var formFieldPrefix = "$ACTION_" + actionKey.slice(12) + ":";
    body = decodeBoundActionMetaData(body, serverManifest, formFieldPrefix);
    var referenceId = body.id;
    return Promise.resolve(body.bound).then(function(bound) {
      return bound === null ? null : [actionResult, keyPath, referenceId, bound.length - 1];
    });
  }
  function createDrainHandler(destination, request) {
    return function() {
      return startFlowing(request, destination);
    };
  }
  function createCancelHandler(request, reason) {
    return function() {
      request.destination = null;
      abort(request, Error(reason));
    };
  }
  function createFakeWritableFromReadableStreamController(controller) {
    return {
      write: function(chunk) {
        typeof chunk === "string" && (chunk = textEncoder.encode(chunk));
        controller.enqueue(chunk);
        return true;
      },
      end: function() {
        controller.close();
      },
      destroy: function(error) {
        typeof controller.error === "function" ? controller.error(error) : controller.close();
      }
    };
  }
  function createFakeWritableFromNodeReadable(readable) {
    return {
      write: function(chunk) {
        return readable.push(chunk);
      },
      end: function() {
        readable.push(null);
      },
      destroy: function(error) {
        readable.destroy(error);
      }
    };
  }
  var serverManifest = {};
  exports.createClientReference = function(id, exportName, bundles, importMap) {
    return {
      $$typeof: CLIENT_REFERENCE_TAG$1,
      $$id: id,
      $$name: exportName,
      $$bundles: bundles,
      $$importMap: importMap
    };
  };
  exports.createTemporaryReferenceSet = function() {
    return new WeakMap;
  };
  exports.decodeAction = function(body) {
    return decodeAction$1(body, serverManifest);
  };
  exports.decodeFormState = function(actionResult, body) {
    return decodeFormState$1(actionResult, body, serverManifest);
  };
  exports.decodeReply = function(body, options) {
    if (typeof body === "string") {
      var form = new FormData;
      form.append("0", body);
      body = form;
    }
    body = createResponse(serverManifest, "", options ? options.temporaryReferences : undefined, body, options ? options.arraySizeLimit : undefined);
    options = getChunk(body, 0);
    close(body);
    return options;
  };
  exports.decodeReplyFromAsyncIterable = function(iterable, options) {
    function progress(entry) {
      if (entry.done)
        close(response);
      else {
        var _entry$value = entry.value;
        entry = _entry$value[0];
        _entry$value = _entry$value[1];
        typeof _entry$value === "string" ? resolveField(response, entry, _entry$value) : appendBackingEntry(response._formData, _entry$value, entry);
        iterator.next().then(progress, error);
      }
    }
    function error(reason) {
      reportGlobalError(response, reason);
      typeof iterator.throw === "function" && iterator.throw(reason).then(noop, noop);
    }
    var iterator = iterable[ASYNC_ITERATOR](), response = createResponse(serverManifest, "", options ? options.temporaryReferences : undefined, undefined, options ? options.arraySizeLimit : undefined);
    iterator.next().then(progress, error);
    return getChunk(response, 0);
  };
  exports.decodeReplyFromBusboy = function(busboyStream, options) {
    function flush() {
      for (;head !== null; ) {
        var current = head;
        if (!current.complete)
          return;
        try {
          var key = current.name, JSCompiler_temp_const = response._formData;
          var handle = current.file;
          if (typeof File === "function")
            var JSCompiler_inline_result = new File(handle.chunks, handle.filename, { type: handle.mime });
          else {
            var scratch = new FormData;
            scratch.append("file", new Blob(handle.chunks, { type: handle.mime }), handle.filename);
            JSCompiler_inline_result = scratch.get("file");
          }
          appendBackingEntry(JSCompiler_temp_const, JSCompiler_inline_result, key);
          var queuedFields = current.queuedFields;
          if (queuedFields !== null)
            for (var i = 0;i < queuedFields.length; i += 2)
              resolveField(response, queuedFields[i], queuedFields[i + 1]);
        } catch (error) {
          busboyStream.destroy(error);
          return;
        }
        head = current.next;
      }
      tail = null;
      bodyFinished && !closed && (closed = true, close(response));
    }
    var response = createResponse(serverManifest, "", options ? options.temporaryReferences : undefined, undefined, options ? options.arraySizeLimit : undefined), head = null, tail = null, bodyFinished = false, closed = false;
    busboyStream.on("field", function(name, value) {
      if (tail !== null)
        tail.queuedFields === null && (tail.queuedFields = []), tail.queuedFields.push(name, value);
      else
        try {
          resolveField(response, name, value);
        } catch (error) {
          busboyStream.destroy(error);
        }
    });
    busboyStream.on("file", function(name, value, _ref2) {
      var { filename, mimeType } = _ref2;
      if (_ref2.encoding.toLowerCase() === "base64")
        busboyStream.destroy(Error("React doesn't accept base64 encoded file uploads because we don't expect form data passed from a browser to ever encode data that way. If that's the wrong assumption, we can easily fix it."));
      else {
        var file = { chunks: [], filename, mime: mimeType }, pendingFile = {
          name,
          file,
          complete: false,
          queuedFields: null,
          next: null
        };
        tail === null ? head = pendingFile : tail.next = pendingFile;
        tail = pendingFile;
        value.on("data", function(chunk) {
          try {
            file.chunks.push(chunk);
          } catch (error) {
            busboyStream.destroy(error);
          }
        });
        value.on("error", function(error) {
          busboyStream.destroy(error);
        });
        value.on("end", function() {
          pendingFile.complete = true;
          flush();
        });
      }
    });
    busboyStream.on("finish", function() {
      bodyFinished = true;
      flush();
      closed || reportGlobalError(response, Error("Reply finished with incomplete file part."));
    });
    busboyStream.on("error", function(err) {
      reportGlobalError(response, err);
    });
    return getChunk(response, 0);
  };
  exports.loadServerAction = function(id) {
    var reference = resolveServerReference(serverManifest, id);
    return Promise.resolve(reference).then(function() {
      return preloadModule(reference);
    }).then(function() {
      var fn = requireModule(reference);
      if (typeof fn !== "function")
        throw Error("Server actions must be functions");
      return fn;
    });
  };
  exports.prerender = function(model, options) {
    return new Promise(function(resolve, reject) {
      var request = new RequestInstance(21, model, null, options ? options.onError : undefined, function() {
        var writable, stream = new ReadableStream({
          type: "bytes",
          start: function(controller) {
            writable = createFakeWritableFromReadableStreamController(controller);
          },
          pull: function() {
            startFlowing(request, writable);
          },
          cancel: function(reason) {
            request.destination = null;
            abort(request, reason);
          }
        }, { highWaterMark: 0 });
        resolve({ prelude: stream });
      }, reject, options ? options.identifierPrefix : undefined, options ? options.temporaryReferences : undefined);
      options && options.signal && attachAbortSignal(request, options.signal);
      startWork(request);
    });
  };
  exports.prerenderToNodeStream = function(model, options) {
    return new Promise(function(resolve, reject) {
      var request = new RequestInstance(21, model, null, options ? options.onError : undefined, function() {
        var readable = new stream.Readable({
          read: function() {
            startFlowing(request, writable);
          }
        }), writable = createFakeWritableFromNodeReadable(readable);
        resolve({ prelude: readable });
      }, reject, options ? options.identifierPrefix : undefined, options ? options.temporaryReferences : undefined);
      options && options.signal && attachAbortSignal(request, options.signal);
      startWork(request);
    });
  };
  exports.registerServerActions = function(manifest) {
    serverManifest = manifest;
  };
  exports.registerServerReference = function(reference, id, exportName) {
    return Object.defineProperties(reference, {
      $$typeof: { value: SERVER_REFERENCE_TAG },
      $$id: { value: id + "#" + exportName, configurable: true },
      $$bound: { value: null, configurable: true },
      bind: { value: bind, configurable: true },
      toString: serverReferenceToString
    });
  };
  exports.renderToPipeableStream = function(model, options) {
    var request = new RequestInstance(20, model, null, options ? options.onError : undefined, noop, noop, options ? options.identifierPrefix : undefined, options ? options.temporaryReferences : undefined), hasStartedFlowing = false;
    startWork(request);
    return {
      pipe: function(destination) {
        if (hasStartedFlowing)
          throw Error("React currently only supports piping to one writable stream.");
        hasStartedFlowing = true;
        startFlowing(request, destination);
        destination.on("drain", createDrainHandler(destination, request));
        destination.on("error", createCancelHandler(request, "The destination stream errored while writing data."));
        destination.on("close", createCancelHandler(request, "The destination stream closed early."));
        return destination;
      },
      abort: function(reason) {
        abort(request, reason);
      }
    };
  };
  exports.renderToReadableStream = function(model, options) {
    var request = new RequestInstance(20, model, null, options ? options.onError : undefined, noop, noop, options ? options.identifierPrefix : undefined, options ? options.temporaryReferences : undefined);
    options && options.signal && attachAbortSignal(request, options.signal);
    var writable;
    return new ReadableStream({
      type: "bytes",
      start: function(controller) {
        writable = createFakeWritableFromReadableStreamController(controller);
        startWork(request);
      },
      pull: function() {
        startFlowing(request, writable);
      },
      cancel: function(reason) {
        request.destination = null;
        abort(request, reason);
      }
    }, { highWaterMark: 0 });
  };
});

// examples/flight-browser-reference-proof/node_modules/react/cjs/react-jsx-runtime.react-server.production.js
var exports_react_jsx_runtime_react_server_production = {};
__exportCjs(exports_react_jsx_runtime_react_server_production, {
  Fragment: () => $Fragment2,
  jsx: () => $jsx,
  jsxDEV: () => $jsxDEV,
  jsxs: () => $jsxs
}, {
  Fragment: (value3) => $Fragment2 = value3,
  jsx: (value3) => $jsx = value3,
  jsxDEV: (value3) => $jsxDEV = value3,
  jsxs: (value3) => $jsxs = value3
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
var React2, REACT_ELEMENT_TYPE2, REACT_FRAGMENT_TYPE2, $Fragment2, $jsx, $jsxDEV = undefined, $jsxs;
var init_react_jsx_runtime_react_server_production = __esm(() => {
  React2 = __toESM(require_react_react_server());
  REACT_ELEMENT_TYPE2 = Symbol.for("react.transitional.element");
  REACT_FRAGMENT_TYPE2 = Symbol.for("react.fragment");
  if (!React2.__SERVER_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE)
    throw Error('The "react" package in this environment is not configured correctly. The "react-server" condition must be enabled in any environment that runs React Server Components.');
  $Fragment2 = REACT_FRAGMENT_TYPE2;
  $jsx = jsxProd;
  $jsxs = jsxProd;
});

// examples/flight-browser-reference-proof/node_modules/react/jsx-runtime.react-server.js
var require_jsx_runtime_react_server = __commonJS(function(exports, module) {
  init_react_jsx_runtime_react_server_production();
  if (true) {
    module.exports = exports_react_jsx_runtime_react_server_production;
  }
});

// examples/flight-browser-reference-proof/.refresh-generation-GtRF47/encoder.tsx
import { Writable } from "node:stream";

// examples/flight-browser-reference-proof/node_modules/react-server-dom-parcel/server.node.js
var s;
if (true) {
  s = require_react_server_dom_parcel_server_node_production();
}
var $renderToReadableStream = s.renderToReadableStream;
var $renderToPipeableStream = s.renderToPipeableStream;
var $decodeReply = s.decodeReply;
var $decodeReplyFromBusboy = s.decodeReplyFromBusboy;
var $decodeReplyFromAsyncIterable = s.decodeReplyFromAsyncIterable;
var $decodeAction = s.decodeAction;
var $decodeFormState = s.decodeFormState;
var $createClientReference = s.createClientReference;
var $registerServerReference = s.registerServerReference;
var $createTemporaryReferenceSet = s.createTemporaryReferenceSet;
var $registerServerActions = s.registerServerActions;
var $loadServerAction = s.loadServerAction;

// examples/flight-browser-reference-proof/.refresh-generation-GtRF47/encoder.tsx
var jsx_runtime = __toESM(require_jsx_runtime_react_server(), 1);
var token = "forge:refresh-counter";
var Counter = $createClientReference(token, "Counter", [token]);
var model = /* @__PURE__ */ jsx_runtime.jsx(Counter, {
  request: process.argv[2]
});
await $renderToReadableStream(model).pipeTo(Writable.toWeb(process.stdout));
