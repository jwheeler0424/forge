// @bun
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, {
      get: all[name],
      enumerable: true,
      configurable: true
    });
};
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

// examples/tanstack-start-solid/node_modules/solid-js/dist/server.js
function castError(err) {
  if (err instanceof Error)
    return err;
  return new Error(typeof err === "string" ? err : "Unknown error", {
    cause: err
  });
}
function handleError(err, owner = Owner) {
  const fns = owner && owner.context && owner.context[ERROR];
  const error = castError(err);
  if (!fns)
    throw error;
  try {
    for (const f of fns)
      f(error);
  } catch (e) {
    handleError(e, owner && owner.owner || null);
  }
}
function createOwner() {
  const o = {
    owner: Owner,
    context: Owner ? Owner.context : null,
    owned: null,
    cleanups: null
  };
  if (Owner) {
    if (!Owner.owned)
      Owner.owned = [o];
    else
      Owner.owned.push(o);
  }
  return o;
}
function createRoot(fn, detachedOwner) {
  const owner = Owner, current = detachedOwner === undefined ? owner : detachedOwner, root = fn.length === 0 ? UNOWNED : {
    context: current ? current.context : null,
    owner: current,
    owned: null,
    cleanups: null
  };
  Owner = root;
  let result;
  try {
    result = fn(fn.length === 0 ? () => {} : () => cleanNode(root));
  } catch (err) {
    handleError(err);
  } finally {
    Owner = owner;
  }
  return result;
}
function createSignal(value, options) {
  return [() => value, (v) => {
    return value = typeof v === "function" ? v(value) : v;
  }];
}
function createComputed(fn, value) {
  Owner = createOwner();
  try {
    fn(value);
  } catch (err) {
    handleError(err);
  } finally {
    Owner = Owner.owner;
  }
}
function createEffect(fn, value) {}
function createMemo(fn, value) {
  Owner = createOwner();
  let v;
  try {
    v = fn(value);
  } catch (err) {
    handleError(err);
  } finally {
    Owner = Owner.owner;
  }
  return () => v;
}
function batch(fn) {
  return fn();
}
function on(deps, fn, options = {}) {
  const isArray = Array.isArray(deps);
  const defer = options.defer;
  return () => {
    if (defer)
      return;
    let value;
    if (isArray) {
      value = [];
      for (let i = 0;i < deps.length; i++)
        value.push(deps[i]());
    } else
      value = deps();
    return fn(value);
  };
}
function onMount(fn) {}
function onCleanup(fn) {
  if (Owner) {
    if (!Owner.cleanups)
      Owner.cleanups = [fn];
    else
      Owner.cleanups.push(fn);
  }
  return fn;
}
function cleanNode(node) {
  if (node.owned) {
    for (let i = 0;i < node.owned.length; i++)
      cleanNode(node.owned[i]);
    node.owned = null;
  }
  if (node.cleanups) {
    for (let i = 0;i < node.cleanups.length; i++)
      node.cleanups[i]();
    node.cleanups = null;
  }
}
function catchError(fn, handler) {
  const owner = createOwner();
  owner.context = {
    ...owner.context,
    [ERROR]: [handler]
  };
  Owner = owner;
  try {
    return fn();
  } catch (err) {
    handleError(err);
  } finally {
    Owner = Owner.owner;
  }
}
function createContext(defaultValue) {
  const id = Symbol("context");
  return {
    id,
    Provider: createProvider(id),
    defaultValue
  };
}
function useContext(context) {
  return Owner && Owner.context && Owner.context[context.id] !== undefined ? Owner.context[context.id] : context.defaultValue;
}
function children(fn) {
  const memo = createMemo(() => resolveChildren(fn()));
  memo.toArray = () => {
    const c = memo();
    return Array.isArray(c) ? c : c != null ? [c] : [];
  };
  return memo;
}
function runWithOwner(o, fn) {
  const prev = Owner;
  Owner = o;
  try {
    return fn();
  } catch (err) {
    handleError(err);
  } finally {
    Owner = prev;
  }
}
function resolveChildren(children) {
  if (typeof children === "function" && !children.length)
    return resolveChildren(children());
  if (Array.isArray(children)) {
    const results = [];
    for (let i = 0;i < children.length; i++) {
      const result = resolveChildren(children[i]);
      if (Array.isArray(result)) {
        if (result.length < 32768)
          results.push.apply(results, result);
        else
          for (let j = 0;j < result.length; j++)
            results.push(result[j]);
      } else {
        results.push(result);
      }
    }
    return results;
  }
  return children;
}
function createProvider(id) {
  return function provider(props) {
    return createMemo(() => {
      Owner.context = {
        ...Owner.context,
        [id]: props.value
      };
      return children(() => props.children);
    });
  };
}
function escape(s, attr) {
  const t = typeof s;
  if (t !== "string") {
    if (t === "function")
      return escape(s());
    if (Array.isArray(s)) {
      for (let i = 0;i < s.length; i++)
        s[i] = escape(s[i]);
      return s;
    }
    return s;
  }
  const delim = "<";
  const escDelim = "&lt;";
  let iDelim = s.indexOf(delim);
  let iAmp = s.indexOf("&");
  if (iDelim < 0 && iAmp < 0)
    return s;
  let left = 0, out = "";
  while (iDelim >= 0 && iAmp >= 0) {
    if (iDelim < iAmp) {
      if (left < iDelim)
        out += s.substring(left, iDelim);
      out += escDelim;
      left = iDelim + 1;
      iDelim = s.indexOf(delim, left);
    } else {
      if (left < iAmp)
        out += s.substring(left, iAmp);
      out += "&amp;";
      left = iAmp + 1;
      iAmp = s.indexOf("&", left);
    }
  }
  if (iDelim >= 0) {
    do {
      if (left < iDelim)
        out += s.substring(left, iDelim);
      out += escDelim;
      left = iDelim + 1;
      iDelim = s.indexOf(delim, left);
    } while (iDelim >= 0);
  } else
    while (iAmp >= 0) {
      if (left < iAmp)
        out += s.substring(left, iAmp);
      out += "&amp;";
      left = iAmp + 1;
      iAmp = s.indexOf("&", left);
    }
  return left < s.length ? out + s.substring(left) : out;
}
function resolveSSRNode(node) {
  const t = typeof node;
  if (t === "string")
    return node;
  if (node == null || t === "boolean")
    return "";
  if (Array.isArray(node)) {
    let prev = {};
    let mapped = "";
    for (let i = 0, len = node.length;i < len; i++) {
      if (typeof prev !== "object" && typeof node[i] !== "object")
        mapped += `<!--!$-->`;
      mapped += resolveSSRNode(prev = node[i]);
    }
    return mapped;
  }
  if (t === "object")
    return node.t;
  if (t === "function")
    return resolveSSRNode(node());
  return String(node);
}
function getContextId(count) {
  const num = String(count), len = num.length - 1;
  return sharedConfig.context.id + (len ? String.fromCharCode(96 + len) : "") + num;
}
function setHydrateContext(context) {
  sharedConfig.context = context;
}
function nextHydrateContext() {
  return sharedConfig.context ? {
    ...sharedConfig.context,
    id: sharedConfig.getNextContextId(),
    count: 0
  } : undefined;
}
function createUniqueId() {
  return sharedConfig.getNextContextId();
}
function createComponent(Comp, props) {
  if (sharedConfig.context && !sharedConfig.context.noHydrate) {
    const c = sharedConfig.context;
    setHydrateContext(nextHydrateContext());
    const r = Comp(props || {});
    setHydrateContext(c);
    return r;
  }
  return Comp(props || {});
}
function mergeProps(...sources) {
  const target = {};
  for (let i = 0;i < sources.length; i++) {
    let source = sources[i];
    if (typeof source === "function")
      source = source();
    if (source) {
      const descriptors = Object.getOwnPropertyDescriptors(source);
      for (const key in descriptors) {
        if (key === "__proto__" || key === "constructor" || Object.prototype.hasOwnProperty.call(target, key))
          continue;
        Object.defineProperty(target, key, {
          enumerable: true,
          get() {
            for (let i = sources.length - 1;i >= 0; i--) {
              let v, s = sources[i];
              if (typeof s === "function")
                s = s();
              v = (s || {})[key];
              if (v !== undefined)
                return v;
            }
          }
        });
      }
    }
  }
  return target;
}
function splitProps(props, ...keys) {
  const descriptors = Object.getOwnPropertyDescriptors(props), split = (k) => {
    const clone = {};
    for (let i = 0;i < k.length; i++) {
      const key = k[i];
      if (descriptors[key]) {
        Object.defineProperty(clone, key, descriptors[key]);
        delete descriptors[key];
      }
    }
    return clone;
  };
  return keys.map(split).concat(split(Object.keys(descriptors)));
}
function simpleMap(props, wrap) {
  const list = props.each || [], len = list.length, fn = props.children;
  if (len) {
    let mapped = Array(len);
    for (let i = 0;i < len; i++)
      mapped[i] = wrap(fn, list[i], i);
    return mapped;
  }
  return props.fallback;
}
function For(props) {
  return simpleMap(props, (fn, item, i) => fn(item, () => i));
}
function Show(props) {
  let c;
  const w = props.when;
  return w ? typeof (c = props.children) === "function" && c.length > 0 ? c(props.keyed ? w : () => w) : c : props.fallback || "";
}
function Switch(props) {
  let conditions = resolveChildren(props.children);
  Array.isArray(conditions) || (conditions = [conditions]);
  for (let i = 0;i < conditions.length; i++) {
    const w = conditions[i].when;
    if (w) {
      const c = conditions[i].children;
      return typeof c === "function" && c.length > 0 ? c(conditions[i].keyed ? w : () => w) : c;
    }
  }
  return props.fallback || "";
}
function Match(props) {
  return props;
}
function ErrorBoundary(props) {
  let error, res, clean, sync = true;
  const ctx = sharedConfig.context;
  const id = sharedConfig.getContextId();
  function displayFallback() {
    cleanNode(clean);
    ctx.serialize(id, error);
    setHydrateContext({
      ...ctx,
      count: 0
    });
    const f = props.fallback;
    return typeof f === "function" && f.length ? f(error, () => {}) : f;
  }
  createMemo(() => {
    clean = Owner;
    return catchError(() => res = props.children, (err) => {
      error = err;
      !sync && ctx.replace("e" + id, displayFallback);
      sync = true;
    });
  });
  if (error)
    return displayFallback();
  sync = false;
  return {
    t: `<!--!$e${id}-->${resolveSSRNode(escape(res))}<!--!$/e${id}-->`
  };
}
function suspenseComplete(c) {
  for (const r of c.resources.values()) {
    if (r._loading)
      return false;
  }
  return true;
}
function startTransition(fn) {
  fn();
}
function Suspense(props) {
  const ctx = sharedConfig.context;
  const id = sharedConfig.getContextId();
  const o = createOwner();
  const value = ctx.suspense[id] || (ctx.suspense[id] = {
    resources: new Map,
    completed: () => {}
  });
  function suspenseError(err) {
    if (!value.done || !value.done(undefined, err)) {
      runWithOwner(o.owner, () => {
        throw err;
      });
    }
  }
  function runSuspense() {
    setHydrateContext({
      ...ctx,
      count: 0
    });
    cleanNode(o);
    return runWithOwner(o, () => createComponent(SuspenseContext.Provider, {
      value,
      get children() {
        return catchError(() => props.children, suspenseError);
      }
    }));
  }
  const res = runSuspense();
  if (suspenseComplete(value)) {
    delete ctx.suspense[id];
    value.completed = () => {};
    if (value.done)
      value.done(resolveSSRNode(escape(res)));
    return res;
  }
  value.completed = () => {
    const res = runSuspense();
    if (suspenseComplete(value)) {
      value.completed = () => {};
      value.done(resolveSSRNode(escape(res)));
    }
  };
  if (ctx.async)
    value.done = ctx.registerFragment(id);
  return catchError(() => {
    if (ctx.async) {
      setHydrateContext({
        ...ctx,
        count: 0,
        id: ctx.id + "0F",
        noHydrate: true
      });
      const res = {
        t: `<template id="pl-${id}"></template>${resolveSSRNode(escape(props.fallback))}<!--pl-${id}-->`
      };
      setHydrateContext(ctx);
      return res;
    }
    setHydrateContext({
      ...ctx,
      count: 0,
      id: ctx.id + "0F"
    });
    ctx.serialize(id, "$$f");
    return props.fallback;
  }, suspenseError);
}
var $PROXY, ERROR, UNOWNED, Owner = null, createRenderEffect, untrack, sharedConfig, SuspenseContext;
var init_server = __esm(() => {
  $PROXY = /* @__PURE__ */ Symbol("solid-proxy");
  ERROR = /* @__PURE__ */ Symbol("error");
  UNOWNED = {
    context: null,
    owner: null,
    owned: null,
    cleanups: null
  };
  createRenderEffect = createComputed;
  untrack = batch;
  sharedConfig = {
    context: undefined,
    getContextId() {
      if (!this.context)
        throw new Error(`getContextId cannot be used under non-hydrating context`);
      return getContextId(this.context.count);
    },
    getNextContextId() {
      if (!this.context)
        throw new Error(`getNextContextId cannot be used under non-hydrating context`);
      return getContextId(this.context.count++);
    }
  };
  SuspenseContext = createContext();
});

// examples/tanstack-start-solid/node_modules/seroval/dist/index.js
function createSerovalNode(t, i, s, c, m, p, e, a, f, b, o, l) {
  return {
    t,
    i,
    s,
    c,
    m,
    p,
    e,
    a,
    f,
    b,
    o,
    l
  };
}
function createConstantNode(value) {
  return createSerovalNode(2, undefined, value, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined);
}
function serializeChar(str) {
  switch (str) {
    case '"':
      return "\\\"";
    case "\\":
      return "\\\\";
    case `
`:
      return "\\n";
    case "\r":
      return "\\r";
    case "\b":
      return "\\b";
    case "\t":
      return "\\t";
    case "\f":
      return "\\f";
    case "<":
      return "\\x3C";
    case "\u2028":
      return "\\u2028";
    case "\u2029":
      return "\\u2029";
    default:
      return;
  }
}
function serializeString(str) {
  if (str.length >= MIN_JSON_STRINGIFY_LENGTH && !JSON_ESCAPE_DIFFERENCES.test(str))
    return JSON.stringify(str).slice(1, -1);
  let result = "";
  let lastPos = 0;
  let replacement;
  for (let i = 0, len = str.length;i < len; i++) {
    replacement = serializeChar(str[i]);
    if (replacement) {
      result += str.slice(lastPos, i) + replacement;
      lastPos = i + 1;
    }
  }
  if (lastPos === 0)
    result = str;
  else
    result += str.slice(lastPos);
  return result;
}
function deserializeReplacer(str) {
  switch (str) {
    case "\\\\":
      return "\\";
    case "\\\"":
      return '"';
    case "\\n":
      return `
`;
    case "\\r":
      return "\r";
    case "\\b":
      return "\b";
    case "\\t":
      return "\t";
    case "\\f":
      return "\f";
    case "\\x3C":
      return "<";
    case "\\u2028":
      return "\u2028";
    case "\\u2029":
      return "\u2029";
    default:
      return str;
  }
}
function deserializeString(str) {
  if (typeof str === "string" && !str.includes("\\"))
    return str;
  return str.replace(/(\\\\|\\"|\\n|\\r|\\b|\\t|\\f|\\u2028|\\u2029|\\x3C)/g, deserializeReplacer);
}
function getErrorMessageProd(type) {
  return `Seroval Error (step: ${STEP_ERROR_CODES[type]})`;
}
function getSpecificErrorMessage(code) {
  return `Seroval Error (specific: ${code})`;
}
function getCrossReferenceHeader(id) {
  if (id == null)
    return `${GLOBAL_CONTEXT_R}=${GLOBAL_CONTEXT_R}||[]`;
  return `(${GLOBAL_CONTEXT_R}=${GLOBAL_CONTEXT_R}||{})["${serializeString(id)}"]=[]`;
}
function hasReferenceID(value) {
  return REFERENCE.has(value);
}
function hasReference(id) {
  return INV_REFERENCE.has(id);
}
function getReferenceID(value) {
  if (hasReferenceID(value))
    return REFERENCE.get(value);
  throw new SerovalMissingReferenceError(value);
}
function getReference(id) {
  if (hasReference(id))
    return INV_REFERENCE.get(id);
  throw new SerovalMissingReferenceForIdError(id);
}
function getErrorConstructor(error) {
  if (error instanceof EvalError)
    return 1;
  if (error instanceof RangeError)
    return 2;
  if (error instanceof ReferenceError)
    return 3;
  if (error instanceof SyntaxError)
    return 4;
  if (error instanceof TypeError)
    return 5;
  if (error instanceof URIError)
    return 6;
  return 0;
}
function getInitialErrorOptions(error) {
  const construct = ERROR_CONSTRUCTOR_STRING[getErrorConstructor(error)];
  if (error.name !== construct)
    return { name: error.name };
  if (error.constructor.name !== construct)
    return { name: error.constructor.name };
  return {};
}
function getErrorOptions(error, features) {
  let options = getInitialErrorOptions(error);
  const names = Object.getOwnPropertyNames(error);
  for (let i = 0, len = names.length, name;i < len; i++) {
    name = names[i];
    if (name !== "name" && name !== "message") {
      if (name === "stack") {
        if (features & 4) {
          options = options || {};
          options[name] = error[name];
        }
      } else {
        options = options || {};
        options[name] = error[name];
      }
    }
  }
  return options;
}
function getObjectFlag(obj) {
  if (Object.isFrozen(obj))
    return 3;
  if (Object.isSealed(obj))
    return 2;
  if (Object.isExtensible(obj))
    return 0;
  return 1;
}
function getTypedArrayConstructor(name) {
  switch (name) {
    case "Int8Array":
      return Int8Array;
    case "Int16Array":
      return Int16Array;
    case "Int32Array":
      return Int32Array;
    case "Uint8Array":
      return Uint8Array;
    case "Uint16Array":
      return Uint16Array;
    case "Uint32Array":
      return Uint32Array;
    case "Uint8ClampedArray":
      return Uint8ClampedArray;
    case "Float32Array":
      return Float32Array;
    case "Float64Array":
      return Float64Array;
    case "BigInt64Array":
      return BigInt64Array;
    case "BigUint64Array":
      return BigUint64Array;
    default:
      throw new SerovalUnknownTypedArrayError(name);
  }
}
function getTypedArrayName(value) {
  if (!typedArrayNameGetter)
    typedArrayNameGetter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Int8Array.prototype), Symbol.toStringTag).get;
  return typedArrayNameGetter.call(value);
}
function createNumberNode(value) {
  switch (value) {
    case Number.POSITIVE_INFINITY:
      return INFINITY_NODE;
    case Number.NEGATIVE_INFINITY:
      return NEG_INFINITY_NODE;
  }
  if (value !== value)
    return NAN_NODE;
  if (Object.is(value, -0))
    return NEG_ZERO_NODE;
  return createSerovalNode(0, undefined, value, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined);
}
function createStringNode(value) {
  return createSerovalNode(1, undefined, serializeString(value), undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined);
}
function createBigIntNode(current) {
  return createSerovalNode(3, undefined, "" + current, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined);
}
function createIndexedValueNode(id) {
  return createSerovalNode(4, id, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined);
}
function createDateNode(id, current) {
  const timestamp = current.valueOf();
  return createSerovalNode(5, id, timestamp !== timestamp ? "" : current.toISOString(), undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined);
}
function createTemporalNode(id, type, current) {
  return createSerovalNode(36, id, current.toString(), type, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined);
}
function createRegExpNode(id, current) {
  return createSerovalNode(6, id, undefined, serializeString(current.source), current.flags, undefined, undefined, undefined, undefined, undefined, undefined, undefined);
}
function createWKSymbolNode(id, current) {
  return createSerovalNode(17, id, INV_SYMBOL_REF[current], undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined);
}
function createReferenceNode(id, ref) {
  return createSerovalNode(18, id, serializeString(getReferenceID(ref)), undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined);
}
function createPluginNode(id, tag, value) {
  return createSerovalNode(25, id, value, serializeString(tag), undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined);
}
function createArrayNode(id, current, parsedItems) {
  return createSerovalNode(9, id, undefined, undefined, undefined, undefined, undefined, parsedItems, undefined, undefined, getObjectFlag(current), undefined);
}
function createBoxedNode(id, boxed) {
  return createSerovalNode(21, id, undefined, undefined, undefined, undefined, undefined, undefined, boxed, undefined, undefined, undefined);
}
function createTypedArrayNode(id, current, buffer) {
  if (current.length > MAX_TYPED_ARRAY_LENGTH)
    throw new SerovalUnsupportedTypeError(current);
  return createSerovalNode(15, id, undefined, getTypedArrayName(current), undefined, undefined, undefined, undefined, buffer, current.byteOffset, undefined, current.length);
}
function createBigIntTypedArrayNode(id, current, buffer) {
  if (current.length > MAX_TYPED_ARRAY_LENGTH)
    throw new SerovalUnsupportedTypeError(current);
  return createSerovalNode(16, id, undefined, getTypedArrayName(current), undefined, undefined, undefined, undefined, buffer, current.byteOffset, undefined, current.length);
}
function createDataViewNode(id, current, buffer) {
  if (current.byteLength > MAX_TYPED_ARRAY_LENGTH)
    throw new SerovalUnsupportedTypeError(current);
  return createSerovalNode(20, id, undefined, undefined, undefined, undefined, undefined, undefined, buffer, current.byteOffset, undefined, current.byteLength);
}
function createErrorNode(id, current, options) {
  return createSerovalNode(13, id, getErrorConstructor(current), undefined, serializeString(current.message), options, undefined, undefined, undefined, undefined, undefined, undefined);
}
function createAggregateErrorNode(id, current, options) {
  return createSerovalNode(14, id, getErrorConstructor(current), undefined, serializeString(current.message), options, undefined, undefined, undefined, undefined, undefined, undefined);
}
function createSetNode(id, items) {
  return createSerovalNode(7, id, undefined, undefined, undefined, undefined, undefined, items, undefined, undefined, undefined, undefined);
}
function createIteratorFactoryInstanceNode(factory, items) {
  return createSerovalNode(28, undefined, undefined, undefined, undefined, undefined, undefined, [factory, items], undefined, undefined, undefined, undefined);
}
function createAsyncIteratorFactoryInstanceNode(factory, items) {
  return createSerovalNode(30, undefined, undefined, undefined, undefined, undefined, undefined, [factory, items], undefined, undefined, undefined, undefined);
}
function createStreamConstructorNode(id, factory, sequence) {
  return createSerovalNode(31, id, undefined, undefined, undefined, undefined, undefined, sequence, factory, undefined, undefined, undefined);
}
function createStreamNextNode(id, parsed) {
  return createSerovalNode(32, id, undefined, undefined, undefined, undefined, undefined, undefined, parsed, undefined, undefined, undefined);
}
function createStreamThrowNode(id, parsed) {
  return createSerovalNode(33, id, undefined, undefined, undefined, undefined, undefined, undefined, parsed, undefined, undefined, undefined);
}
function createStreamReturnNode(id, parsed) {
  return createSerovalNode(34, id, undefined, undefined, undefined, undefined, undefined, undefined, parsed, undefined, undefined, undefined);
}
function createSequenceNode(id, sequence, throwAt, doneAt) {
  return createSerovalNode(35, id, throwAt, undefined, undefined, undefined, undefined, sequence, undefined, undefined, undefined, doneAt);
}
function isSequence(value) {
  return value instanceof Sequence;
}
function createSequence(values, throwAt, doneAt) {
  return new Sequence(values, throwAt, doneAt);
}
function createSequenceFromIterable(source) {
  const values = [];
  let throwsAt = -1;
  let doneAt = -1;
  const iterator = source[SYM_ITERATOR]();
  while (true)
    try {
      const value = iterator.next();
      values.push(value.value);
      if (value.done) {
        doneAt = values.length - 1;
        break;
      }
    } catch (error) {
      throwsAt = values.length;
      doneAt = throwsAt;
      values.push(error);
      break;
    }
  return createSequence(values, throwsAt, doneAt);
}
function sequenceToIterator(sequence) {
  return createIterator(sequence);
}
function isStream(value) {
  return value instanceof Stream;
}
function createStream() {
  return new Stream;
}
function createStreamFromAsyncIterable(iterable, cleanups) {
  const stream = createStream();
  const iterator = iterable[SYM_ASYNC_ITERATOR]();
  let cancelled = false;
  let done = false;
  cleanups === null || cleanups === undefined || cleanups.push(() => {
    if (!(done || cancelled)) {
      cancelled = true;
      Promise.resolve().then(() => {
        var _iterator$return;
        return (_iterator$return = iterator.return) === null || _iterator$return === undefined ? undefined : _iterator$return.call(iterator);
      }).catch(() => {});
    }
  });
  async function push() {
    try {
      while (!cancelled) {
        const value = await iterator.next();
        if (cancelled)
          return;
        if (value.done) {
          done = true;
          stream.return(value.value);
          break;
        }
        stream.next(value.value);
      }
    } catch (error) {
      done = true;
      if (!cancelled)
        stream.throw(error);
    }
  }
  push().catch(() => {});
  return stream;
}
function streamToAsyncIterable(stream) {
  return createAsyncIterable(stream);
}
async function promiseToResult(current) {
  try {
    return [1, await current];
  } catch (e) {
    return [0, e];
  }
}
function createBaseParserContext(mode, options) {
  var _options$compactArray;
  return {
    plugins: options.plugins,
    mode,
    marked: /* @__PURE__ */ new Set,
    features: 127 ^ (options.disabledFeatures || 0),
    refs: options.refs || /* @__PURE__ */ new Map,
    depthLimit: options.depthLimit || 1000,
    compactArrayBufferViews: (_options$compactArray = options.compactArrayBufferViews) !== null && _options$compactArray !== undefined ? _options$compactArray : false
  };
}
function markParserRef(ctx, id) {
  ctx.marked.add(id);
}
function createIndexForValue(ctx, current) {
  const id = ctx.refs.size;
  ctx.refs.set(current, id);
  return id;
}
function getNodeForIndexedValue(ctx, current) {
  const registeredId = ctx.refs.get(current);
  if (registeredId != null) {
    markParserRef(ctx, registeredId);
    return {
      type: 1,
      value: createIndexedValueNode(registeredId)
    };
  }
  return {
    type: 0,
    value: createIndexForValue(ctx, current)
  };
}
function getReferenceNode(ctx, current) {
  const indexed = getNodeForIndexedValue(ctx, current);
  if (indexed.type === 1)
    return indexed;
  if (hasReferenceID(current))
    return {
      type: 2,
      value: createReferenceNode(indexed.value, current)
    };
  return indexed;
}
function parseWellKnownSymbol(ctx, current) {
  const ref = getReferenceNode(ctx, current);
  if (ref.type !== 0)
    return ref.value;
  if (current in INV_SYMBOL_REF)
    return createWKSymbolNode(ref.value, current);
  throw new SerovalUnsupportedTypeError(current);
}
function parseSpecialReference(ctx, ref) {
  const result = getNodeForIndexedValue(ctx, SPECIAL_REFS[ref]);
  if (result.type === 1)
    return result.value;
  return createSerovalNode(26, result.value, ref, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined);
}
function parseIteratorFactory(ctx) {
  const result = getNodeForIndexedValue(ctx, ITERATOR);
  if (result.type === 1)
    return result.value;
  return createSerovalNode(27, result.value, undefined, undefined, undefined, undefined, undefined, undefined, parseWellKnownSymbol(ctx, SYM_ITERATOR), undefined, undefined, undefined);
}
function parseAsyncIteratorFactory(ctx) {
  const result = getNodeForIndexedValue(ctx, ASYNC_ITERATOR);
  if (result.type === 1)
    return result.value;
  return createSerovalNode(29, result.value, undefined, undefined, undefined, undefined, undefined, [parseSpecialReference(ctx, 1), parseWellKnownSymbol(ctx, SYM_ASYNC_ITERATOR)], undefined, undefined, undefined, undefined);
}
function createObjectNode(id, current, empty, record) {
  return createSerovalNode(empty ? 11 : 10, id, undefined, undefined, undefined, record, undefined, undefined, undefined, undefined, getObjectFlag(current), undefined);
}
function parseMapSentinel(ctx) {
  return parseSpecialReference(ctx, 0);
}
function createMapNode(id, sentinel, k, v) {
  return createSerovalNode(8, id, undefined, undefined, undefined, undefined, {
    k,
    v
  }, undefined, sentinel, undefined, undefined, undefined);
}
function createPromiseConstructorNode(ctx, id, resolver) {
  return createSerovalNode(22, id, resolver, undefined, undefined, undefined, undefined, undefined, parseSpecialReference(ctx, 1), undefined, undefined, undefined);
}
function getArrayBufferView(ctx, current) {
  if (!ctx.compactArrayBufferViews)
    return current;
  const buffer = new Uint8Array(current.buffer, current.byteOffset, current.byteLength).slice().buffer;
  return new (current instanceof DataView ? DataView : getTypedArrayConstructor(getTypedArrayName(current)))(buffer);
}
function encodeArrayBuffer(current) {
  if (typeof Buffer !== "undefined")
    return Buffer.from(current).toString("base64");
  const bytes = new Uint8Array(current);
  if (typeof bytes.toBase64 === "function")
    return bytes.toBase64();
  let result = "";
  for (let i = 0, len = bytes.length;i < len; i++)
    result += String.fromCharCode(bytes[i]);
  return btoa(result);
}
function createArrayBufferNode(ctx, id, current) {
  return createSerovalNode(19, id, encodeArrayBuffer(current), undefined, undefined, undefined, undefined, undefined, parseSpecialReference(ctx, 5), undefined, undefined, undefined);
}
function createAsyncParserContext(mode, options) {
  return {
    base: createBaseParserContext(mode, options),
    child: undefined
  };
}
async function parseItems$1(ctx, depth, current) {
  const nodes = [];
  for (let i = 0, len = current.length;i < len; i++)
    if (i in current)
      nodes[i] = await parseAsync(ctx, depth, current[i]);
    else
      nodes[i] = 0;
  return nodes;
}
async function parseArray$1(ctx, depth, id, current) {
  return createArrayNode(id, current, await parseItems$1(ctx, depth, current));
}
async function parseProperties$1(ctx, depth, properties) {
  const entries = Object.entries(properties);
  const keyNodes = [];
  const valueNodes = [];
  for (let i = 0, len = entries.length;i < len; i++) {
    keyNodes.push(serializeString(entries[i][0]));
    valueNodes.push(await parseAsync(ctx, depth, entries[i][1]));
  }
  if (SYM_ITERATOR in properties) {
    keyNodes.push(parseWellKnownSymbol(ctx.base, SYM_ITERATOR));
    valueNodes.push(createIteratorFactoryInstanceNode(parseIteratorFactory(ctx.base), await parseAsync(ctx, depth, createSequenceFromIterable(properties))));
  }
  if (SYM_ASYNC_ITERATOR in properties) {
    keyNodes.push(parseWellKnownSymbol(ctx.base, SYM_ASYNC_ITERATOR));
    valueNodes.push(createAsyncIteratorFactoryInstanceNode(parseAsyncIteratorFactory(ctx.base), await parseAsync(ctx, depth, createStreamFromAsyncIterable(properties))));
  }
  if (SYM_TO_STRING_TAG in properties) {
    keyNodes.push(parseWellKnownSymbol(ctx.base, SYM_TO_STRING_TAG));
    valueNodes.push(createStringNode(properties[SYM_TO_STRING_TAG]));
  }
  if (SYM_IS_CONCAT_SPREADABLE in properties) {
    keyNodes.push(parseWellKnownSymbol(ctx.base, SYM_IS_CONCAT_SPREADABLE));
    valueNodes.push(properties[SYM_IS_CONCAT_SPREADABLE] ? TRUE_NODE : FALSE_NODE);
  }
  return {
    k: keyNodes,
    v: valueNodes
  };
}
async function parsePlainObject$1(ctx, depth, id, current, empty) {
  return createObjectNode(id, current, empty, await parseProperties$1(ctx, depth, current));
}
async function parseBoxed$1(ctx, depth, id, current) {
  return createBoxedNode(id, await parseAsync(ctx, depth, current.valueOf()));
}
async function parseTypedArray$1(ctx, depth, id, current) {
  current = getArrayBufferView(ctx.base, current);
  return createTypedArrayNode(id, current, await parseAsync(ctx, depth, current.buffer));
}
async function parseBigIntTypedArray$1(ctx, depth, id, current) {
  current = getArrayBufferView(ctx.base, current);
  return createBigIntTypedArrayNode(id, current, await parseAsync(ctx, depth, current.buffer));
}
async function parseDataView$1(ctx, depth, id, current) {
  current = getArrayBufferView(ctx.base, current);
  return createDataViewNode(id, current, await parseAsync(ctx, depth, current.buffer));
}
async function parseError$1(ctx, depth, id, current) {
  const options = getErrorOptions(current, ctx.base.features);
  return createErrorNode(id, current, options ? await parseProperties$1(ctx, depth, options) : undefined);
}
async function parseAggregateError$1(ctx, depth, id, current) {
  const options = getErrorOptions(current, ctx.base.features);
  return createAggregateErrorNode(id, current, options ? await parseProperties$1(ctx, depth, options) : undefined);
}
async function parseMap$1(ctx, depth, id, current) {
  const sentinel = parseMapSentinel(ctx.base);
  const keyNodes = [];
  const valueNodes = [];
  for (const [key, value] of current.entries()) {
    keyNodes.push(await parseAsync(ctx, depth, key));
    valueNodes.push(await parseAsync(ctx, depth, value));
  }
  return createMapNode(id, sentinel, keyNodes, valueNodes);
}
async function parseSet$1(ctx, depth, id, current) {
  const items = [];
  for (const item of current.keys())
    items.push(await parseAsync(ctx, depth, item));
  return createSetNode(id, items);
}
async function parsePlugin$1(ctx, depth, id, current) {
  const currentPlugins = ctx.base.plugins;
  if (currentPlugins)
    for (let i = 0, len = currentPlugins.length;i < len; i++) {
      const plugin = currentPlugins[i];
      if (plugin.parse.async && plugin.test(current))
        return createPluginNode(id, plugin.tag, await plugin.parse.async(current, new AsyncParsePluginContext(ctx, depth), { id }));
    }
}
async function parsePromise$1(ctx, depth, id, current) {
  const [status, result] = await promiseToResult(current);
  return createSerovalNode(12, id, status, undefined, undefined, undefined, undefined, undefined, await parseAsync(ctx, depth, result), undefined, undefined, undefined);
}
function parseStreamHandle(depth, id, current, resolve, reject) {
  const sequence = [];
  const cleanup = current.on({
    next: (value) => {
      markParserRef(this.base, id);
      parseAsync(this, depth, value).then((data) => {
        sequence.push(createStreamNextNode(id, data));
      }, (data) => {
        reject(data);
        cleanup();
      });
    },
    throw: (value) => {
      markParserRef(this.base, id);
      parseAsync(this, depth, value).then((data) => {
        sequence.push(createStreamThrowNode(id, data));
        resolve(sequence);
        cleanup();
      }, (data) => {
        reject(data);
        cleanup();
      });
    },
    return: (value) => {
      markParserRef(this.base, id);
      parseAsync(this, depth, value).then((data) => {
        sequence.push(createStreamReturnNode(id, data));
        resolve(sequence);
        cleanup();
      }, (data) => {
        reject(data);
        cleanup();
      });
    }
  });
}
async function parseStream$1(ctx, depth, id, current) {
  return createStreamConstructorNode(id, parseSpecialReference(ctx.base, 4), await new Promise(parseStreamHandle.bind(ctx, depth, id, current)));
}
async function parseSequence$1(ctx, depth, id, current) {
  const nodes = [];
  for (let i = 0, len = current.v.length;i < len; i++)
    nodes[i] = await parseAsync(ctx, depth, current.v[i]);
  return createSequenceNode(id, nodes, current.t, current.d);
}
async function parseObjectAsync(ctx, depth, id, current) {
  if (Array.isArray(current))
    return parseArray$1(ctx, depth, id, current);
  if (isStream(current))
    return parseStream$1(ctx, depth, id, current);
  if (isSequence(current))
    return parseSequence$1(ctx, depth, id, current);
  let currentClass = current.constructor;
  if (currentClass !== undefined && typeof currentClass !== "function") {
    const proto = Object.getPrototypeOf(current);
    currentClass = proto === null ? undefined : proto.constructor;
  }
  if (currentClass === OpaqueReference)
    return parseAsync(ctx, depth, current.replacement);
  const parsed = await parsePlugin$1(ctx, depth, id, current);
  if (parsed)
    return parsed;
  switch (currentClass) {
    case Object:
      return parsePlainObject$1(ctx, depth, id, current, false);
    case undefined:
      return parsePlainObject$1(ctx, depth, id, current, true);
    case Date:
      return createDateNode(id, current);
    case Error:
    case EvalError:
    case RangeError:
    case ReferenceError:
    case SyntaxError:
    case TypeError:
    case URIError:
      return parseError$1(ctx, depth, id, current);
    case Number:
    case Boolean:
    case String:
    case BigInt:
      return parseBoxed$1(ctx, depth, id, current);
    case ArrayBuffer:
      return createArrayBufferNode(ctx.base, id, current);
    case Int8Array:
    case Int16Array:
    case Int32Array:
    case Uint8Array:
    case Uint16Array:
    case Uint32Array:
    case Uint8ClampedArray:
    case Float32Array:
    case Float64Array:
      return parseTypedArray$1(ctx, depth, id, current);
    case DataView:
      return parseDataView$1(ctx, depth, id, current);
    case Map:
      return parseMap$1(ctx, depth, id, current);
    case Set:
      return parseSet$1(ctx, depth, id, current);
  }
  if (currentClass === Promise || current instanceof Promise)
    return parsePromise$1(ctx, depth, id, current);
  const currentFeatures = ctx.base.features;
  if (currentFeatures & 32 && currentClass === RegExp)
    return createRegExpNode(id, current);
  if (currentFeatures & 16)
    switch (currentClass) {
      case BigInt64Array:
      case BigUint64Array:
        return parseBigIntTypedArray$1(ctx, depth, id, current);
    }
  if (currentFeatures & 1 && typeof AggregateError !== "undefined" && (currentClass === AggregateError || current instanceof AggregateError))
    return parseAggregateError$1(ctx, depth, id, current);
  if (currentFeatures & 64 && typeof Temporal !== "undefined")
    switch (currentClass) {
      case Temporal.Instant:
        return createTemporalNode(id, 0, current);
      case Temporal.Duration:
        return createTemporalNode(id, 1, current);
      case Temporal.PlainDate:
        return createTemporalNode(id, 2, current);
      case Temporal.PlainDateTime:
        return createTemporalNode(id, 3, current);
      case Temporal.PlainMonthDay:
        return createTemporalNode(id, 4, current);
      case Temporal.PlainTime:
        return createTemporalNode(id, 5, current);
      case Temporal.PlainYearMonth:
        return createTemporalNode(id, 6, current);
      case Temporal.ZonedDateTime:
        return createTemporalNode(id, 7, current);
    }
  if (current instanceof Error)
    return parseError$1(ctx, depth, id, current);
  if (SYM_ITERATOR in current || SYM_ASYNC_ITERATOR in current)
    return parsePlainObject$1(ctx, depth, id, current, !!currentClass);
  throw new SerovalUnsupportedTypeError(current);
}
async function parseFunctionAsync(ctx, depth, current) {
  const ref = getReferenceNode(ctx.base, current);
  if (ref.type !== 0)
    return ref.value;
  const plugin = await parsePlugin$1(ctx, depth, ref.value, current);
  if (plugin)
    return plugin;
  throw new SerovalUnsupportedTypeError(current);
}
async function parseAsync(ctx, depth, current) {
  if (depth >= ctx.base.depthLimit)
    throw new SerovalDepthLimitError(ctx.base.depthLimit);
  switch (typeof current) {
    case "boolean":
      return current ? TRUE_NODE : FALSE_NODE;
    case "undefined":
      return UNDEFINED_NODE;
    case "string":
      return createStringNode(current);
    case "number":
      return createNumberNode(current);
    case "bigint":
      return createBigIntNode(current);
    case "object":
      if (current) {
        const ref = getReferenceNode(ctx.base, current);
        return ref.type === 0 ? await parseObjectAsync(ctx, depth + 1, ref.value, current) : ref.value;
      }
      return NULL_NODE;
    case "symbol":
      return parseWellKnownSymbol(ctx.base, current);
    case "function":
      return parseFunctionAsync(ctx, depth, current);
    default:
      throw new SerovalUnsupportedTypeError(current);
  }
}
async function parseTopAsync(ctx, current) {
  try {
    return await parseAsync(ctx, 0, current);
  } catch (error) {
    throw error instanceof SerovalParserError ? error : new SerovalParserError(error);
  }
}
function createPlugin(plugin) {
  return plugin;
}
function dedupePlugins(deduped, plugins) {
  for (let i = 0, len = plugins.length;i < len; i++) {
    const current = plugins[i];
    if (!deduped.has(current)) {
      deduped.add(current);
      if (current.extends)
        dedupePlugins(deduped, current.extends);
    }
  }
}
function resolvePlugins(plugins) {
  if (plugins) {
    const deduped = /* @__PURE__ */ new Set;
    dedupePlugins(deduped, plugins);
    return [...deduped];
  }
}
function isValidKey(key) {
  switch (key) {
    case "constructor":
    case "__proto__":
    case "prototype":
    case "__defineGetter__":
    case "__defineSetter__":
    case "__lookupGetter__":
    case "__lookupSetter__":
      return false;
    default:
      return true;
  }
}
function isValidSymbol(symbol) {
  switch (symbol) {
    case SYM_ASYNC_ITERATOR:
    case SYM_IS_CONCAT_SPREADABLE:
    case SYM_TO_STRING_TAG:
    case SYM_ITERATOR:
      return true;
    default:
      return false;
  }
}
function applyObjectFlag(obj, flag) {
  switch (flag) {
    case 3:
      return Object.freeze(obj);
    case 1:
      return Object.preventExtensions(obj);
    case 2:
      return Object.seal(obj);
    default:
      return obj;
  }
}
function createBaseDeserializerContext(mode, options) {
  var _options$maxBase64Len, _options$features;
  const maxBase64Length = (_options$maxBase64Len = options.maxBase64Length) !== null && _options$maxBase64Len !== undefined ? _options$maxBase64Len : DEFAULT_MAX_BASE64_LENGTH;
  if (!Number.isSafeInteger(maxBase64Length) || maxBase64Length < 0)
    throw new RangeError("maxBase64Length must be a non-negative safe integer");
  const refs = options.refs || /* @__PURE__ */ new Map;
  if (!("types" in refs))
    Object.assign(refs, { types: /* @__PURE__ */ new Map });
  return {
    mode,
    plugins: options.plugins,
    refs,
    features: (_options$features = options.features) !== null && _options$features !== undefined ? _options$features : 127 ^ (options.disabledFeatures || 0),
    depthLimit: options.depthLimit || DEFAULT_DEPTH_LIMIT,
    maxBase64Length
  };
}
function createVanillaDeserializerContext(options) {
  return {
    mode: 1,
    base: createBaseDeserializerContext(1, options),
    child: undefined,
    state: { marked: new Set(options.markedRefs) }
  };
}
function guardIndexedValue(ctx, id) {
  if (id < 0 || !Number.isFinite(id) || !Number.isInteger(id))
    throw new SerovalMalformedNodeError({
      t: 4,
      i: id
    });
  if (ctx.refs.has(id))
    throw new Error("Conflicted ref id: " + id);
}
function isThennable(value) {
  return !!value && (typeof value === "object" || typeof value === "function") && "then" in value && typeof value.then === "function";
}
function assignIndexedValueVanilla(ctx, id, value) {
  guardIndexedValue(ctx.base, id);
  if (ctx.state.marked.has(id))
    ctx.base.refs.set(id, value);
  return value;
}
function assignIndexedValueCross(ctx, id, value) {
  guardIndexedValue(ctx.base, id);
  ctx.base.refs.set(id, value);
  return value;
}
function assignIndexedValue$1(ctx, id, value) {
  return ctx.mode === 1 ? assignIndexedValueVanilla(ctx, id, value) : assignIndexedValueCross(ctx, id, value);
}
function deserializeKnownValue(node, record, key) {
  if (Object.hasOwn(record, key))
    return record[key];
  throw new SerovalMalformedNodeError(node);
}
function deserializeReference(ctx, node) {
  return assignIndexedValue$1(ctx, node.i, getReference(deserializeString(node.s)));
}
function validateNodeList(node, list) {
  if (!Array.isArray(list))
    throw new SerovalMalformedNodeError(node);
}
function deserializeArray(ctx, depth, node) {
  const items = node.a;
  validateNodeList(node, items);
  const len = items.length;
  const result = assignIndexedValue$1(ctx, node.i, new Array(len));
  for (let i = 0, item;i < len; i++) {
    item = items[i];
    if (item)
      result[i] = deserialize$1(ctx, depth, item);
  }
  applyObjectFlag(result, node.o);
  return result;
}
function assignStringProperty(object, key, value) {
  if (isValidKey(key))
    object[key] = value;
  else
    Object.defineProperty(object, key, {
      value,
      configurable: true,
      enumerable: true,
      writable: true
    });
}
function assignProperty(ctx, depth, object, key, value) {
  if (typeof key === "string")
    assignStringProperty(object, deserializeString(key), deserialize$1(ctx, depth, value));
  else {
    const actual = deserialize$1(ctx, depth, key);
    switch (typeof actual) {
      case "string":
        assignStringProperty(object, actual, deserialize$1(ctx, depth, value));
        break;
      case "symbol":
        if (isValidSymbol(actual))
          object[actual] = deserialize$1(ctx, depth, value);
        break;
      default:
        throw new SerovalMalformedNodeError(key);
    }
  }
}
function assignNodeType(ctx, id, type) {
  ctx.base.refs.types.set(id, type);
}
function validateNodeType(ctx, node, id, type) {
  if (ctx.base.refs.types.get(id) !== type)
    throw new SerovalMalformedNodeError(node);
}
function deserializeProperties(ctx, depth, node, result) {
  const keys = node.k;
  validateNodeList(node, keys);
  validateNodeList(node, node.v);
  if (keys.length > 0)
    for (let i = 0, vals = node.v, len = keys.length;i < len; i++)
      assignProperty(ctx, depth, result, keys[i], vals[i]);
  return result;
}
function deserializeObject(ctx, depth, node) {
  const result = assignIndexedValue$1(ctx, node.i, node.t === 10 ? {} : Object.create(null));
  deserializeProperties(ctx, depth, node.p, result);
  applyObjectFlag(result, node.o);
  return result;
}
function deserializeDate(ctx, node) {
  return assignIndexedValue$1(ctx, node.i, new Date(node.s));
}
function deserializeTemporal(ctx, node) {
  if (!(ctx.base.features & 64))
    throw new SerovalUnsupportedNodeError(node);
  let value;
  switch (node.c) {
    case 0:
      value = Temporal.Instant.from(node.s);
      break;
    case 1:
      value = Temporal.Duration.from(node.s);
      break;
    case 2:
      value = Temporal.PlainDate.from(node.s);
      break;
    case 3:
      value = Temporal.PlainDateTime.from(node.s);
      break;
    case 4:
      value = Temporal.PlainMonthDay.from(node.s);
      break;
    case 5:
      value = Temporal.PlainTime.from(node.s);
      break;
    case 6:
      value = Temporal.PlainYearMonth.from(node.s);
      break;
    case 7:
      value = Temporal.ZonedDateTime.from(node.s);
      break;
    default:
      throw new SerovalMalformedNodeError(node);
  }
  return assignIndexedValue$1(ctx, node.i, value);
}
function deserializeRegExp(ctx, node) {
  if (ctx.base.features & 32) {
    const source = deserializeString(node.c);
    if (source.length > MAX_REGEXP_SOURCE_LENGTH)
      throw new SerovalMalformedNodeError(node);
    return assignIndexedValue$1(ctx, node.i, new RegExp(source, node.m));
  }
  throw new SerovalUnsupportedNodeError(node);
}
function deserializeSet(ctx, depth, node) {
  const result = assignIndexedValue$1(ctx, node.i, /* @__PURE__ */ new Set);
  validateNodeList(node, node.a);
  for (let i = 0, items = node.a, len = items.length;i < len; i++)
    result.add(deserialize$1(ctx, depth, items[i]));
  return result;
}
function deserializeMap(ctx, depth, node) {
  const result = assignIndexedValue$1(ctx, node.i, /* @__PURE__ */ new Map);
  validateNodeList(node, node.e.k);
  validateNodeList(node, node.e.v);
  for (let i = 0, keys = node.e.k, vals = node.e.v, len = keys.length;i < len; i++)
    result.set(deserialize$1(ctx, depth, keys[i]), deserialize$1(ctx, depth, vals[i]));
  return result;
}
function deserializeArrayBuffer(ctx, node) {
  if (typeof node.s !== "string")
    throw new SerovalMalformedNodeError(node);
  if (node.s.length > ctx.base.maxBase64Length)
    throw new RangeError("ArrayBuffer exceeds maxBase64Length (" + ctx.base.maxBase64Length + ")");
  const source = deserializeString(node.s);
  let buffer;
  if (source.length < MIN_NATIVE_BASE64_LENGTH || typeof Buffer === "undefined")
    buffer = ARRAY_BUFFER_CONSTRUCTOR(source);
  else {
    const decoded = atob(source);
    buffer = new ArrayBuffer(decoded.length);
    Buffer.from(buffer).write(decoded, "latin1");
  }
  return assignIndexedValue$1(ctx, node.i, buffer);
}
function deserializeTypedArray(ctx, depth, node) {
  var _node$b;
  const construct = getTypedArrayConstructor(node.c);
  const source = deserialize$1(ctx, depth, node.f);
  if (!(source instanceof ArrayBuffer))
    throw new SerovalMalformedNodeError(node);
  const offset = (_node$b = node.b) !== null && _node$b !== undefined ? _node$b : 0;
  if (offset < 0 || offset > source.byteLength)
    throw new SerovalMalformedNodeError(node);
  return assignIndexedValue$1(ctx, node.i, new construct(source, offset, node.l));
}
function deserializeDataView(ctx, depth, node) {
  var _node$b2;
  const source = deserialize$1(ctx, depth, node.f);
  if (!(source instanceof ArrayBuffer))
    throw new SerovalMalformedNodeError(node);
  const offset = (_node$b2 = node.b) !== null && _node$b2 !== undefined ? _node$b2 : 0;
  if (offset < 0 || offset > source.byteLength)
    throw new SerovalMalformedNodeError(node);
  return assignIndexedValue$1(ctx, node.i, new DataView(source, offset, node.l));
}
function deserializeDictionary(ctx, depth, node, result) {
  if (node.p) {
    const fields = deserializeProperties(ctx, depth, node.p, {});
    Object.defineProperties(result, Object.getOwnPropertyDescriptors(fields));
  }
  return result;
}
function deserializeAggregateError(ctx, depth, node) {
  return deserializeDictionary(ctx, depth, node, assignIndexedValue$1(ctx, node.i, new AggregateError([], deserializeString(node.m))));
}
function deserializeError(ctx, depth, node) {
  const construct = deserializeKnownValue(node, ERROR_CONSTRUCTOR, node.s);
  return deserializeDictionary(ctx, depth, node, assignIndexedValue$1(ctx, node.i, new construct(deserializeString(node.m))));
}
function deserializePromise(ctx, depth, node) {
  const deferred = PROMISE_CONSTRUCTOR();
  const result = assignIndexedValue$1(ctx, node.i, deferred.p);
  const deserialized = deserialize$1(ctx, depth, node.f);
  if (isThennable(deserialized))
    throw new SerovalMalformedNodeError(node.f);
  if (node.s)
    deferred.s(deserialized);
  else
    deferred.f(deserialized);
  return result;
}
function deserializeBoxed(ctx, depth, node) {
  return assignIndexedValue$1(ctx, node.i, Object(deserialize$1(ctx, depth, node.f)));
}
function deserializePlugin(ctx, depth, node) {
  const currentPlugins = ctx.base.plugins;
  if (currentPlugins) {
    const tag = deserializeString(node.c);
    for (let i = 0, len = currentPlugins.length;i < len; i++) {
      const plugin = currentPlugins[i];
      if (plugin.tag === tag)
        return assignIndexedValue$1(ctx, node.i, plugin.deserialize(node.s, new DeserializePluginContext(ctx, depth), { id: node.i }));
    }
  }
  throw new SerovalMissingPluginError(node.c);
}
function deserializePromiseConstructor(ctx, node) {
  const value = assignIndexedValue$1(ctx, node.i, assignIndexedValue$1(ctx, node.s, PROMISE_CONSTRUCTOR()).p);
  assignNodeType(ctx, node.s, 22);
  return value;
}
function deserializePromiseFulfill(ctx, depth, node) {
  const deferred = ctx.base.refs.get(node.i);
  if (deferred) {
    validateNodeType(ctx, node, node.i, 22);
    const deserialized = deserialize$1(ctx, depth, node.a[1]);
    if (isThennable(deserialized))
      throw new SerovalMalformedNodeError(node.a[1]);
    if (node.t === 23)
      deferred.s(deserialized);
    else
      deferred.f(deserialized);
    return;
  }
  throw new SerovalMissingInstanceError("Promise");
}
function deserializeIteratorFactoryInstance(ctx, depth, node) {
  deserialize$1(ctx, depth, node.a[0]);
  const source = deserialize$1(ctx, depth, node.a[1]);
  if (!isSequence(source))
    throw new SerovalMalformedNodeError(node.a[1]);
  return sequenceToIterator(source);
}
function deserializeAsyncIteratorFactoryInstance(ctx, depth, node) {
  deserialize$1(ctx, depth, node.a[0]);
  const source = deserialize$1(ctx, depth, node.a[1]);
  if (!isStream(source))
    throw new SerovalMalformedNodeError(node.a[1]);
  return streamToAsyncIterable(source);
}
function deserializeStreamConstructor(ctx, depth, node) {
  const result = assignIndexedValue$1(ctx, node.i, createStream());
  assignNodeType(ctx, node.i, 31);
  const items = node.a;
  validateNodeList(node, items);
  const len = items.length;
  if (len)
    for (let i = 0;i < len; i++)
      deserialize$1(ctx, depth, items[i]);
  return result;
}
function deserializeStreamNext(ctx, depth, node) {
  const deferred = ctx.base.refs.get(node.i);
  if (deferred) {
    validateNodeType(ctx, node, node.i, 31);
    deferred.next(deserialize$1(ctx, depth, node.f));
    return;
  }
  throw new SerovalMissingInstanceError("Stream");
}
function deserializeStreamThrow(ctx, depth, node) {
  const deferred = ctx.base.refs.get(node.i);
  if (deferred) {
    validateNodeType(ctx, node, node.i, 31);
    deferred.throw(deserialize$1(ctx, depth, node.f));
    return;
  }
  throw new SerovalMissingInstanceError("Stream");
}
function deserializeStreamReturn(ctx, depth, node) {
  const deferred = ctx.base.refs.get(node.i);
  if (deferred) {
    validateNodeType(ctx, node, node.i, 31);
    deferred.return(deserialize$1(ctx, depth, node.f));
    return;
  }
  throw new SerovalMissingInstanceError("Stream");
}
function deserializeIteratorFactory(ctx, depth, node) {
  deserialize$1(ctx, depth, node.f);
}
function deserializeAsyncIteratorFactory(ctx, depth, node) {
  deserialize$1(ctx, depth, node.a[1]);
}
function isSequenceIndex(value, size) {
  return Number.isInteger(value) && value >= -1 && value < size;
}
function deserializeSequence(ctx, depth, node) {
  validateNodeList(node, node.a);
  const size = node.a.length;
  if (!(isSequenceIndex(node.s, size) && isSequenceIndex(node.l, size)))
    throw new SerovalMalformedNodeError(node);
  const result = assignIndexedValue$1(ctx, node.i, createSequence([], node.s, node.l));
  for (let i = 0;i < size; i++)
    result.v[i] = deserialize$1(ctx, depth, node.a[i]);
  return result;
}
function deserialize$1(ctx, depth, node) {
  if (depth > ctx.base.depthLimit)
    throw new SerovalDepthLimitError(ctx.base.depthLimit);
  depth += 1;
  switch (node.t) {
    case 2:
      return deserializeKnownValue(node, CONSTANT_VAL, node.s);
    case 0:
      return Number(node.s);
    case 1:
      return deserializeString(String(node.s));
    case 3:
      if (String(node.s).length > MAX_BIGINT_LENGTH)
        throw new SerovalMalformedNodeError(node);
      return BigInt(node.s);
    case 4:
      return ctx.base.refs.get(node.i);
    case 18:
      return deserializeReference(ctx, node);
    case 9:
      return deserializeArray(ctx, depth, node);
    case 10:
    case 11:
      return deserializeObject(ctx, depth, node);
    case 5:
      return deserializeDate(ctx, node);
    case 6:
      return deserializeRegExp(ctx, node);
    case 7:
      return deserializeSet(ctx, depth, node);
    case 8:
      return deserializeMap(ctx, depth, node);
    case 19:
      return deserializeArrayBuffer(ctx, node);
    case 16:
    case 15:
      return deserializeTypedArray(ctx, depth, node);
    case 20:
      return deserializeDataView(ctx, depth, node);
    case 14:
      return deserializeAggregateError(ctx, depth, node);
    case 13:
      return deserializeError(ctx, depth, node);
    case 12:
      return deserializePromise(ctx, depth, node);
    case 17:
      return deserializeKnownValue(node, SYMBOL_REF, node.s);
    case 21:
      return deserializeBoxed(ctx, depth, node);
    case 25:
      return deserializePlugin(ctx, depth, node);
    case 22:
      return deserializePromiseConstructor(ctx, node);
    case 23:
    case 24:
      return deserializePromiseFulfill(ctx, depth, node);
    case 28:
      return deserializeIteratorFactoryInstance(ctx, depth, node);
    case 30:
      return deserializeAsyncIteratorFactoryInstance(ctx, depth, node);
    case 31:
      return deserializeStreamConstructor(ctx, depth, node);
    case 32:
      return deserializeStreamNext(ctx, depth, node);
    case 33:
      return deserializeStreamThrow(ctx, depth, node);
    case 34:
      return deserializeStreamReturn(ctx, depth, node);
    case 27:
      return deserializeIteratorFactory(ctx, depth, node);
    case 29:
      return deserializeAsyncIteratorFactory(ctx, depth, node);
    case 35:
      return deserializeSequence(ctx, depth, node);
    case 36:
      return deserializeTemporal(ctx, node);
    default:
      throw new SerovalUnsupportedNodeError(node);
  }
}
function deserializeTop(ctx, node) {
  try {
    return deserialize$1(ctx, 0, node);
  } catch (error) {
    throw new SerovalDeserializationError(error);
  }
}
function createFunction(parameters, body) {
  if (IS_MODERN)
    return (parameters.length === 1 ? parameters[0] : "(" + parameters.join(",") + ")") + "=>" + (body.startsWith("{") ? "(" + body + ")" : body);
  return "function(" + parameters.join(",") + "){return " + body + "}";
}
function createEffectfulFunction(parameters, body) {
  if (IS_MODERN)
    return (parameters.length === 1 ? parameters[0] : "(" + parameters.join(",") + ")") + "=>{" + body + "}";
  return "function(" + parameters.join(",") + "){" + body + "}";
}
function getIdentifier(index) {
  let mod = index % REF_START_CHARS_LEN;
  let ref = REF_START_CHARS[mod];
  index = (index - mod) / REF_START_CHARS_LEN;
  while (index > 0) {
    mod = index % REF_CHARS_LEN;
    ref += REF_CHARS[mod];
    index = (index - mod) / REF_CHARS_LEN;
  }
  return ref;
}
function isValidIdentifier(name) {
  const char = name[0];
  return (char === "$" || char === "_" || char >= "A" && char <= "Z" || char >= "a" && char <= "z") && IDENTIFIER_CHECK.test(name);
}
function getAssignmentExpression(assignment) {
  switch (assignment.t) {
    case 0:
      return assignment.s + "=" + assignment.v;
    case 2:
      return assignment.s + ".set(" + assignment.k + "," + assignment.v + ")";
    case 1:
      return assignment.s + ".add(" + assignment.v + ")";
    case 3:
      return assignment.s + ".delete(" + assignment.k + ")";
    case 4:
      return "Object.defineProperty(" + assignment.s + ',"__proto__",{value:' + assignment.k + ",configurable:!0,enumerable:!0,writable:!0})";
  }
}
function mergeAssignments(assignments) {
  const newAssignments = [];
  let current = assignments[0];
  let chainLength = 1;
  for (let i = 1, len = assignments.length, item, prev = current;i < len; i++) {
    item = assignments[i];
    if (chainLength === MAX_ASSIGNMENT_CHAIN_LENGTH) {
      newAssignments.push(current);
      current = item;
      chainLength = 0;
    } else if (item.t === 0 && prev.t === 0 && item.v === prev.v)
      current = {
        t: 0,
        s: item.s,
        k: undefined,
        v: getAssignmentExpression(current)
      };
    else if (item.t === 2 && prev.t === 2 && item.s === prev.s)
      current = {
        t: 2,
        s: getAssignmentExpression(current),
        k: item.k,
        v: item.v
      };
    else if (item.t === 1 && prev.t === 1 && item.s === prev.s)
      current = {
        t: 1,
        s: getAssignmentExpression(current),
        k: undefined,
        v: item.v
      };
    else if (item.t === 3 && prev.t === 2 && item.s === prev.s)
      current = {
        t: 3,
        s: getAssignmentExpression(current),
        k: item.k,
        v: undefined
      };
    else {
      newAssignments.push(current);
      current = item;
      chainLength = 0;
    }
    chainLength++;
    prev = item;
  }
  newAssignments.push(current);
  return newAssignments;
}
function resolveAssignments(assignments) {
  if (assignments.length) {
    let result = "";
    const merged = mergeAssignments(assignments);
    for (let i = 0, len = merged.length;i < len; i++)
      result += getAssignmentExpression(merged[i]) + ",";
    return result;
  }
}
function createBaseSerializerContext(mode, options) {
  return {
    mode,
    plugins: options.plugins,
    features: options.features,
    marked: new Set(options.markedRefs),
    stack: [],
    flags: [],
    assignments: []
  };
}
function createCrossSerializerContext(options) {
  return {
    mode: 2,
    base: createBaseSerializerContext(2, options),
    state: options,
    child: undefined
  };
}
function getVanillaRefParam(state, index) {
  let actualIndex = state.valid.get(index);
  if (actualIndex == null) {
    actualIndex = state.valid.size;
    state.valid.set(index, actualIndex);
  }
  let identifier = state.vars[actualIndex];
  if (identifier == null) {
    identifier = getIdentifier(actualIndex);
    state.vars[actualIndex] = identifier;
  }
  return identifier;
}
function getCrossRefParam(id) {
  return "$R[" + id + "]";
}
function getRefParam(ctx, id) {
  return ctx.mode === 1 ? getVanillaRefParam(ctx.state, id) : getCrossRefParam(id);
}
function markSerializerRef(ctx, id) {
  ctx.marked.add(id);
}
function isSerializerRefMarked(ctx, id) {
  return ctx.marked.has(id);
}
function pushObjectFlag(ctx, flag, id) {
  if (flag !== 0) {
    markSerializerRef(ctx.base, id);
    ctx.base.flags.push({
      type: flag,
      value: getRefParam(ctx, id)
    });
  }
}
function resolveFlags(ctx) {
  let result = "";
  for (let i = 0, current = ctx.flags, len = current.length;i < len; i++) {
    const flag = current[i];
    result += OBJECT_FLAG_CONSTRUCTOR[flag.type] + "(" + flag.value + "),";
  }
  return result;
}
function resolvePatches(ctx) {
  const assignments = resolveAssignments(ctx.assignments);
  const flags = resolveFlags(ctx);
  if (assignments) {
    if (flags)
      return assignments + flags;
    return assignments;
  }
  return flags;
}
function createAssignment(ctx, source, value) {
  ctx.assignments.push({
    t: 0,
    s: source,
    k: undefined,
    v: value
  });
}
function createAddAssignment(ctx, ref, value) {
  ctx.base.assignments.push({
    t: 1,
    s: getRefParam(ctx, ref),
    k: undefined,
    v: value
  });
}
function createSetAssignment(ctx, ref, key, value) {
  ctx.base.assignments.push({
    t: 2,
    s: getRefParam(ctx, ref),
    k: key,
    v: value
  });
}
function createDeleteAssignment(ctx, ref, key) {
  ctx.base.assignments.push({
    t: 3,
    s: getRefParam(ctx, ref),
    k: key,
    v: undefined
  });
}
function createArrayAssign(ctx, ref, index, value) {
  createAssignment(ctx.base, getRefParam(ctx, ref) + "[" + index + "]", value);
}
function createObjectAssign(ctx, ref, key, value) {
  if (!isValidKey(key)) {
    ctx.base.assignments.push({
      t: 4,
      s: getRefParam(ctx, ref),
      k: value,
      v: undefined
    });
    return;
  }
  createAssignment(ctx.base, getRefParam(ctx, ref) + "." + key, value);
}
function createSequenceAssign(ctx, ref, index, value) {
  createAssignment(ctx.base, getRefParam(ctx, ref) + ".v[" + index + "]", value);
}
function isIndexedValueInStack(ctx, node) {
  return node.t === 4 && ctx.stack.includes(node.i);
}
function hasMarkedNode(ctx, node) {
  if (Array.isArray(node)) {
    for (let i = 0, len = node.length;i < len; i++)
      if (hasMarkedNode(ctx, node[i]))
        return true;
    return false;
  }
  if (node == null || typeof node !== "object")
    return false;
  const current = node;
  if (current.t !== 4 && typeof current.i === "number" && isSerializerRefMarked(ctx, current.i))
    return true;
  for (const key in current)
    if (hasMarkedNode(ctx, current[key]))
      return true;
  return false;
}
function assignIndexedValue(ctx, index, value) {
  if (ctx.mode === 1 && !isSerializerRefMarked(ctx.base, index))
    return value;
  return getRefParam(ctx, index) + "=" + value;
}
function serializeReference(node) {
  return '__SEROVAL_REFS__.get("' + node.s + '")';
}
function serializeArrayItem(ctx, id, item, index) {
  if (item) {
    if (isIndexedValueInStack(ctx.base, item)) {
      markSerializerRef(ctx.base, id);
      createArrayAssign(ctx, id, index, getRefParam(ctx, item.i));
      return "";
    }
    return serialize$1(ctx, item);
  }
  return "";
}
function serializeArray(ctx, node) {
  const id = node.i;
  const list = node.a;
  const len = list.length;
  if (len > 0) {
    ctx.base.stack.push(id);
    let values = serializeArrayItem(ctx, id, list[0], 0);
    let isHoley = values === "";
    for (let i = 1, item;i < len; i++) {
      item = serializeArrayItem(ctx, id, list[i], i);
      values += "," + item;
      isHoley = item === "";
    }
    ctx.base.stack.pop();
    pushObjectFlag(ctx, node.o, node.i);
    return "[" + values + (isHoley ? ",]" : "]");
  }
  return "[]";
}
function serializeProperty(ctx, source, key, val) {
  if (typeof key === "string") {
    const check = Number(key);
    const isIdentifier = check >= 0 && check.toString() === key || isValidIdentifier(key);
    if (isIndexedValueInStack(ctx.base, val)) {
      const refParam = getRefParam(ctx, val.i);
      markSerializerRef(ctx.base, source.i);
      if (isIdentifier && check !== check)
        createObjectAssign(ctx, source.i, key, refParam);
      else
        createArrayAssign(ctx, source.i, isIdentifier ? key : '"' + key + '"', refParam);
      return "";
    }
    if (isValidKey(key))
      return (isIdentifier ? key : '"' + key + '"') + ":" + serialize$1(ctx, val);
    return '["' + key + '"]:' + serialize$1(ctx, val);
  }
  return "[" + serialize$1(ctx, key) + "]:" + serialize$1(ctx, val);
}
function serializeProperties(ctx, source, record) {
  const keys = record.k;
  const len = keys.length;
  if (len > 0) {
    const values = record.v;
    ctx.base.stack.push(source.i);
    let result = serializeProperty(ctx, source, keys[0], values[0]);
    for (let i = 1, item = result;i < len; i++) {
      item = serializeProperty(ctx, source, keys[i], values[i]);
      result += (item && result && ",") + item;
    }
    ctx.base.stack.pop();
    return "{" + result + "}";
  }
  return "{}";
}
function serializeObject(ctx, node) {
  pushObjectFlag(ctx, node.o, node.i);
  return serializeProperties(ctx, node, node.p);
}
function serializeWithObjectAssign(ctx, source, value, serialized) {
  const fields = serializeProperties(ctx, source, value);
  if (fields !== "{}")
    return "Object.assign(" + serialized + "," + fields + ")";
  return serialized;
}
function serializeStringKeyAssignment(ctx, source, mainAssignments, key, value) {
  const base = ctx.base;
  const serialized = serialize$1(ctx, value);
  const check = Number(key);
  const isIdentifier = check >= 0 && check.toString() === key || isValidIdentifier(key);
  if (isIndexedValueInStack(base, value)) {
    if (isIdentifier && check !== check)
      createObjectAssign(ctx, source.i, key, serialized);
    else
      createArrayAssign(ctx, source.i, isIdentifier ? key : '"' + key + '"', serialized);
  } else {
    const parentAssignment = base.assignments;
    base.assignments = mainAssignments;
    if (isIdentifier && check !== check)
      createObjectAssign(ctx, source.i, key, serialized);
    else
      createArrayAssign(ctx, source.i, isIdentifier ? key : '"' + key + '"', serialized);
    base.assignments = parentAssignment;
  }
}
function serializeAssignment(ctx, source, mainAssignments, key, value) {
  if (typeof key === "string")
    serializeStringKeyAssignment(ctx, source, mainAssignments, key, value);
  else {
    const base = ctx.base;
    const parent = base.stack;
    base.stack = [];
    const serialized = serialize$1(ctx, value);
    base.stack = parent;
    const parentAssignment = base.assignments;
    base.assignments = mainAssignments;
    createArrayAssign(ctx, source.i, serialize$1(ctx, key), serialized);
    base.assignments = parentAssignment;
  }
}
function serializeAssignments(ctx, source, node) {
  const keys = node.k;
  const len = keys.length;
  if (len > 0) {
    const mainAssignments = [];
    const values = node.v;
    ctx.base.stack.push(source.i);
    for (let i = 0;i < len; i++)
      serializeAssignment(ctx, source, mainAssignments, keys[i], values[i]);
    ctx.base.stack.pop();
    return resolveAssignments(mainAssignments);
  }
}
function serializeDictionary(ctx, node, init) {
  if (node.p) {
    const base = ctx.base;
    if (base.features & 8)
      init = serializeWithObjectAssign(ctx, node, node.p, init);
    else {
      markSerializerRef(base, node.i);
      const assignments = serializeAssignments(ctx, node, node.p);
      if (assignments)
        return "(" + assignIndexedValue(ctx, node.i, init) + "," + assignments + getRefParam(ctx, node.i) + ")";
    }
  }
  return init;
}
function serializeNullConstructor(ctx, node) {
  pushObjectFlag(ctx, node.o, node.i);
  return serializeDictionary(ctx, node, NULL_CONSTRUCTOR);
}
function serializeDate(node) {
  return 'new Date("' + node.s + '")';
}
function serializeTemporal(ctx, node) {
  if (ctx.base.features & 64)
    return TEMPORAL_CONSTRUCTOR[node.c] + '.from("' + node.s + '")';
  throw new SerovalUnsupportedNodeError(node);
}
function serializeRegExp(ctx, node) {
  if (ctx.base.features & 32) {
    if (node.c.includes("\\x3C"))
      return 'new RegExp("' + node.c + '","' + node.m + '")';
    return "/" + deserializeString(node.c) + "/" + node.m;
  }
  throw new SerovalUnsupportedNodeError(node);
}
function serializeSetItem(ctx, id, item) {
  const base = ctx.base;
  if (isIndexedValueInStack(base, item)) {
    markSerializerRef(base, id);
    createAddAssignment(ctx, id, getRefParam(ctx, item.i));
    return "";
  }
  return serialize$1(ctx, item);
}
function serializeSet(ctx, node) {
  let serialized = SET_CONSTRUCTOR;
  const items = node.a;
  const size = items.length;
  const id = node.i;
  if (size > 0) {
    ctx.base.stack.push(id);
    let result = serializeSetItem(ctx, id, items[0]);
    for (let i = 1, item = result;i < size; i++) {
      item = serializeSetItem(ctx, id, items[i]);
      result += (item && result && ",") + item;
    }
    ctx.base.stack.pop();
    if (result)
      serialized += "([" + result + "])";
  }
  return serialized;
}
function serializeMapEntry(ctx, id, key, val, sentinel) {
  const base = ctx.base;
  if (isIndexedValueInStack(base, key)) {
    const keyRef = getRefParam(ctx, key.i);
    markSerializerRef(base, id);
    if (isIndexedValueInStack(base, val)) {
      createSetAssignment(ctx, id, keyRef, getRefParam(ctx, val.i));
      return "";
    }
    if (val.t !== 4 && val.i != null && hasMarkedNode(base, val)) {
      markSerializerRef(base, val.i);
      const serialized = "(" + serialize$1(ctx, val) + ",[" + sentinel + "," + sentinel + "])";
      createSetAssignment(ctx, id, keyRef, getRefParam(ctx, val.i));
      createDeleteAssignment(ctx, id, sentinel);
      return serialized;
    }
    const parent = base.stack;
    base.stack = [];
    createSetAssignment(ctx, id, keyRef, serialize$1(ctx, val));
    base.stack = parent;
    return "";
  }
  if (isIndexedValueInStack(base, val)) {
    const valueRef = getRefParam(ctx, val.i);
    markSerializerRef(base, id);
    if (key.t !== 4 && key.i != null && hasMarkedNode(base, key)) {
      markSerializerRef(base, key.i);
      const serialized = "(" + serialize$1(ctx, key) + ",[" + sentinel + "," + sentinel + "])";
      createSetAssignment(ctx, id, getRefParam(ctx, key.i), valueRef);
      createDeleteAssignment(ctx, id, sentinel);
      return serialized;
    }
    const parent = base.stack;
    base.stack = [];
    createSetAssignment(ctx, id, serialize$1(ctx, key), valueRef);
    base.stack = parent;
    return "";
  }
  return "[" + serialize$1(ctx, key) + "," + serialize$1(ctx, val) + "]";
}
function serializeMap(ctx, node) {
  let serialized = MAP_CONSTRUCTOR;
  const keys = node.e.k;
  const size = keys.length;
  const id = node.i;
  const sentinel = node.f;
  const sentinelId = getRefParam(ctx, sentinel.i);
  const base = ctx.base;
  if (size > 0) {
    const vals = node.e.v;
    base.stack.push(id);
    let result = serializeMapEntry(ctx, id, keys[0], vals[0], sentinelId);
    for (let i = 1, item = result;i < size; i++) {
      item = serializeMapEntry(ctx, id, keys[i], vals[i], sentinelId);
      result += (item && result && ",") + item;
    }
    base.stack.pop();
    if (result)
      serialized += "([" + result + "])";
  }
  if (sentinel.t === 26) {
    markSerializerRef(base, sentinel.i);
    serialized = "(" + serialize$1(ctx, sentinel) + "," + serialized + ")";
  }
  return serialized;
}
function serializeArrayBuffer(ctx, node) {
  return getConstructor(ctx, node.f) + '("' + node.s + '")';
}
function serializeTypedArray(ctx, node) {
  return "new " + node.c + "(" + serialize$1(ctx, node.f) + "," + node.b + "," + node.l + ")";
}
function serializeDataView(ctx, node) {
  return "new DataView(" + serialize$1(ctx, node.f) + "," + node.b + "," + node.l + ")";
}
function serializeAggregateError(ctx, node) {
  const id = node.i;
  ctx.base.stack.push(id);
  const serialized = serializeDictionary(ctx, node, 'new AggregateError([],"' + node.m + '")');
  ctx.base.stack.pop();
  return serialized;
}
function serializeError(ctx, node) {
  return serializeDictionary(ctx, node, "new " + ERROR_CONSTRUCTOR_STRING[node.s] + '("' + node.m + '")');
}
function serializePromise(ctx, node) {
  let serialized;
  const fulfilled = node.f;
  const id = node.i;
  const promiseConstructor = node.s ? PROMISE_RESOLVE : PROMISE_REJECT;
  const base = ctx.base;
  if (isIndexedValueInStack(base, fulfilled)) {
    const ref = getRefParam(ctx, fulfilled.i);
    serialized = promiseConstructor + (node.s ? "().then(" + createFunction([], ref) + ")" : "().catch(" + createEffectfulFunction([], "throw " + ref) + ")");
  } else {
    base.stack.push(id);
    const result = serialize$1(ctx, fulfilled);
    base.stack.pop();
    serialized = promiseConstructor + "(" + result + ")";
  }
  return serialized;
}
function serializeBoxed(ctx, node) {
  return "Object(" + serialize$1(ctx, node.f) + ")";
}
function getConstructor(ctx, node) {
  const current = serialize$1(ctx, node);
  return node.t === 4 ? current : "(" + current + ")";
}
function serializePromiseConstructor(ctx, node) {
  if (ctx.mode === 1)
    throw new SerovalUnsupportedNodeError(node);
  return "(" + assignIndexedValue(ctx, node.s, getConstructor(ctx, node.f) + "()") + ").p";
}
function serializePromiseResolve(ctx, node) {
  if (ctx.mode === 1)
    throw new SerovalUnsupportedNodeError(node);
  return getConstructor(ctx, node.a[0]) + "(" + getRefParam(ctx, node.i) + "," + serialize$1(ctx, node.a[1]) + ")";
}
function serializePromiseReject(ctx, node) {
  if (ctx.mode === 1)
    throw new SerovalUnsupportedNodeError(node);
  return getConstructor(ctx, node.a[0]) + "(" + getRefParam(ctx, node.i) + "," + serialize$1(ctx, node.a[1]) + ")";
}
function serializePlugin(ctx, node) {
  const currentPlugins = ctx.base.plugins;
  if (currentPlugins)
    for (let i = 0, len = currentPlugins.length;i < len; i++) {
      const plugin = currentPlugins[i];
      if (plugin.tag === node.c) {
        if (ctx.child == null)
          ctx.child = new SerializePluginContext(ctx);
        return plugin.serialize(node.s, ctx.child, { id: node.i });
      }
    }
  throw new SerovalMissingPluginError(node.c);
}
function serializeIteratorFactory(ctx, node) {
  let result = "";
  let initialized = false;
  if (node.f.t !== 4) {
    markSerializerRef(ctx.base, node.f.i);
    result = "(" + serialize$1(ctx, node.f) + ",";
    initialized = true;
  }
  result += assignIndexedValue(ctx, node.i, "(" + SERIALIZED_ITERATOR_CONSTRUCTOR + ")(" + getRefParam(ctx, node.f.i) + ")");
  if (initialized)
    result += ")";
  return result;
}
function serializeIteratorFactoryInstance(ctx, node) {
  return getConstructor(ctx, node.a[0]) + "(" + serialize$1(ctx, node.a[1]) + ")";
}
function serializeAsyncIteratorFactory(ctx, node) {
  const promise = node.a[0];
  const symbol = node.a[1];
  const base = ctx.base;
  let result = "";
  if (promise.t !== 4) {
    markSerializerRef(base, promise.i);
    result += "(" + serialize$1(ctx, promise);
  }
  if (symbol.t !== 4) {
    markSerializerRef(base, symbol.i);
    result += (result ? "," : "(") + serialize$1(ctx, symbol);
  }
  if (result)
    result += ",";
  const iterator = assignIndexedValue(ctx, node.i, "(" + SERIALIZED_ASYNC_ITERATOR_CONSTRUCTOR + ")(" + getRefParam(ctx, symbol.i) + "," + getRefParam(ctx, promise.i) + ")");
  if (result)
    return result + iterator + ")";
  return iterator;
}
function serializeAsyncIteratorFactoryInstance(ctx, node) {
  return getConstructor(ctx, node.a[0]) + "(" + serialize$1(ctx, node.a[1]) + ")";
}
function serializeStreamConstructor(ctx, node) {
  const result = assignIndexedValue(ctx, node.i, getConstructor(ctx, node.f) + "()");
  const len = node.a.length;
  if (len) {
    let values = serialize$1(ctx, node.a[0]);
    for (let i = 1;i < len; i++)
      values += "," + serialize$1(ctx, node.a[i]);
    return "(" + result + "," + values + "," + getRefParam(ctx, node.i) + ")";
  }
  return result;
}
function serializeStreamNext(ctx, node) {
  return getRefParam(ctx, node.i) + ".next(" + serialize$1(ctx, node.f) + ")";
}
function serializeStreamThrow(ctx, node) {
  return getRefParam(ctx, node.i) + ".throw(" + serialize$1(ctx, node.f) + ")";
}
function serializeStreamReturn(ctx, node) {
  return getRefParam(ctx, node.i) + ".return(" + serialize$1(ctx, node.f) + ")";
}
function serializeSequenceItem(ctx, id, index, item) {
  const base = ctx.base;
  if (isIndexedValueInStack(base, item)) {
    markSerializerRef(base, id);
    createSequenceAssign(ctx, id, index, getRefParam(ctx, item.i));
    return "";
  }
  return serialize$1(ctx, item);
}
function serializeSequence(ctx, node) {
  const items = node.a;
  const size = items.length;
  const id = node.i;
  if (size > 0) {
    ctx.base.stack.push(id);
    let result = serializeSequenceItem(ctx, id, 0, items[0]);
    for (let i = 1, item = result;i < size; i++) {
      item = serializeSequenceItem(ctx, id, i, items[i]);
      result += (item && result && ",") + item;
    }
    ctx.base.stack.pop();
    if (result)
      return "{__SEROVAL_SEQUENCE__:!0,v:[" + result + "],t:" + node.s + ",d:" + node.l + "}";
  }
  return "{__SEROVAL_SEQUENCE__:!0,v:[],t:-1,d:0}";
}
function serializeAssignable(ctx, node) {
  switch (node.t) {
    case 17:
      return SYMBOL_STRING[node.s];
    case 18:
      return serializeReference(node);
    case 9:
      return serializeArray(ctx, node);
    case 10:
      return serializeObject(ctx, node);
    case 11:
      return serializeNullConstructor(ctx, node);
    case 5:
      return serializeDate(node);
    case 6:
      return serializeRegExp(ctx, node);
    case 7:
      return serializeSet(ctx, node);
    case 8:
      return serializeMap(ctx, node);
    case 19:
      return serializeArrayBuffer(ctx, node);
    case 16:
    case 15:
      return serializeTypedArray(ctx, node);
    case 20:
      return serializeDataView(ctx, node);
    case 14:
      return serializeAggregateError(ctx, node);
    case 13:
      return serializeError(ctx, node);
    case 12:
      return serializePromise(ctx, node);
    case 21:
      return serializeBoxed(ctx, node);
    case 22:
      return serializePromiseConstructor(ctx, node);
    case 25:
      return serializePlugin(ctx, node);
    case 26:
      return SPECIAL_REF_STRING[node.s];
    case 35:
      return serializeSequence(ctx, node);
    case 36:
      return serializeTemporal(ctx, node);
    default:
      throw new SerovalUnsupportedNodeError(node);
  }
}
function serialize$1(ctx, node) {
  switch (node.t) {
    case 2:
      return CONSTANT_STRING[node.s];
    case 0:
      return "" + node.s;
    case 1:
      return '"' + node.s + '"';
    case 3:
      return node.s + "n";
    case 4:
      return getRefParam(ctx, node.i);
    case 23:
      return serializePromiseResolve(ctx, node);
    case 24:
      return serializePromiseReject(ctx, node);
    case 27:
      return serializeIteratorFactory(ctx, node);
    case 28:
      return serializeIteratorFactoryInstance(ctx, node);
    case 29:
      return serializeAsyncIteratorFactory(ctx, node);
    case 30:
      return serializeAsyncIteratorFactoryInstance(ctx, node);
    case 31:
      return serializeStreamConstructor(ctx, node);
    case 32:
      return serializeStreamNext(ctx, node);
    case 33:
      return serializeStreamThrow(ctx, node);
    case 34:
      return serializeStreamReturn(ctx, node);
    default:
      return assignIndexedValue(ctx, node.i, serializeAssignable(ctx, node));
  }
}
function serializeTopCross(ctx, tree) {
  const result = serialize$1(ctx, tree);
  const id = tree.i;
  if (id == null)
    return result;
  const patches = resolvePatches(ctx.base);
  const ref = getRefParam(ctx, id);
  const scopeId = ctx.state.scopeId;
  const params = scopeId == null ? "" : "$R";
  const body = patches ? "(" + result + "," + patches + ref + ")" : result;
  if (params === "") {
    if (tree.t === 10 && !patches)
      return "(" + body + ")";
    return body;
  }
  const args = scopeId == null ? "()" : '($R["' + serializeString(scopeId) + '"])';
  return "(" + createFunction([params], body) + ")" + args;
}
function createStreamParserState(options) {
  return {
    alive: true,
    pending: 0,
    initial: true,
    buffer: [],
    onParse: options.onParse,
    onError: options.onError,
    onDone: options.onDone,
    cleanups: []
  };
}
function createStreamParserContext(options) {
  return {
    type: 2,
    base: createBaseParserContext(2, options),
    state: createStreamParserState(options)
  };
}
function parseItems(ctx, depth, current) {
  const nodes = [];
  for (let i = 0, len = current.length;i < len; i++)
    if (i in current)
      nodes[i] = parseSOS(ctx, depth, current[i]);
    else
      nodes[i] = 0;
  return nodes;
}
function parseArray(ctx, depth, id, current) {
  return createArrayNode(id, current, parseItems(ctx, depth, current));
}
function parseProperties(ctx, depth, properties) {
  const entries = Object.entries(properties);
  const keyNodes = [];
  const valueNodes = [];
  for (let i = 0, len = entries.length;i < len; i++) {
    keyNodes.push(serializeString(entries[i][0]));
    valueNodes.push(parseSOS(ctx, depth, entries[i][1]));
  }
  if (SYM_ITERATOR in properties) {
    keyNodes.push(parseWellKnownSymbol(ctx.base, SYM_ITERATOR));
    valueNodes.push(createIteratorFactoryInstanceNode(parseIteratorFactory(ctx.base), parseSOS(ctx, depth, createSequenceFromIterable(properties))));
  }
  if (SYM_ASYNC_ITERATOR in properties) {
    keyNodes.push(parseWellKnownSymbol(ctx.base, SYM_ASYNC_ITERATOR));
    valueNodes.push(createAsyncIteratorFactoryInstanceNode(parseAsyncIteratorFactory(ctx.base), parseSOS(ctx, depth, ctx.type === 1 ? createStream() : createStreamFromAsyncIterable(properties, ctx.state.cleanups))));
  }
  if (SYM_TO_STRING_TAG in properties) {
    keyNodes.push(parseWellKnownSymbol(ctx.base, SYM_TO_STRING_TAG));
    valueNodes.push(createStringNode(properties[SYM_TO_STRING_TAG]));
  }
  if (SYM_IS_CONCAT_SPREADABLE in properties) {
    keyNodes.push(parseWellKnownSymbol(ctx.base, SYM_IS_CONCAT_SPREADABLE));
    valueNodes.push(properties[SYM_IS_CONCAT_SPREADABLE] ? TRUE_NODE : FALSE_NODE);
  }
  return {
    k: keyNodes,
    v: valueNodes
  };
}
function parsePlainObject(ctx, depth, id, current, empty) {
  return createObjectNode(id, current, empty, parseProperties(ctx, depth, current));
}
function parseBoxed(ctx, depth, id, current) {
  return createBoxedNode(id, parseSOS(ctx, depth, current.valueOf()));
}
function parseTypedArray(ctx, depth, id, current) {
  current = getArrayBufferView(ctx.base, current);
  return createTypedArrayNode(id, current, parseSOS(ctx, depth, current.buffer));
}
function parseBigIntTypedArray(ctx, depth, id, current) {
  current = getArrayBufferView(ctx.base, current);
  return createBigIntTypedArrayNode(id, current, parseSOS(ctx, depth, current.buffer));
}
function parseDataView(ctx, depth, id, current) {
  current = getArrayBufferView(ctx.base, current);
  return createDataViewNode(id, current, parseSOS(ctx, depth, current.buffer));
}
function parseError(ctx, depth, id, current) {
  const options = getErrorOptions(current, ctx.base.features);
  return createErrorNode(id, current, options ? parseProperties(ctx, depth, options) : undefined);
}
function parseAggregateError(ctx, depth, id, current) {
  const options = getErrorOptions(current, ctx.base.features);
  return createAggregateErrorNode(id, current, options ? parseProperties(ctx, depth, options) : undefined);
}
function parseMap(ctx, depth, id, current) {
  const sentinel = parseMapSentinel(ctx.base);
  const keyNodes = [];
  const valueNodes = [];
  for (const [key, value] of current.entries()) {
    keyNodes.push(parseSOS(ctx, depth, key));
    valueNodes.push(parseSOS(ctx, depth, value));
  }
  return createMapNode(id, sentinel, keyNodes, valueNodes);
}
function parseSet(ctx, depth, id, current) {
  const items = [];
  for (const item of current.keys())
    items.push(parseSOS(ctx, depth, item));
  return createSetNode(id, items);
}
function parseStream(ctx, depth, id, current) {
  const result = createStreamConstructorNode(id, parseSpecialReference(ctx.base, 4), []);
  if (ctx.type === 1)
    return result;
  pushPendingState(ctx);
  current.on({
    next: (value) => {
      if (ctx.state.alive) {
        const parsed = parseWithError(ctx, depth, value);
        if (parsed)
          onParse(ctx, createStreamNextNode(id, parsed));
      }
    },
    throw: (value) => {
      if (ctx.state.alive) {
        const parsed = parseWithError(ctx, depth, value);
        if (parsed)
          onParse(ctx, createStreamThrowNode(id, parsed));
      }
      popPendingState(ctx);
    },
    return: (value) => {
      if (ctx.state.alive) {
        const parsed = parseWithError(ctx, depth, value);
        if (parsed)
          onParse(ctx, createStreamReturnNode(id, parsed));
      }
      popPendingState(ctx);
    }
  });
  return result;
}
function handlePromiseSuccess(id, depth, data) {
  if (this.state.alive) {
    const parsed = parseWithError(this, depth, data);
    if (parsed)
      onParse(this, createSerovalNode(23, id, undefined, undefined, undefined, undefined, undefined, [parseSpecialReference(this.base, 2), parsed], undefined, undefined, undefined, undefined));
    popPendingState(this);
  }
}
function handlePromiseFailure(id, depth, data) {
  if (this.state.alive) {
    const parsed = parseWithError(this, depth, data);
    if (parsed)
      onParse(this, createSerovalNode(24, id, undefined, undefined, undefined, undefined, undefined, [parseSpecialReference(this.base, 3), parsed], undefined, undefined, undefined, undefined));
  }
  popPendingState(this);
}
function parsePromise(ctx, depth, id, current) {
  const resolver = createIndexForValue(ctx.base, {});
  if (ctx.type === 2) {
    pushPendingState(ctx);
    current.then(handlePromiseSuccess.bind(ctx, resolver, depth), handlePromiseFailure.bind(ctx, resolver, depth));
  }
  return createPromiseConstructorNode(ctx.base, id, resolver);
}
function parsePluginSync(ctx, depth, id, current, currentPlugins) {
  for (let i = 0, len = currentPlugins.length;i < len; i++) {
    const plugin = currentPlugins[i];
    if (plugin.parse.sync && plugin.test(current))
      return createPluginNode(id, plugin.tag, plugin.parse.sync(current, new SyncParsePluginContext(ctx, depth), { id }));
  }
}
function parsePluginStream(ctx, depth, id, current, currentPlugins) {
  for (let i = 0, len = currentPlugins.length;i < len; i++) {
    const plugin = currentPlugins[i];
    if (plugin.parse.stream && plugin.test(current))
      return createPluginNode(id, plugin.tag, plugin.parse.stream(current, new StreamParsePluginContext(ctx, depth), { id }));
  }
}
function parsePlugin(ctx, depth, id, current) {
  const currentPlugins = ctx.base.plugins;
  if (currentPlugins)
    return ctx.type === 1 ? parsePluginSync(ctx, depth, id, current, currentPlugins) : parsePluginStream(ctx, depth, id, current, currentPlugins);
}
function parseSequence(ctx, depth, id, current) {
  const nodes = [];
  for (let i = 0, len = current.v.length;i < len; i++)
    nodes[i] = parseSOS(ctx, depth, current.v[i]);
  return createSequenceNode(id, nodes, current.t, current.d);
}
function parseObjectPhase2(ctx, depth, id, current, currentClass) {
  switch (currentClass) {
    case Object:
      return parsePlainObject(ctx, depth, id, current, false);
    case undefined:
      return parsePlainObject(ctx, depth, id, current, true);
    case Date:
      return createDateNode(id, current);
    case Error:
    case EvalError:
    case RangeError:
    case ReferenceError:
    case SyntaxError:
    case TypeError:
    case URIError:
      return parseError(ctx, depth, id, current);
    case Number:
    case Boolean:
    case String:
    case BigInt:
      return parseBoxed(ctx, depth, id, current);
    case ArrayBuffer:
      return createArrayBufferNode(ctx.base, id, current);
    case Int8Array:
    case Int16Array:
    case Int32Array:
    case Uint8Array:
    case Uint16Array:
    case Uint32Array:
    case Uint8ClampedArray:
    case Float32Array:
    case Float64Array:
      return parseTypedArray(ctx, depth, id, current);
    case DataView:
      return parseDataView(ctx, depth, id, current);
    case Map:
      return parseMap(ctx, depth, id, current);
    case Set:
      return parseSet(ctx, depth, id, current);
  }
  if (currentClass === Promise || current instanceof Promise)
    return parsePromise(ctx, depth, id, current);
  const currentFeatures = ctx.base.features;
  if (currentFeatures & 32 && currentClass === RegExp)
    return createRegExpNode(id, current);
  if (currentFeatures & 16)
    switch (currentClass) {
      case BigInt64Array:
      case BigUint64Array:
        return parseBigIntTypedArray(ctx, depth, id, current);
    }
  if (currentFeatures & 1 && typeof AggregateError !== "undefined" && (currentClass === AggregateError || current instanceof AggregateError))
    return parseAggregateError(ctx, depth, id, current);
  if (currentFeatures & 64 && typeof Temporal !== "undefined")
    switch (currentClass) {
      case Temporal.Instant:
        return createTemporalNode(id, 0, current);
      case Temporal.Duration:
        return createTemporalNode(id, 1, current);
      case Temporal.PlainDate:
        return createTemporalNode(id, 2, current);
      case Temporal.PlainDateTime:
        return createTemporalNode(id, 3, current);
      case Temporal.PlainMonthDay:
        return createTemporalNode(id, 4, current);
      case Temporal.PlainTime:
        return createTemporalNode(id, 5, current);
      case Temporal.PlainYearMonth:
        return createTemporalNode(id, 6, current);
      case Temporal.ZonedDateTime:
        return createTemporalNode(id, 7, current);
    }
  if (current instanceof Error)
    return parseError(ctx, depth, id, current);
  if (SYM_ITERATOR in current || SYM_ASYNC_ITERATOR in current)
    return parsePlainObject(ctx, depth, id, current, !!currentClass);
  throw new SerovalUnsupportedTypeError(current);
}
function parseObject(ctx, depth, id, current) {
  if (Array.isArray(current))
    return parseArray(ctx, depth, id, current);
  if (isStream(current))
    return parseStream(ctx, depth, id, current);
  if (isSequence(current))
    return parseSequence(ctx, depth, id, current);
  let currentClass = current.constructor;
  if (currentClass !== undefined && typeof currentClass !== "function") {
    const proto = Object.getPrototypeOf(current);
    currentClass = proto === null ? undefined : proto.constructor;
  }
  if (currentClass === OpaqueReference)
    return parseSOS(ctx, depth, current.replacement);
  const parsed = parsePlugin(ctx, depth, id, current);
  if (parsed)
    return parsed;
  return parseObjectPhase2(ctx, depth, id, current, currentClass);
}
function parseFunction(ctx, depth, current) {
  const ref = getReferenceNode(ctx.base, current);
  if (ref.type !== 0)
    return ref.value;
  const plugin = parsePlugin(ctx, depth, ref.value, current);
  if (plugin)
    return plugin;
  throw new SerovalUnsupportedTypeError(current);
}
function parseSOS(ctx, depth, current) {
  if (depth >= ctx.base.depthLimit)
    throw new SerovalDepthLimitError(ctx.base.depthLimit);
  switch (typeof current) {
    case "boolean":
      return current ? TRUE_NODE : FALSE_NODE;
    case "undefined":
      return UNDEFINED_NODE;
    case "string":
      return createStringNode(current);
    case "number":
      return createNumberNode(current);
    case "bigint":
      return createBigIntNode(current);
    case "object":
      if (current) {
        const ref = getReferenceNode(ctx.base, current);
        return ref.type === 0 ? parseObject(ctx, depth + 1, ref.value, current) : ref.value;
      }
      return NULL_NODE;
    case "symbol":
      return parseWellKnownSymbol(ctx.base, current);
    case "function":
      return parseFunction(ctx, depth, current);
    default:
      throw new SerovalUnsupportedTypeError(current);
  }
}
function onParse(ctx, node) {
  if (ctx.state.initial)
    ctx.state.buffer.push(node);
  else
    onParseInternal(ctx, node, false);
}
function onError(ctx, error) {
  if (ctx.state.onError)
    ctx.state.onError(error);
  else
    throw error instanceof SerovalParserError ? error : new SerovalParserError(error);
}
function onDone(ctx) {
  if (ctx.state.onDone)
    ctx.state.onDone();
  for (let i = 0, len = ctx.state.cleanups.length;i < len; i++)
    ctx.state.cleanups[i]();
}
function onParseInternal(ctx, node, initial) {
  try {
    ctx.state.onParse(node, initial);
  } catch (error) {
    onError(ctx, error);
  }
}
function pushPendingState(ctx) {
  ctx.state.pending++;
}
function popPendingState(ctx) {
  if (--ctx.state.pending <= 0)
    onDone(ctx);
}
function parseWithError(ctx, depth, current) {
  try {
    return parseSOS(ctx, depth, current);
  } catch (err) {
    onError(ctx, err);
    return;
  }
}
function startStreamParse(ctx, current) {
  const parsed = parseWithError(ctx, 0, current);
  if (parsed) {
    onParseInternal(ctx, parsed, true);
    ctx.state.initial = false;
    flushStreamParse(ctx, ctx.state);
    if (ctx.state.pending <= 0)
      destroyStreamParse(ctx);
  }
}
function flushStreamParse(ctx, state) {
  for (let i = 0, len = state.buffer.length;i < len; i++)
    onParseInternal(ctx, state.buffer[i], false);
}
function destroyStreamParse(ctx) {
  if (ctx.state.alive) {
    onDone(ctx);
    ctx.state.alive = false;
  }
}
async function toCrossJSONAsync(source, options = {}) {
  const plugins = resolvePlugins(options.plugins);
  return await parseTopAsync(createAsyncParserContext(2, {
    compactArrayBufferViews: options.compactArrayBufferViews,
    plugins,
    disabledFeatures: options.disabledFeatures,
    refs: options.refs
  }), source);
}
function crossSerializeStream(source, options) {
  const plugins = resolvePlugins(options.plugins);
  const ctx = createStreamParserContext({
    compactArrayBufferViews: options.compactArrayBufferViews,
    plugins,
    refs: options.refs,
    disabledFeatures: options.disabledFeatures,
    onParse(node, initial) {
      const serial = createCrossSerializerContext({
        plugins,
        features: ctx.base.features,
        scopeId: options.scopeId,
        markedRefs: ctx.base.marked
      });
      let serialized;
      try {
        serialized = serializeTopCross(serial, node);
      } catch (err) {
        if (options.onError)
          options.onError(err);
        return;
      }
      options.onSerialize(serialized, initial);
    },
    onError: options.onError,
    onDone: options.onDone
  });
  startStreamParse(ctx, source);
  return destroyStreamParse.bind(null, ctx);
}
function toCrossJSONStream(source, options) {
  const plugins = resolvePlugins(options.plugins);
  const ctx = createStreamParserContext({
    compactArrayBufferViews: options.compactArrayBufferViews,
    plugins,
    refs: options.refs,
    disabledFeatures: options.disabledFeatures,
    depthLimit: options.depthLimit,
    onParse: options.onParse,
    onError: options.onError,
    onDone: options.onDone
  });
  startStreamParse(ctx, source);
  return destroyStreamParse.bind(null, ctx);
}
function fromJSON(source, options = {}) {
  var _source$f;
  const plugins = resolvePlugins(options.plugins);
  const disabledFeatures = options.disabledFeatures || 0;
  const sourceFeatures = (_source$f = source.f) !== null && _source$f !== undefined ? _source$f : 127;
  return deserializeTop(createVanillaDeserializerContext({
    maxBase64Length: options.maxBase64Length,
    plugins,
    markedRefs: source.m,
    features: sourceFeatures & ~disabledFeatures,
    disabledFeatures
  }), source.t);
}
var Feature, SYM_ASYNC_ITERATOR, SYM_HAS_INSTANCE, SYM_IS_CONCAT_SPREADABLE, SYM_ITERATOR, SYM_MATCH, SYM_MATCH_ALL, SYM_REPLACE, SYM_SEARCH, SYM_SPECIES, SYM_SPLIT, SYM_TO_PRIMITIVE, SYM_TO_STRING_TAG, SYM_UNSCOPABLES, SYMBOL_STRING, INV_SYMBOL_REF, SYMBOL_REF, CONSTANT_STRING, CONSTANT_VAL, ERROR_CONSTRUCTOR_STRING, ERROR_CONSTRUCTOR, TRUE_NODE, FALSE_NODE, UNDEFINED_NODE, NULL_NODE, NEG_ZERO_NODE, INFINITY_NODE, NEG_INFINITY_NODE, NAN_NODE, MIN_JSON_STRINGIFY_LENGTH = 64, JSON_ESCAPE_DIFFERENCES, objectToString, STEP_ERROR_CODES, getErrorMessage = (type, cause) => getErrorMessageProd(type), SerovalError, SerovalParserError, SerovalDeserializationError, SerovalUnsupportedTypeError, SerovalUnsupportedNodeError, SerovalMissingPluginError, SerovalMissingInstanceError, SerovalMissingReferenceError, SerovalMissingReferenceForIdError, SerovalUnknownTypedArrayError, SerovalMalformedNodeError, SerovalDepthLimitError, REFERENCES_KEY = "__SEROVAL_REFS__", GLOBAL_CONTEXT_R = `self.$R`, REFERENCE, INV_REFERENCE, typedArrayNameGetter, MAX_TYPED_ARRAY_LENGTH = 1e6, OpaqueReference = class {
  constructor(value, replacement) {
    this.value = value;
    this.replacement = replacement;
  }
}, PROMISE_CONSTRUCTOR = () => {
  const resolver = {
    p: 0,
    s: 0,
    f: 0
  };
  resolver.p = new Promise((resolve, reject) => {
    resolver.s = resolve;
    resolver.f = reject;
  });
  return resolver;
}, PROMISE_SUCCESS = (resolver, data) => {
  resolver.s(data);
  resolver.p.s = 1;
  resolver.p.v = data;
}, PROMISE_FAILURE = (resolver, data) => {
  resolver.f(data);
  resolver.p.s = 2;
  resolver.p.v = data;
}, SERIALIZED_PROMISE_CONSTRUCTOR, SERIALIZED_PROMISE_SUCCESS, SERIALIZED_PROMISE_FAILURE, STREAM_CONSTRUCTOR = () => {
  const buffer = [];
  const listeners = [];
  let alive = true;
  let success = false;
  let count = 0;
  const internal = {
    flush(value, mode, x) {
      for (x = 0;x < count; x++) {
        const listener = listeners[x];
        if (listener)
          listener[mode](value);
      }
    },
    up(listener, x, z, current) {
      for (x = 0, z = buffer.length;x < z; x++) {
        current = buffer[x];
        if (!alive && x === z - 1)
          listener[success ? "return" : "throw"](current);
        else
          listener.next(current);
      }
    },
    on(listener, temp = 0) {
      let subscribed = alive;
      if (alive) {
        for (temp = 0;temp < count; temp++)
          if (!listeners[temp])
            break;
        if (temp === count)
          count++;
        listeners[temp] = listener;
      }
      internal.up(listener);
      return () => {
        if (alive && subscribed) {
          subscribed = false;
          listeners[temp] = undefined;
          while (count > 0 && !listeners[count - 1])
            count--;
          listeners.length = count;
        }
      };
    }
  };
  return {
    __SEROVAL_STREAM__: true,
    on(listener) {
      return internal.on(listener);
    },
    next(value) {
      if (alive) {
        buffer.push(value);
        internal.flush(value, "next");
      }
    },
    throw(value) {
      if (alive) {
        buffer.push(value);
        internal.flush(value, "throw");
        alive = false;
        success = false;
        listeners.length = 0;
      }
    },
    return(value) {
      if (alive) {
        buffer.push(value);
        internal.flush(value, "return");
        alive = false;
        success = true;
        listeners.length = 0;
      }
    }
  };
}, SERIALIZED_STREAM_CONSTRUCTOR, ITERATOR_CONSTRUCTOR = (symbol) => (sequence) => () => {
  let index = 0;
  const instance = {
    [symbol]() {
      return instance;
    },
    next() {
      if (index > sequence.d)
        return {
          done: true,
          value: undefined
        };
      const currentIndex = index++;
      const data = sequence.v[currentIndex];
      if (currentIndex === sequence.t)
        throw data;
      return {
        done: currentIndex === sequence.d,
        value: data
      };
    }
  };
  return instance;
}, SERIALIZED_ITERATOR_CONSTRUCTOR, ASYNC_ITERATOR_CONSTRUCTOR = (symbol, createPromise) => (stream) => () => {
  let count = 0;
  let doneAt = -1;
  let isThrow = false;
  const buffer = [];
  const pending = [];
  const internal = { finalize(i = 0, len = pending.length) {
    for (;i < len; i++)
      pending[i].s({
        done: true,
        value: undefined
      });
  } };
  stream.on({
    next(value) {
      const temp = pending.shift();
      if (temp)
        temp.s({
          done: false,
          value
        });
      buffer.push(value);
    },
    throw(value) {
      const temp = pending.shift();
      if (temp)
        temp.f(value);
      internal.finalize();
      doneAt = buffer.length;
      isThrow = true;
      buffer.push(value);
    },
    return(value) {
      const temp = pending.shift();
      if (temp)
        temp.s({
          done: true,
          value
        });
      internal.finalize();
      doneAt = buffer.length;
      buffer.push(value);
    }
  });
  const instance = {
    [symbol]() {
      return instance;
    },
    next() {
      if (doneAt === -1) {
        const index = count++;
        if (index >= buffer.length) {
          const temp = createPromise();
          pending.push(temp);
          return temp.p;
        }
        return {
          done: false,
          value: buffer[index]
        };
      }
      if (count > doneAt)
        return {
          done: true,
          value: undefined
        };
      const index = count++;
      const value = buffer[index];
      if (index !== doneAt)
        return {
          done: false,
          value
        };
      if (isThrow)
        throw value;
      return {
        done: true,
        value
      };
    }
  };
  return instance;
}, SERIALIZED_ASYNC_ITERATOR_CONSTRUCTOR, ARRAY_BUFFER_CONSTRUCTOR = (b64) => {
  const decoded = atob(b64);
  const length = decoded.length;
  const arr = new Uint8Array(length);
  for (let i = 0;i < length; i++)
    arr[i] = decoded.charCodeAt(i);
  return arr.buffer;
}, SERIALIZED_ARRAY_BUFFER_CONSTRUCTOR, Sequence = class {
  constructor(values, throwAt, doneAt) {
    this.v = values;
    this.t = throwAt;
    this.d = doneAt;
  }
}, createIterator, ITERATOR, ASYNC_ITERATOR, SPECIAL_REFS, SPECIAL_REF_STRING, Stream = class {
  constructor() {
    this.buffer = [];
    this.listeners = [];
    this.alive = true;
    this.success = false;
    this.count = 0;
  }
  flush(value, mode) {
    for (let x = 0;x < this.count; x++) {
      var _this$listeners$x;
      (_this$listeners$x = this.listeners[x]) === null || _this$listeners$x === undefined || _this$listeners$x[mode](value);
    }
  }
  replay(listener) {
    for (let x = 0, z = this.buffer.length;x < z; x++) {
      const current = this.buffer[x];
      if (!this.alive && x === z - 1)
        listener[this.success ? "return" : "throw"](current);
      else
        listener.next(current);
    }
  }
  on(listener) {
    let subscribed = this.alive;
    let temp = 0;
    if (subscribed) {
      for (;temp < this.count; temp++)
        if (!this.listeners[temp])
          break;
      if (temp === this.count)
        this.count++;
      this.listeners[temp] = listener;
    }
    this.replay(listener);
    return () => {
      if (this.alive && subscribed) {
        subscribed = false;
        this.listeners[temp] = undefined;
        while (this.count > 0 && !this.listeners[this.count - 1])
          this.count--;
        this.listeners.length = this.count;
      }
    };
  }
  next(value) {
    if (this.alive) {
      this.buffer.push(value);
      this.flush(value, "next");
    }
  }
  throw(value) {
    if (this.alive) {
      this.buffer.push(value);
      this.flush(value, "throw");
      this.alive = false;
      this.success = false;
      this.listeners.length = 0;
    }
  }
  return(value) {
    if (this.alive) {
      this.buffer.push(value);
      this.flush(value, "return");
      this.alive = false;
      this.success = true;
      this.listeners.length = 0;
    }
  }
}, createAsyncIterable, AsyncParsePluginContext = class {
  constructor(_p, depth) {
    this._p = _p;
    this.depth = depth;
  }
  parse(current) {
    return parseAsync(this._p, this.depth, current);
  }
}, DEFAULT_MAX_BASE64_LENGTH = 1e6, MIN_NATIVE_BASE64_LENGTH = 512, MAX_BIGINT_LENGTH = 1e4, MAX_REGEXP_SOURCE_LENGTH = 20000, DEFAULT_DEPTH_LIMIT = 1000, DeserializePluginContext = class {
  constructor(_p, depth) {
    this._p = _p;
    this.depth = depth;
  }
  deserialize(node) {
    return deserialize$1(this._p, this.depth, node);
  }
}, RETURN = () => T, SERIALIZED_RETURN, IS_MODERN, REF_START_CHARS = "hjkmoquxzABCDEFGHIJKLNPQRTUVWXYZ$_", REF_START_CHARS_LEN = 34, REF_CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789$_", REF_CHARS_LEN = 64, IDENTIFIER_CHECK, MAX_ASSIGNMENT_CHAIN_LENGTH = 100, NULL_CONSTRUCTOR = "Object.create(null)", SET_CONSTRUCTOR = "new Set", MAP_CONSTRUCTOR = "new Map", PROMISE_RESOLVE = "Promise.resolve", PROMISE_REJECT = "Promise.reject", OBJECT_FLAG_CONSTRUCTOR, SerializePluginContext = class {
  constructor(_p) {
    this._p = _p;
  }
  serialize(node) {
    return serialize$1(this._p, node);
  }
}, TEMPORAL_CONSTRUCTOR, SyncParsePluginContext = class {
  constructor(_p, depth) {
    this._p = _p;
    this.depth = depth;
  }
  parse(current) {
    return parseSOS(this._p, this.depth, current);
  }
}, StreamParsePluginContext = class {
  constructor(_p, depth) {
    this._p = _p;
    this.depth = depth;
  }
  parse(current) {
    return parseSOS(this._p, this.depth, current);
  }
  parseWithError(current) {
    return parseWithError(this._p, this.depth, current);
  }
  isAlive() {
    return this._p.state.alive;
  }
  pushPendingState() {
    pushPendingState(this._p);
  }
  popPendingState() {
    popPendingState(this._p);
  }
  onParse(node) {
    onParse(this._p, node);
  }
  onError(error) {
    onError(this._p, error);
  }
  addCleanup(callback) {
    this._p.state.cleanups.push(callback);
  }
}, Serializer = class {
  constructor(options) {
    this.options = options;
    this.alive = true;
    this.flushed = false;
    this.done = false;
    this.pending = 0;
    this.cleanups = [];
    this.refs = /* @__PURE__ */ new Map;
    this.keys = /* @__PURE__ */ new Set;
    this.ids = 0;
    this.plugins = resolvePlugins(options.plugins);
  }
  write(key, value) {
    if (this.alive && !this.flushed) {
      this.pending++;
      this.keys.add(key);
      this.cleanups.push(crossSerializeStream(value, {
        plugins: this.plugins,
        scopeId: this.options.scopeId,
        refs: this.refs,
        disabledFeatures: this.options.disabledFeatures,
        compactArrayBufferViews: this.options.compactArrayBufferViews,
        onError: this.options.onError,
        onSerialize: (data, initial) => {
          if (this.alive)
            this.options.onData(initial ? this.options.globalIdentifier + '["' + serializeString(key) + '"]=' + data : data);
        },
        onDone: () => {
          if (this.alive) {
            this.pending--;
            if (this.pending <= 0 && this.flushed && !this.done && this.options.onDone) {
              this.options.onDone();
              this.done = true;
            }
          }
        }
      }));
    }
  }
  getNextID() {
    while (this.keys.has("" + this.ids))
      this.ids++;
    return "" + this.ids;
  }
  push(value) {
    const newID = this.getNextID();
    this.write(newID, value);
    return newID;
  }
  flush() {
    if (this.alive) {
      this.flushed = true;
      if (this.pending <= 0 && !this.done && this.options.onDone) {
        this.options.onDone();
        this.done = true;
      }
    }
  }
  close() {
    if (this.alive) {
      for (let i = 0, len = this.cleanups.length;i < len; i++)
        this.cleanups[i]();
      if (!this.done && this.options.onDone) {
        this.options.onDone();
        this.done = true;
      }
      this.alive = false;
    }
  }
};
var init_dist = __esm(() => {
  Feature = /* @__PURE__ */ function(Feature) {
    Feature[Feature["AggregateError"] = 1] = "AggregateError";
    Feature[Feature["ArrowFunction"] = 2] = "ArrowFunction";
    Feature[Feature["ErrorPrototypeStack"] = 4] = "ErrorPrototypeStack";
    Feature[Feature["ObjectAssign"] = 8] = "ObjectAssign";
    Feature[Feature["BigIntTypedArray"] = 16] = "BigIntTypedArray";
    Feature[Feature["RegExp"] = 32] = "RegExp";
    Feature[Feature["Temporal"] = 64] = "Temporal";
    return Feature;
  }({});
  SYM_ASYNC_ITERATOR = Symbol.asyncIterator;
  SYM_HAS_INSTANCE = Symbol.hasInstance;
  SYM_IS_CONCAT_SPREADABLE = Symbol.isConcatSpreadable;
  SYM_ITERATOR = Symbol.iterator;
  SYM_MATCH = Symbol.match;
  SYM_MATCH_ALL = Symbol.matchAll;
  SYM_REPLACE = Symbol.replace;
  SYM_SEARCH = Symbol.search;
  SYM_SPECIES = Symbol.species;
  SYM_SPLIT = Symbol.split;
  SYM_TO_PRIMITIVE = Symbol.toPrimitive;
  SYM_TO_STRING_TAG = Symbol.toStringTag;
  SYM_UNSCOPABLES = Symbol.unscopables;
  SYMBOL_STRING = {
    [0]: "Symbol.asyncIterator",
    [1]: "Symbol.hasInstance",
    [2]: "Symbol.isConcatSpreadable",
    [3]: "Symbol.iterator",
    [4]: "Symbol.match",
    [5]: "Symbol.matchAll",
    [6]: "Symbol.replace",
    [7]: "Symbol.search",
    [8]: "Symbol.species",
    [9]: "Symbol.split",
    [10]: "Symbol.toPrimitive",
    [11]: "Symbol.toStringTag",
    [12]: "Symbol.unscopables"
  };
  INV_SYMBOL_REF = {
    [SYM_ASYNC_ITERATOR]: 0,
    [SYM_HAS_INSTANCE]: 1,
    [SYM_IS_CONCAT_SPREADABLE]: 2,
    [SYM_ITERATOR]: 3,
    [SYM_MATCH]: 4,
    [SYM_MATCH_ALL]: 5,
    [SYM_REPLACE]: 6,
    [SYM_SEARCH]: 7,
    [SYM_SPECIES]: 8,
    [SYM_SPLIT]: 9,
    [SYM_TO_PRIMITIVE]: 10,
    [SYM_TO_STRING_TAG]: 11,
    [SYM_UNSCOPABLES]: 12
  };
  SYMBOL_REF = {
    [0]: SYM_ASYNC_ITERATOR,
    [1]: SYM_HAS_INSTANCE,
    [2]: SYM_IS_CONCAT_SPREADABLE,
    [3]: SYM_ITERATOR,
    [4]: SYM_MATCH,
    [5]: SYM_MATCH_ALL,
    [6]: SYM_REPLACE,
    [7]: SYM_SEARCH,
    [8]: SYM_SPECIES,
    [9]: SYM_SPLIT,
    [10]: SYM_TO_PRIMITIVE,
    [11]: SYM_TO_STRING_TAG,
    [12]: SYM_UNSCOPABLES
  };
  CONSTANT_STRING = {
    [2]: "!0",
    [3]: "!1",
    [1]: "void 0",
    [0]: "null",
    [4]: "-0",
    [5]: "1/0",
    [6]: "-1/0",
    [7]: "0/0"
  };
  CONSTANT_VAL = {
    [2]: true,
    [3]: false,
    [1]: undefined,
    [0]: null,
    [4]: -0,
    [5]: Number.POSITIVE_INFINITY,
    [6]: Number.NEGATIVE_INFINITY,
    [7]: NaN
  };
  ERROR_CONSTRUCTOR_STRING = {
    [0]: "Error",
    [1]: "EvalError",
    [2]: "RangeError",
    [3]: "ReferenceError",
    [4]: "SyntaxError",
    [5]: "TypeError",
    [6]: "URIError"
  };
  ERROR_CONSTRUCTOR = {
    [0]: Error,
    [1]: EvalError,
    [2]: RangeError,
    [3]: ReferenceError,
    [4]: SyntaxError,
    [5]: TypeError,
    [6]: URIError
  };
  TRUE_NODE = /* @__PURE__ */ createConstantNode(2);
  FALSE_NODE = /* @__PURE__ */ createConstantNode(3);
  UNDEFINED_NODE = /* @__PURE__ */ createConstantNode(1);
  NULL_NODE = /* @__PURE__ */ createConstantNode(0);
  NEG_ZERO_NODE = /* @__PURE__ */ createConstantNode(4);
  INFINITY_NODE = /* @__PURE__ */ createConstantNode(5);
  NEG_INFINITY_NODE = /* @__PURE__ */ createConstantNode(6);
  NAN_NODE = /* @__PURE__ */ createConstantNode(7);
  JSON_ESCAPE_DIFFERENCES = /[\x00-\x07\x0b\x0e-\x1f<\u2028\u2029\ud800-\udfff]/;
  ({ toString: objectToString } = Object.prototype);
  STEP_ERROR_CODES = {
    parsing: 1,
    serialization: 2,
    deserialization: 3
  };
  SerovalError = class extends Error {
    constructor(type, cause) {
      super(getErrorMessage(type, cause));
      this.cause = cause;
    }
  };
  SerovalParserError = class extends SerovalError {
    constructor(cause) {
      super("parsing", cause);
    }
  };
  SerovalDeserializationError = class extends SerovalError {
    constructor(cause) {
      super("deserialization", cause);
    }
  };
  SerovalUnsupportedTypeError = class extends Error {
    constructor(value) {
      super(getSpecificErrorMessage(1));
      this.value = value;
    }
  };
  SerovalUnsupportedNodeError = class extends Error {
    constructor(node) {
      super(getSpecificErrorMessage(2));
    }
  };
  SerovalMissingPluginError = class extends Error {
    constructor(tag) {
      super(getSpecificErrorMessage(3));
    }
  };
  SerovalMissingInstanceError = class extends Error {
    constructor(tag) {
      super(getSpecificErrorMessage(4));
    }
  };
  SerovalMissingReferenceError = class extends Error {
    constructor(value) {
      super(getSpecificErrorMessage(5));
      this.value = value;
    }
  };
  SerovalMissingReferenceForIdError = class extends Error {
    constructor(id) {
      super(getSpecificErrorMessage(6));
    }
  };
  SerovalUnknownTypedArrayError = class extends Error {
    constructor(name) {
      super(getSpecificErrorMessage(7));
    }
  };
  SerovalMalformedNodeError = class extends Error {
    constructor(node) {
      super(getSpecificErrorMessage(8));
    }
  };
  SerovalDepthLimitError = class extends Error {
    constructor(limit) {
      super(getSpecificErrorMessage(9));
    }
  };
  REFERENCE = /* @__PURE__ */ new Map;
  INV_REFERENCE = /* @__PURE__ */ new Map;
  if (typeof globalThis !== "undefined")
    Object.defineProperty(globalThis, REFERENCES_KEY, {
      value: INV_REFERENCE,
      configurable: true,
      writable: false,
      enumerable: false
    });
  else if (typeof window !== "undefined")
    Object.defineProperty(window, REFERENCES_KEY, {
      value: INV_REFERENCE,
      configurable: true,
      writable: false,
      enumerable: false
    });
  else if (typeof self !== "undefined")
    Object.defineProperty(self, REFERENCES_KEY, {
      value: INV_REFERENCE,
      configurable: true,
      writable: false,
      enumerable: false
    });
  else if (typeof global !== "undefined")
    Object.defineProperty(global, REFERENCES_KEY, {
      value: INV_REFERENCE,
      configurable: true,
      writable: false,
      enumerable: false
    });
  SERIALIZED_PROMISE_CONSTRUCTOR = /* @__PURE__ */ PROMISE_CONSTRUCTOR.toString();
  SERIALIZED_PROMISE_SUCCESS = /* @__PURE__ */ PROMISE_SUCCESS.toString();
  SERIALIZED_PROMISE_FAILURE = /* @__PURE__ */ PROMISE_FAILURE.toString();
  SERIALIZED_STREAM_CONSTRUCTOR = /* @__PURE__ */ STREAM_CONSTRUCTOR.toString();
  SERIALIZED_ITERATOR_CONSTRUCTOR = /* @__PURE__ */ ITERATOR_CONSTRUCTOR.toString();
  SERIALIZED_ASYNC_ITERATOR_CONSTRUCTOR = /* @__PURE__ */ ASYNC_ITERATOR_CONSTRUCTOR.toString();
  SERIALIZED_ARRAY_BUFFER_CONSTRUCTOR = /* @__PURE__ */ ARRAY_BUFFER_CONSTRUCTOR.toString();
  createIterator = ITERATOR_CONSTRUCTOR(SYM_ITERATOR);
  ITERATOR = {};
  ASYNC_ITERATOR = {};
  SPECIAL_REFS = {
    [0]: {},
    [1]: {},
    [2]: {},
    [3]: {},
    [4]: {},
    [5]: {}
  };
  SPECIAL_REF_STRING = {
    [0]: "[]",
    [1]: SERIALIZED_PROMISE_CONSTRUCTOR,
    [2]: SERIALIZED_PROMISE_SUCCESS,
    [3]: SERIALIZED_PROMISE_FAILURE,
    [4]: SERIALIZED_STREAM_CONSTRUCTOR,
    [5]: SERIALIZED_ARRAY_BUFFER_CONSTRUCTOR
  };
  createAsyncIterable = ASYNC_ITERATOR_CONSTRUCTOR(SYM_ASYNC_ITERATOR, PROMISE_CONSTRUCTOR);
  SERIALIZED_RETURN = /* @__PURE__ */ RETURN.toString();
  IS_MODERN = /* @__PURE__ */ /=>/.test(SERIALIZED_RETURN);
  IDENTIFIER_CHECK = /^[$A-Z_][0-9A-Z_$]*$/i;
  OBJECT_FLAG_CONSTRUCTOR = {
    [3]: "Object.freeze",
    [2]: "Object.seal",
    [1]: "Object.preventExtensions",
    [0]: undefined
  };
  TEMPORAL_CONSTRUCTOR = {
    [0]: "Temporal.Instant",
    [1]: "Temporal.Duration",
    [2]: "Temporal.PlainDate",
    [3]: "Temporal.PlainDateTime",
    [4]: "Temporal.PlainMonthDay",
    [5]: "Temporal.PlainTime",
    [6]: "Temporal.PlainYearMonth",
    [7]: "Temporal.ZonedDateTime"
  };
});

// examples/tanstack-start-solid/node_modules/seroval-plugins/dist/rolldown-runtime-D7D4PA-g.js
var init_rolldown_runtime_D7D4PA_g = () => {};

// examples/tanstack-start-solid/node_modules/seroval-plugins/dist/web-CDQeyEaf.js
function resolveAbortSignalResult(resolve) {
  resolve(this.reason);
}
function resolveAbortSignal(resolve) {
  this.addEventListener("abort", resolveAbortSignalResult.bind(this, resolve), { once: true });
}
function abortSignalToPromise(signal) {
  return new Promise(resolveAbortSignal.bind(signal));
}
function expectString(value) {
  if (typeof value !== "string")
    throw new Error("Expected a string.");
  return value;
}
function expectArrayBuffer(value) {
  if (!(value instanceof ArrayBuffer))
    throw new Error("Expected an ArrayBuffer.");
  return value;
}
function createCustomEventOptions(current) {
  return {
    detail: current.detail,
    bubbles: current.bubbles,
    cancelable: current.cancelable,
    composed: current.composed
  };
}
function createEventOptions(current) {
  return {
    bubbles: current.bubbles,
    cancelable: current.cancelable,
    composed: current.composed
  };
}
function convertFormData(instance) {
  const items = [];
  instance.forEach((value, key) => {
    items.push([key, value]);
  });
  return items;
}
function convertHeaders(instance) {
  const items = [];
  instance.forEach((value, key) => {
    items.push([key, value]);
  });
  return items;
}
async function drainStream(stream, reader) {
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) {
        stream.return(result.value);
        reader.releaseLock();
        break;
      }
      stream.next(result.value);
    }
  } catch (error) {
    reader.releaseLock();
    stream.throw(error);
  }
}
function cleanupStream(reader) {
  reader.cancel().catch(() => {});
  reader.releaseLock();
}
function toStream(value) {
  const stream = createStream();
  const reader = value.getReader();
  const cleanup = cleanupStream.bind(null, reader);
  drainStream(stream, reader).catch(cleanup);
  return [stream, cleanup];
}
function createRequestOptions(current, body) {
  return {
    body,
    cache: current.cache,
    credentials: current.credentials,
    headers: current.headers,
    integrity: current.integrity,
    keepalive: current.keepalive,
    method: current.method,
    mode: current.mode,
    redirect: current.redirect,
    referrer: current.referrer,
    referrerPolicy: current.referrerPolicy
  };
}
function createResponseOptions(current) {
  return {
    headers: current.headers,
    status: current.status,
    statusText: current.statusText
  };
}
var PROMISE_TO_ABORT_SIGNAL = (promise) => {
  const controller = new AbortController;
  const abort = controller.abort.bind(controller);
  promise.then(abort, abort);
  return controller;
}, ABORT_CONTROLLER, AbortSignalPlugin, CustomEventPlugin, DOMExceptionPlugin, EventPlugin, FilePlugin, FORM_DATA_FACTORY, FORM_DATA_FACTORY_CONSTRUCTOR = (e, f = new FormData, i = 0, s = e.length, t) => {
  for (;i < s; i++) {
    t = e[i];
    f.append(t[0], t[1]);
  }
  return f;
}, FormDataPlugin, HeadersPlugin, READABLE_STREAM_FACTORY, READABLE_STREAM_FACTORY_CONSTRUCTOR = (stream) => new ReadableStream({ start(controller) {
  stream.on({
    next(value) {
      try {
        controller.enqueue(value);
      } catch (_error) {}
    },
    throw(value) {
      controller.error(value);
    },
    return() {
      try {
        controller.close();
      } catch (_error) {}
    }
  });
} }), ReadableStreamFactoryPlugin, ReadableStreamPlugin, RequestPlugin, ResponsePlugin, URLPlugin, URLSearchParamsPlugin;
var init_web_CDQeyEaf = __esm(() => {
  init_rolldown_runtime_D7D4PA_g();
  init_dist();
  ABORT_CONTROLLER = {};
  AbortSignalPlugin = /* @__PURE__ */ createPlugin({
    tag: "seroval-plugins/web/AbortSignal",
    extends: [/* @__PURE__ */ createPlugin({
      tag: "seroval-plugins/web/AbortControllerFactoryPlugin",
      test(value) {
        return value === ABORT_CONTROLLER;
      },
      parse: {
        sync() {
          return ABORT_CONTROLLER;
        },
        async async() {
          return await Promise.resolve(ABORT_CONTROLLER);
        },
        stream() {
          return ABORT_CONTROLLER;
        }
      },
      serialize() {
        return PROMISE_TO_ABORT_SIGNAL.toString();
      },
      deserialize() {
        throw new Error("seroval-plugins/web/AbortControllerFactoryPlugin cannot be deserialized directly.");
      }
    })],
    test(value) {
      if (typeof AbortSignal === "undefined")
        return false;
      return value instanceof AbortSignal;
    },
    parse: {
      sync(value, ctx) {
        if (value.aborted)
          return { reason: ctx.parse(value.reason) };
        return {};
      },
      async async(value, ctx) {
        if (value.aborted)
          return { reason: await ctx.parse(value.reason) };
        const result = await abortSignalToPromise(value);
        return { reason: await ctx.parse(result) };
      },
      stream(value, ctx) {
        if (value.aborted)
          return { reason: ctx.parse(value.reason) };
        const promise = abortSignalToPromise(value);
        return {
          factory: ctx.parse(ABORT_CONTROLLER),
          controller: ctx.parse(promise)
        };
      }
    },
    serialize(node, ctx) {
      if (node.reason)
        return "AbortSignal.abort(" + ctx.serialize(node.reason) + ")";
      if (node.controller && node.factory)
        return "(" + ctx.serialize(node.factory) + ")(" + ctx.serialize(node.controller) + ").signal";
      return "(new AbortController).signal";
    },
    deserialize(node, ctx) {
      if (node.reason)
        return AbortSignal.abort(ctx.deserialize(node.reason));
      if (node.controller) {
        const controller = ctx.deserialize(node.controller);
        if (!(controller instanceof Promise))
          throw new Error("Expected a Promise source.");
        return PROMISE_TO_ABORT_SIGNAL(controller).signal;
      }
      return new AbortController().signal;
    }
  });
  CustomEventPlugin = /* @__PURE__ */ createPlugin({
    tag: "seroval-plugins/web/CustomEvent",
    test(value) {
      if (typeof CustomEvent === "undefined")
        return false;
      return value instanceof CustomEvent;
    },
    parse: {
      sync(value, ctx) {
        return {
          type: ctx.parse(value.type),
          options: ctx.parse(createCustomEventOptions(value))
        };
      },
      async async(value, ctx) {
        return {
          type: await ctx.parse(value.type),
          options: await ctx.parse(createCustomEventOptions(value))
        };
      },
      stream(value, ctx) {
        return {
          type: ctx.parse(value.type),
          options: ctx.parse(createCustomEventOptions(value))
        };
      }
    },
    serialize(node, ctx) {
      return "new CustomEvent(" + ctx.serialize(node.type) + "," + ctx.serialize(node.options) + ")";
    },
    deserialize(node, ctx) {
      return new CustomEvent(expectString(ctx.deserialize(node.type)), ctx.deserialize(node.options));
    }
  });
  DOMExceptionPlugin = /* @__PURE__ */ createPlugin({
    tag: "seroval-plugins/web/DOMException",
    test(value) {
      if (typeof DOMException === "undefined")
        return false;
      return value instanceof DOMException;
    },
    parse: {
      sync(value, ctx) {
        return {
          name: ctx.parse(value.name),
          message: ctx.parse(value.message)
        };
      },
      async async(value, ctx) {
        return {
          name: await ctx.parse(value.name),
          message: await ctx.parse(value.message)
        };
      },
      stream(value, ctx) {
        return {
          name: ctx.parse(value.name),
          message: ctx.parse(value.message)
        };
      }
    },
    serialize(node, ctx) {
      return "new DOMException(" + ctx.serialize(node.message) + "," + ctx.serialize(node.name) + ")";
    },
    deserialize(node, ctx) {
      return new DOMException(expectString(ctx.deserialize(node.message)), expectString(ctx.deserialize(node.name)));
    }
  });
  EventPlugin = /* @__PURE__ */ createPlugin({
    tag: "seroval-plugins/web/Event",
    test(value) {
      if (typeof Event === "undefined")
        return false;
      return value instanceof Event;
    },
    parse: {
      sync(value, ctx) {
        return {
          type: ctx.parse(value.type),
          options: ctx.parse(createEventOptions(value))
        };
      },
      async async(value, ctx) {
        return {
          type: await ctx.parse(value.type),
          options: await ctx.parse(createEventOptions(value))
        };
      },
      stream(value, ctx) {
        return {
          type: ctx.parse(value.type),
          options: ctx.parse(createEventOptions(value))
        };
      }
    },
    serialize(node, ctx) {
      return "new Event(" + ctx.serialize(node.type) + "," + ctx.serialize(node.options) + ")";
    },
    deserialize(node, ctx) {
      return new Event(expectString(ctx.deserialize(node.type)), ctx.deserialize(node.options));
    }
  });
  FilePlugin = /* @__PURE__ */ createPlugin({
    tag: "seroval-plugins/web/File",
    test(value) {
      if (typeof File === "undefined")
        return false;
      return value instanceof File;
    },
    parse: { async async(value, ctx) {
      return {
        name: await ctx.parse(value.name),
        options: await ctx.parse({
          type: value.type,
          lastModified: value.lastModified
        }),
        buffer: await ctx.parse(await value.arrayBuffer())
      };
    } },
    serialize(node, ctx) {
      return "new File([" + ctx.serialize(node.buffer) + "]," + ctx.serialize(node.name) + "," + ctx.serialize(node.options) + ")";
    },
    deserialize(node, ctx) {
      return new File([expectArrayBuffer(ctx.deserialize(node.buffer))], expectString(ctx.deserialize(node.name)), ctx.deserialize(node.options));
    }
  });
  FORM_DATA_FACTORY = {};
  FormDataPlugin = /* @__PURE__ */ createPlugin({
    tag: "seroval-plugins/web/FormData",
    extends: [FilePlugin, /* @__PURE__ */ createPlugin({
      tag: "seroval-plugins/web/FormDataFactory",
      test(value) {
        return value === FORM_DATA_FACTORY;
      },
      parse: {
        sync() {
          return FORM_DATA_FACTORY;
        },
        async async() {
          return await Promise.resolve(FORM_DATA_FACTORY);
        },
        stream() {
          return FORM_DATA_FACTORY;
        }
      },
      serialize() {
        return FORM_DATA_FACTORY_CONSTRUCTOR.toString();
      },
      deserialize() {
        return FORM_DATA_FACTORY;
      }
    })],
    test(value) {
      if (typeof FormData === "undefined")
        return false;
      return value instanceof FormData;
    },
    parse: {
      sync(value, ctx) {
        return {
          factory: ctx.parse(FORM_DATA_FACTORY),
          entries: ctx.parse(convertFormData(value))
        };
      },
      async async(value, ctx) {
        return {
          factory: await ctx.parse(FORM_DATA_FACTORY),
          entries: await ctx.parse(convertFormData(value))
        };
      },
      stream(value, ctx) {
        return {
          factory: ctx.parse(FORM_DATA_FACTORY),
          entries: ctx.parse(convertFormData(value))
        };
      }
    },
    serialize(node, ctx) {
      return "(" + ctx.serialize(node.factory) + ")(" + ctx.serialize(node.entries) + ")";
    },
    deserialize(node, ctx) {
      return FORM_DATA_FACTORY_CONSTRUCTOR(ctx.deserialize(node.entries));
    }
  });
  HeadersPlugin = /* @__PURE__ */ createPlugin({
    tag: "seroval-plugins/web/Headers",
    test(value) {
      if (typeof Headers === "undefined")
        return false;
      return value instanceof Headers;
    },
    parse: {
      sync(value, ctx) {
        return { value: ctx.parse(convertHeaders(value)) };
      },
      async async(value, ctx) {
        return { value: await ctx.parse(convertHeaders(value)) };
      },
      stream(value, ctx) {
        return { value: ctx.parse(convertHeaders(value)) };
      }
    },
    serialize(node, ctx) {
      return "new Headers(" + ctx.serialize(node.value) + ")";
    },
    deserialize(node, ctx) {
      return new Headers(ctx.deserialize(node.value));
    }
  });
  READABLE_STREAM_FACTORY = {};
  ReadableStreamFactoryPlugin = /* @__PURE__ */ createPlugin({
    tag: "seroval-plugins/web/ReadableStreamFactory",
    test(value) {
      return value === READABLE_STREAM_FACTORY;
    },
    parse: {
      sync() {
        return READABLE_STREAM_FACTORY;
      },
      async async() {
        return await Promise.resolve(READABLE_STREAM_FACTORY);
      },
      stream() {
        return READABLE_STREAM_FACTORY;
      }
    },
    serialize() {
      return READABLE_STREAM_FACTORY_CONSTRUCTOR.toString();
    },
    deserialize() {
      return READABLE_STREAM_FACTORY;
    }
  });
  ReadableStreamPlugin = /* @__PURE__ */ createPlugin({
    tag: "seroval/plugins/web/ReadableStream",
    extends: [ReadableStreamFactoryPlugin],
    test(value) {
      if (typeof ReadableStream === "undefined")
        return false;
      return value instanceof ReadableStream;
    },
    parse: {
      sync(_value, ctx) {
        return {
          factory: ctx.parse(READABLE_STREAM_FACTORY),
          stream: ctx.parse(createStream())
        };
      },
      async async(value, ctx) {
        return {
          factory: await ctx.parse(READABLE_STREAM_FACTORY),
          stream: await ctx.parse(toStream(value)[0])
        };
      },
      stream(value, ctx) {
        const [stream, cleanup] = toStream(value);
        ctx.addCleanup(cleanup);
        return {
          factory: ctx.parse(READABLE_STREAM_FACTORY),
          stream: ctx.parse(stream)
        };
      }
    },
    serialize(node, ctx) {
      return "(" + ctx.serialize(node.factory) + ")(" + ctx.serialize(node.stream) + ")";
    },
    deserialize(node, ctx) {
      const stream = ctx.deserialize(node.stream);
      if (!stream || typeof stream !== "object" || !isStream(stream))
        throw new Error("Expected a stream source.");
      return READABLE_STREAM_FACTORY_CONSTRUCTOR(stream);
    }
  });
  RequestPlugin = /* @__PURE__ */ createPlugin({
    tag: "seroval-plugins/web/Request",
    extends: [ReadableStreamPlugin, HeadersPlugin],
    test(value) {
      if (typeof Request === "undefined")
        return false;
      return value instanceof Request;
    },
    parse: {
      async async(value, ctx) {
        return {
          url: await ctx.parse(value.url),
          options: await ctx.parse(createRequestOptions(value, value.body && !value.bodyUsed ? await value.clone().arrayBuffer() : null))
        };
      },
      stream(value, ctx) {
        return {
          url: ctx.parse(value.url),
          options: ctx.parse(createRequestOptions(value, value.body && !value.bodyUsed ? value.clone().body : null))
        };
      }
    },
    serialize(node, ctx) {
      return "new Request(" + ctx.serialize(node.url) + "," + ctx.serialize(node.options) + ")";
    },
    deserialize(node, ctx) {
      return new Request(expectString(ctx.deserialize(node.url)), ctx.deserialize(node.options));
    }
  });
  ResponsePlugin = /* @__PURE__ */ createPlugin({
    tag: "seroval-plugins/web/Response",
    extends: [ReadableStreamPlugin, HeadersPlugin],
    test(value) {
      if (typeof Response === "undefined")
        return false;
      return value instanceof Response;
    },
    parse: {
      async async(value, ctx) {
        return {
          body: await ctx.parse(value.body && !value.bodyUsed ? await value.clone().arrayBuffer() : null),
          options: await ctx.parse(createResponseOptions(value))
        };
      },
      stream(value, ctx) {
        return {
          body: ctx.parse(value.body && !value.bodyUsed ? value.clone().body : null),
          options: ctx.parse(createResponseOptions(value))
        };
      }
    },
    serialize(node, ctx) {
      return "new Response(" + ctx.serialize(node.body) + "," + ctx.serialize(node.options) + ")";
    },
    deserialize(node, ctx) {
      return new Response(ctx.deserialize(node.body), ctx.deserialize(node.options));
    }
  });
  URLPlugin = /* @__PURE__ */ createPlugin({
    tag: "seroval-plugins/web/URL",
    test(value) {
      if (typeof URL === "undefined")
        return false;
      return value instanceof URL;
    },
    parse: {
      sync(value, ctx) {
        return { value: ctx.parse(value.href) };
      },
      async async(value, ctx) {
        return { value: await ctx.parse(value.href) };
      },
      stream(value, ctx) {
        return { value: ctx.parse(value.href) };
      }
    },
    serialize(node, ctx) {
      return "new URL(" + ctx.serialize(node.value) + ")";
    },
    deserialize(node, ctx) {
      return new URL(expectString(ctx.deserialize(node.value)));
    }
  });
  URLSearchParamsPlugin = /* @__PURE__ */ createPlugin({
    tag: "seroval-plugins/web/URLSearchParams",
    test(value) {
      if (typeof URLSearchParams === "undefined")
        return false;
      return value instanceof URLSearchParams;
    },
    parse: {
      sync(value, ctx) {
        return { value: ctx.parse(value.toString()) };
      },
      async async(value, ctx) {
        return { value: await ctx.parse(value.toString()) };
      },
      stream(value, ctx) {
        return { value: ctx.parse(value.toString()) };
      }
    },
    serialize(node, ctx) {
      return "new URLSearchParams(" + ctx.serialize(node.value) + ")";
    },
    deserialize(node, ctx) {
      return new URLSearchParams(expectString(ctx.deserialize(node.value)));
    }
  });
});

// examples/tanstack-start-solid/node_modules/seroval-plugins/dist/web.js
var init_web = __esm(() => {
  init_web_CDQeyEaf();
});

// examples/tanstack-start-solid/node_modules/solid-js/web/dist/server.js
function createSerializer({
  onData,
  onDone,
  scopeId,
  onError,
  plugins: customPlugins
}) {
  const defaultPlugins = [
    AbortSignalPlugin,
    CustomEventPlugin,
    DOMExceptionPlugin,
    EventPlugin,
    FormDataPlugin,
    HeadersPlugin,
    ReadableStreamPlugin,
    RequestPlugin,
    ResponsePlugin,
    URLSearchParamsPlugin,
    URLPlugin
  ];
  const allPlugins = customPlugins ? [...customPlugins, ...defaultPlugins] : defaultPlugins;
  return new Serializer({
    scopeId,
    plugins: allPlugins,
    globalIdentifier: GLOBAL_IDENTIFIER,
    disabledFeatures: ES2017FLAG,
    onData,
    onDone,
    onError
  });
}
function getLocalHeaderScript(id) {
  return getCrossReferenceHeader(id) + ";";
}
function checkTag(tag) {
  if (validTags.has(tag))
    return;
  if (!TAG_START.test(tag) || INVALID_NAME.test(tag))
    throw new Error(`"${tag}" is not a valid tag name`);
  if (validTags.size < 512)
    validTags.add(tag);
}
function attrName(prop, prefixed) {
  let name = attrNames.get(prop);
  if (name !== undefined)
    return name;
  const raw = prefixed ? prop.slice(5) : prop;
  if (raw === "" || INVALID_NAME.test(raw))
    return "";
  name = !prefixed && Aliases[raw] || escape2(raw);
  if (attrNames.size < 512)
    attrNames.set(prop, name);
  return name;
}
function styleName(name) {
  let s = styleNames.get(name);
  if (s === undefined) {
    s = escape2(name, true);
    if (styleNames.size < 512)
      styleNames.set(name, s);
  }
  return s;
}
function renderToString(code, options = {}) {
  const {
    renderId
  } = options;
  let scripts = "";
  const serializer = createSerializer({
    scopeId: renderId,
    plugins: options.plugins,
    onData(script) {
      if (!scripts) {
        scripts = getLocalHeaderScript(renderId);
      }
      scripts += script + ";";
    },
    onError: options.onError
  });
  sharedConfig.context = {
    id: renderId || "",
    count: 0,
    suspense: {},
    lazy: {},
    assets: [],
    nonce: options.nonce,
    serialize(id, p) {
      !sharedConfig.context.noHydrate && serializer.write(id, p);
    },
    roots: 0,
    nextRoot() {
      return this.renderId + "i-" + this.roots++;
    }
  };
  let html = createRoot((d) => {
    setTimeout(d);
    return resolveSSRNode2(escape2(code()));
  });
  sharedConfig.context.noHydrate = true;
  serializer.close();
  html = injectAssets(sharedConfig.context.assets, html);
  if (scripts.length)
    html = injectScripts(html, scripts, options.nonce);
  return html;
}
function renderToStream(code, options = {}) {
  let {
    nonce,
    onCompleteShell,
    onCompleteAll,
    renderId,
    noScripts
  } = options;
  let dispose;
  const blockingPromises = [];
  const pushTask = (task) => {
    if (noScripts)
      return;
    if (!tasks && !firstFlushed) {
      tasks = getLocalHeaderScript(renderId);
    }
    tasks += task + ";";
    if (!timer && firstFlushed) {
      timer = setTimeout(writeTasks);
    }
  };
  const onDone = () => {
    writeTasks();
    doShell();
    onCompleteAll && onCompleteAll({
      write(v) {
        !completed && buffer.write(v);
      }
    });
    writable && writable.end();
    completed = true;
    if (firstFlushed)
      dispose();
  };
  const serializer = createSerializer({
    scopeId: options.renderId,
    plugins: options.plugins,
    onData: pushTask,
    onDone,
    onError: options.onError
  });
  const flushEnd = () => {
    if (!registry.size) {
      queue(() => queue(() => serializer.flush()));
    }
  };
  const registry = new Map;
  const writeTasks = () => {
    if (tasks.length && !completed && firstFlushed) {
      buffer.write(`<script${nonce ? ` nonce="${nonce}"` : ""}>${tasks}</script>`);
      tasks = "";
    }
    timer && clearTimeout(timer);
    timer = null;
  };
  let context;
  let writable;
  let tmp = "";
  let tasks = "";
  let firstFlushed = false;
  let completed = false;
  let shellCompleted = false;
  let scriptFlushed = false;
  let timer = null;
  let buffer = {
    write(payload) {
      tmp += payload;
    }
  };
  sharedConfig.context = context = {
    id: renderId || "",
    count: 0,
    async: true,
    resources: {},
    lazy: {},
    suspense: {},
    assets: [],
    nonce,
    block(p) {
      if (!firstFlushed)
        blockingPromises.push(p);
    },
    replace(id, payloadFn) {
      if (firstFlushed)
        return;
      const placeholder = `<!--!$${id}-->`;
      const first = html.indexOf(placeholder);
      if (first === -1)
        return;
      const last = html.indexOf(`<!--!$/${id}-->`, first + placeholder.length);
      html = html.slice(0, first) + resolveSSRNode2(escape2(payloadFn())) + html.slice(last + placeholder.length + 1);
    },
    serialize(id, p, wait) {
      const serverOnly = sharedConfig.context.noHydrate;
      if (!firstFlushed && wait && typeof p === "object" && "then" in p) {
        blockingPromises.push(p);
        !serverOnly && p.then((d) => {
          serializer.write(id, d);
        }).catch((e) => {
          serializer.write(id, e);
        });
      } else if (!serverOnly)
        serializer.write(id, p);
    },
    roots: 0,
    nextRoot() {
      return this.renderId + "i-" + this.roots++;
    },
    registerFragment(key) {
      if (!registry.has(key)) {
        let resolve, reject;
        const p = new Promise((r, rej) => (resolve = r, reject = rej));
        registry.set(key, (err) => queue(() => queue(() => {
          err ? reject(err) : resolve(true);
          queue(flushEnd);
        })));
        serializer.write(key, p);
      }
      return (value, error) => {
        if (registry.has(key)) {
          const resolve = registry.get(key);
          registry.delete(key);
          if (waitForFragments(registry, key)) {
            resolve();
            return;
          }
          if (!completed) {
            if (!firstFlushed) {
              queue(() => html = replacePlaceholder(html, key, value !== undefined ? value : ""));
              resolve(error);
            } else {
              buffer.write(`<template id="${key}">${value !== undefined ? value : " "}</template>`);
              pushTask(`$df("${key}")${!scriptFlushed ? ";" + REPLACE_SCRIPT : ""}`);
              resolve(error);
              scriptFlushed = true;
            }
          }
        }
        return firstFlushed;
      };
    }
  };
  let html = createRoot((d) => {
    dispose = d;
    return resolveSSRNode2(escape2(code()));
  });
  function doShell() {
    if (shellCompleted)
      return;
    sharedConfig.context = context;
    context.noHydrate = true;
    html = injectAssets(context.assets, html);
    if (tasks.length)
      html = injectScripts(html, tasks, nonce);
    buffer.write(html);
    tasks = "";
    onCompleteShell && onCompleteShell({
      write(v) {
        !completed && buffer.write(v);
      }
    });
    shellCompleted = true;
  }
  return {
    then(fn) {
      function complete() {
        dispose();
        fn(tmp);
      }
      if (onCompleteAll) {
        let ogComplete = onCompleteAll;
        onCompleteAll = (options) => {
          ogComplete(options);
          complete();
        };
      } else
        onCompleteAll = complete;
      queue(flushEnd);
    },
    pipe(w) {
      allSettled(blockingPromises).then(() => {
        setTimeout(() => {
          doShell();
          buffer = writable = w;
          buffer.write(tmp);
          firstFlushed = true;
          if (completed) {
            dispose();
            writable.end();
          } else
            flushEnd();
        });
      });
    },
    pipeTo(w) {
      return allSettled(blockingPromises).then(() => {
        let resolve;
        const p = new Promise((r) => resolve = r);
        setTimeout(() => {
          doShell();
          const encoder = new TextEncoder;
          const writer = w.getWriter();
          writable = {
            end() {
              writer.releaseLock();
              w.close().catch(() => {});
              resolve();
            }
          };
          buffer = {
            write(payload) {
              writer.write(encoder.encode(payload)).catch(() => {});
            }
          };
          buffer.write(tmp);
          firstFlushed = true;
          if (completed) {
            dispose();
            writable.end();
          } else
            flushEnd();
        });
        return p;
      });
    }
  };
}
function HydrationScript(props) {
  const {
    nonce
  } = sharedConfig.context;
  return ssr(generateHydrationScript({
    nonce,
    ...props
  }));
}
function ssr(t, ...nodes) {
  if (nodes.length) {
    let result = "";
    for (let i = 0;i < nodes.length; i++) {
      result += t[i];
      const node = nodes[i];
      if (node !== undefined)
        result += resolveSSRNode2(node);
    }
    t = result + t[nodes.length];
  }
  return {
    t
  };
}
function ssrClassList(value) {
  if (!value)
    return "";
  let classKeys = Object.keys(value), result = "";
  for (let i = 0, len = classKeys.length;i < len; i++) {
    const key = classKeys[i], classValue = !!value[key];
    if (!key || key === "undefined" || !classValue)
      continue;
    i && (result += " ");
    result += escape2(key, true);
  }
  return result;
}
function ssrStyle(value) {
  if (!value)
    return "";
  if (typeof value === "string")
    return escape2(value, true);
  let result = "";
  const k = Object.keys(value);
  for (let i = 0;i < k.length; i++) {
    const s = k[i];
    const v = value[s];
    if (v != null) {
      if (i)
        result += ";";
      const r = escape2(v, true);
      if (r != null && r !== "undefined") {
        result += `${styleName(s)}:${r}`;
      }
    }
  }
  return result;
}
function ssrStyleProperty(name, value) {
  return value != null ? styleName(name) + value : "";
}
function ssrElement(tag, props, children, needsId) {
  checkTag(tag);
  if (props == null)
    props = {};
  else if (typeof props === "function")
    props = props();
  const skipChildren = VOID_ELEMENTS.test(tag);
  const keys = Object.keys(props);
  let result = `<${tag}${needsId ? ssrHydrationKey() : ""} `;
  let classResolved;
  for (let i = 0;i < keys.length; i++) {
    const prop = keys[i];
    if (ChildProperties.has(prop)) {
      if (children === undefined && !skipChildren)
        children = tag === "script" || tag === "style" || prop === "innerHTML" ? props[prop] : escape2(props[prop]);
      continue;
    }
    const value = props[prop];
    if (prop === "style") {
      result += `style="${ssrStyle(value)}"`;
    } else if (prop === "class" || prop === "className" || prop === "classList") {
      if (classResolved)
        continue;
      let n;
      result += `class="${escape2(((n = props.class) ? n + " " : "") + ((n = props.className) ? n + " " : ""), true) + ssrClassList(props.classList)}"`;
      classResolved = true;
    } else if (BooleanAttributes.has(prop)) {
      if (value)
        result += prop;
      else
        continue;
    } else if (value == undefined || prop === "ref" || prop.slice(0, 2) === "on" || prop.slice(0, 5) === "prop:") {
      continue;
    } else if (prop.slice(0, 5) === "bool:") {
      if (!value)
        continue;
      const name = attrName(prop, true);
      if (!name)
        continue;
      result += name;
    } else if (prop.slice(0, 5) === "attr:") {
      const name = attrName(prop, true);
      if (!name)
        continue;
      result += `${name}="${escape2(value, true)}"`;
    } else {
      const name = attrName(prop, false);
      if (!name)
        continue;
      result += `${name}="${escape2(value, true)}"`;
    }
    if (i !== keys.length - 1)
      result += " ";
  }
  if (skipChildren)
    return {
      t: result + "/>"
    };
  if (typeof children === "function")
    children = children();
  return {
    t: result + `>${resolveSSRNode2(children, true)}</${tag}>`
  };
}
function ssrAttribute(key, value, isBoolean) {
  return isBoolean ? value ? " " + key : "" : value != null ? ` ${key}="${value}"` : "";
}
function ssrHydrationKey() {
  const hk = getHydrationKey();
  return hk ? ` data-hk="${hk}"` : "";
}
function escape2(s, attr) {
  const t = typeof s;
  if (t !== "string") {
    if (!attr && t === "function")
      return escape2(s());
    if (!attr && Array.isArray(s)) {
      s = s.slice();
      for (let i = 0;i < s.length; i++)
        s[i] = escape2(s[i]);
      return s;
    }
    if (attr) {
      if (t === "boolean")
        return String(s);
      if (s == null || t === "number")
        return s;
      return escape2(String(s), attr);
    }
    return s;
  }
  const delim = attr ? '"' : "<";
  const escDelim = attr ? "&quot;" : "&lt;";
  let iDelim = s.indexOf(delim);
  let iAmp = s.indexOf("&");
  if (iDelim < 0 && iAmp < 0)
    return s;
  let left = 0, out = "";
  while (iDelim >= 0 && iAmp >= 0) {
    if (iDelim < iAmp) {
      if (left < iDelim)
        out += s.substring(left, iDelim);
      out += escDelim;
      left = iDelim + 1;
      iDelim = s.indexOf(delim, left);
    } else {
      if (left < iAmp)
        out += s.substring(left, iAmp);
      out += "&amp;";
      left = iAmp + 1;
      iAmp = s.indexOf("&", left);
    }
  }
  if (iDelim >= 0) {
    do {
      if (left < iDelim)
        out += s.substring(left, iDelim);
      out += escDelim;
      left = iDelim + 1;
      iDelim = s.indexOf(delim, left);
    } while (iDelim >= 0);
  } else
    while (iAmp >= 0) {
      if (left < iAmp)
        out += s.substring(left, iAmp);
      out += "&amp;";
      left = iAmp + 1;
      iAmp = s.indexOf("&", left);
    }
  return left < s.length ? out + s.substring(left) : out;
}
function resolveSSRNode2(node, top) {
  const t = typeof node;
  if (t === "string")
    return node;
  if (node == null || t === "boolean")
    return "";
  if (Array.isArray(node)) {
    let prev = {};
    let mapped = "";
    for (let i = 0, len = node.length;i < len; i++) {
      if (!top && typeof prev !== "object" && typeof node[i] !== "object")
        mapped += `<!--!$-->`;
      mapped += resolveSSRNode2(prev = node[i]);
    }
    return mapped;
  }
  if (t === "object")
    return node.t;
  if (t === "function")
    return resolveSSRNode2(node());
  return String(node);
}
function getHydrationKey() {
  const hydrate = sharedConfig.context;
  return hydrate && !hydrate.noHydrate && sharedConfig.getNextContextId();
}
function generateHydrationScript({
  eventNames = ["click", "input"],
  nonce
} = {}) {
  return `<script${nonce ? ` nonce="${nonce}"` : ""}>window._$HY||(e=>{let t=e=>e&&e.hasAttribute&&(e.hasAttribute("data-hk")?e:t(e.host&&e.host.nodeType?e.host:e.parentNode));["${eventNames.join('", "')}"].forEach((o=>document.addEventListener(o,(o=>{if(!e.events)return;let s=t(o.composedPath&&o.composedPath()[0]||o.target);s&&!e.completed.has(s)&&e.events.push([s,o])}))))})(_$HY={events:[],completed:new WeakSet,r:{},fe(){}});</script><!--xs-->`;
}
function NoHydration(props) {
  if (sharedConfig.context)
    sharedConfig.context.noHydrate = true;
  return props.children;
}
function queue(fn) {
  return Promise.resolve().then(fn);
}
function allSettled(promises) {
  let length = promises.length;
  return Promise.allSettled(promises).then(() => {
    if (promises.length !== length)
      return allSettled(promises);
    return;
  });
}
function injectAssets(assets, html) {
  if (!assets || !assets.length)
    return html;
  let out = "";
  for (let i = 0, len = assets.length;i < len; i++)
    out += assets[i]();
  const index = html.indexOf("</head>");
  if (index === -1)
    return html;
  return html.slice(0, index) + out + html.slice(index);
}
function injectScripts(html, scripts, nonce) {
  const tag = `<script${nonce ? ` nonce="${nonce}"` : ""}>${scripts}</script>`;
  const index = html.indexOf("<!--xs-->");
  if (index > -1) {
    return html.slice(0, index) + tag + html.slice(index);
  }
  return html + tag;
}
function waitForFragments(registry, key) {
  for (const k of [...registry.keys()].reverse()) {
    if (key.startsWith(k))
      return true;
  }
  return false;
}
function replacePlaceholder(html, key, value) {
  const marker = `<template id="pl-${key}">`;
  const close = `<!--pl-${key}-->`;
  const first = html.indexOf(marker);
  if (first === -1)
    return html;
  const last = html.indexOf(close, first + marker.length);
  return html.slice(0, first) + value + html.slice(last + close.length);
}
function createDynamic(component, props) {
  const comp = component(), t = typeof comp;
  if (comp) {
    if (t === "function")
      return comp(props);
    else if (t === "string") {
      return ssrElement(comp, props, undefined, true);
    }
  }
}
function Dynamic(props) {
  const [, others] = splitProps(props, ["component"]);
  return createDynamic(() => props.component, others);
}
var booleans, BooleanAttributes, Properties, ChildProperties, Aliases, memo = (fn) => createMemo(() => fn()), ES2017FLAG, GLOBAL_IDENTIFIER = "_$HY.r", VOID_ELEMENTS, REPLACE_SCRIPT = `function $df(e,n,o,t){if(n=document.getElementById(e),o=document.getElementById("pl-"+e)){for(;o&&8!==o.nodeType&&o.nodeValue!=="pl-"+e;)t=o.nextSibling,o.remove(),o=t;_$HY.done?o.remove():o.replaceWith(n.content)}n.remove(),_$HY.fe(e)}`, INVALID_NAME, TAG_START, validTags, attrNames, styleNames;
var init_server2 = __esm(() => {
  init_server();
  init_server();
  init_dist();
  init_web();
  booleans = [
    "allowfullscreen",
    "async",
    "alpha",
    "autofocus",
    "autoplay",
    "checked",
    "controls",
    "default",
    "disabled",
    "formnovalidate",
    "hidden",
    "indeterminate",
    "inert",
    "ismap",
    "loop",
    "multiple",
    "muted",
    "nomodule",
    "novalidate",
    "open",
    "playsinline",
    "readonly",
    "required",
    "reversed",
    "seamless",
    "selected",
    "adauctionheaders",
    "browsingtopics",
    "credentialless",
    "defaultchecked",
    "defaultmuted",
    "defaultselected",
    "defer",
    "disablepictureinpicture",
    "disableremoteplayback",
    "preservespitch",
    "shadowrootclonable",
    "shadowrootcustomelementregistry",
    "shadowrootdelegatesfocus",
    "shadowrootserializable",
    "sharedstoragewritable"
  ];
  BooleanAttributes = /* @__PURE__ */ new Set(booleans);
  Properties = /* @__PURE__ */ new Set([
    "className",
    "value",
    "readOnly",
    "noValidate",
    "formNoValidate",
    "isMap",
    "noModule",
    "playsInline",
    "adAuctionHeaders",
    "allowFullscreen",
    "browsingTopics",
    "defaultChecked",
    "defaultMuted",
    "defaultSelected",
    "disablePictureInPicture",
    "disableRemotePlayback",
    "preservesPitch",
    "shadowRootClonable",
    "shadowRootCustomElementRegistry",
    "shadowRootDelegatesFocus",
    "shadowRootSerializable",
    "sharedStorageWritable",
    ...booleans
  ]);
  ChildProperties = /* @__PURE__ */ new Set(["innerHTML", "textContent", "innerText", "children"]);
  Aliases = /* @__PURE__ */ Object.assign(/* @__PURE__ */ Object.create(null), {
    className: "class",
    htmlFor: "for"
  });
  ES2017FLAG = Feature.AggregateError | Feature.BigIntTypedArray;
  VOID_ELEMENTS = /^(?:area|base|br|col|embed|hr|img|input|keygen|link|menuitem|meta|param|source|track|wbr)$/i;
  INVALID_NAME = /[\0-\x20\x7F-\x9F"'<>/=]/;
  TAG_START = /^[a-zA-Z]/;
  validTags = new Set;
  attrNames = new Map;
  styleNames = new Map;
});

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/invariant.js
function invariant() {
  throw new Error("Invariant failed");
}
var init_invariant = () => {};

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/link.js
var preloadWarning = "Error preloading route! \u261D\uFE0F";
var init_link = () => {};

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/manifest.js
function getAssetCrossOrigin(assetCrossOrigin, kind) {
  if (!assetCrossOrigin)
    return;
  if (typeof assetCrossOrigin === "string")
    return assetCrossOrigin;
  return assetCrossOrigin[kind];
}
function getManifestScriptFormat(manifest) {
  return manifest?.scriptFormat ?? "module";
}
function getScriptPreloadAttrs(manifest, link, assetCrossOrigin) {
  const preloadLink = resolveManifestAssetLink(link);
  const crossOrigin = getAssetCrossOrigin(assetCrossOrigin, "script") ?? preloadLink.crossOrigin;
  return {
    ...getManifestScriptFormat(manifest) === "iife" ? {
      rel: "preload",
      as: "script"
    } : { rel: "modulepreload" },
    href: preloadLink.href,
    fetchPriority: "low",
    ...crossOrigin ? { crossOrigin } : {}
  };
}
function resolveManifestAssetLink(link) {
  if (typeof link === "string")
    return {
      href: link,
      crossOrigin: undefined
    };
  return link;
}
function getStylesheetHref(asset) {
  return resolveManifestCssLink(asset).href;
}
function resolveManifestCssLink(link) {
  if (typeof link === "string")
    return {
      href: link,
      crossOrigin: undefined
    };
  return link;
}
function createInlineCssStyleAsset(css) {
  return {
    attrs: { suppressHydrationWarning: true },
    children: css
  };
}
function createInlineCssPlaceholderAsset() {
  return { attrs: { suppressHydrationWarning: true } };
}
var DEV_STYLES_ATTR = "data-tanstack-router-dev-styles";
var init_manifest = () => {};

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/not-found.js
function isNotFound(obj) {
  return obj?.isNotFound === true;
}
var init_not_found = () => {};

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/redirect.js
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
function parseRedirect(obj) {
  if (obj !== null && typeof obj === "object" && obj.isSerializedRedirect)
    return redirect(obj);
}
var init_redirect = () => {};

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/root.js
var rootRouteId = "__root__";
var init_root = () => {};

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/await-signal.js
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
var init_await_signal = () => {};

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/load-server.js
function getRoute(router, match) {
  return router.routesById[match.routeId];
}
function normalize(value, rejected) {
  if (isRedirect(value))
    return [REDIRECTED, value];
  if (isNotFound(value))
    return [NOT_FOUND, value];
  if (rejected && typeof value?.then === "function")
    value = new Error("A Promise was thrown", { cause: value });
  return rejected ? [ERROR2, value] : [SUCCESS, value];
}
function normalizeError(router, lane, route, cause, signal, notify = true) {
  signal?.throwIfAborted();
  let outcome = normalize(cause, true);
  if (outcome[0] !== ERROR2)
    return materializeRedirect(router, lane, route, outcome, signal, notify);
  try {
    route.options.onError?.(outcome[1]);
  } catch (onErrorCause) {
    outcome = normalize(onErrorCause, true);
  }
  signal?.throwIfAborted();
  return materializeRedirect(router, lane, route, outcome, signal, notify);
}
function materializeRedirect(router, lane, route, outcome, signal, notify = true) {
  if (outcome[0] !== REDIRECTED)
    return outcome;
  signal?.throwIfAborted();
  try {
    outcome[1].options._fromLocation = lane.location;
    router.resolveRedirect(outcome[1]);
    signal?.throwIfAborted();
    return outcome;
  } catch (cause) {
    signal?.throwIfAborted();
    return notify ? normalizeError(router, lane, route, cause, signal, false) : [ERROR2, cause];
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
function waitFor(value, signal) {
  return signal ? waitForReason(value, signal) : value;
}
function resolveSsr(router, lane, index) {
  const match = lane.matches[index];
  const route = getRoute(router, match);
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
  if (outcome[0] === NOT_FOUND && !outcome[1].routeId)
    outcome[1].routeId = match.routeId;
  return outcome;
}
async function contextualize(router, lane, signal) {
  const globalBoundary = lane.matches.findIndex((match) => match._notFound);
  let end = globalBoundary < 0 ? lane.matches.length : globalBoundary + 1;
  let failure;
  let parentContext = { ...router.options.context ?? {} };
  for (let index = 0;index < end; index++) {
    const match = lane.matches[index];
    const route = getRoute(router, match);
    try {
      const ssr = resolveSsr(router, lane, index);
      match.ssr = ssr instanceof Promise ? await ssr : ssr;
    } catch (cause) {
      signal?.throwIfAborted();
      failure = [index, stampNotFound(match, normalizeError(router, lane, route, cause, signal))];
      end = index;
    }
    signal?.throwIfAborted();
    if (failure?.[1][0] === REDIRECTED)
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
        failure = [index, stampNotFound(match, normalizeError(router, lane, route, cause, signal))];
      end = index;
      break;
    }
    signal?.throwIfAborted();
    if (failure)
      break;
    const validationError = match.paramsError ?? match.searchError;
    if (validationError !== undefined) {
      failure = [index, stampNotFound(match, normalizeError(router, lane, route, validationError, signal))];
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
      const outcome = stampNotFound(match, materializeRedirect(router, lane, route, normalize(beforeLoadContext, false), signal));
      if (outcome[0] !== SUCCESS) {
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
      failure = [index, stampNotFound(match, normalizeError(router, lane, route, cause, signal))];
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
function getLoaderContext(router, lane, match, route, index, tasks) {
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
function createLoaderTask(router, lane, index, tasks, signal) {
  const match = lane.matches[index];
  const route = getRoute(router, match);
  let outcome;
  if (match.ssr === false)
    outcome = Promise.resolve([SKIPPED]);
  else {
    const routeLoader = route.options.loader;
    const loader = typeof routeLoader === "function" ? routeLoader : routeLoader?.handler;
    if (!loader)
      outcome = Promise.resolve([SUCCESS, undefined]);
    else
      outcome = Promise.resolve().then(() => loader(getLoaderContext(router, lane, match, route, index, tasks))).then((result) => normalize(result, false), (cause) => normalize(cause, true)).then((result) => {
        if (signal?.aborted || match.abortController.signal.reason === REDIRECT_ABORT_REASON)
          return [SKIPPED];
        if (result[0] === ERROR2)
          result = normalizeError(router, lane, route, result[1], signal);
        else
          result = materializeRedirect(router, lane, route, result, signal);
        return stampNotFound(match, result);
      });
  }
  const parentMatch = outcome.then((result) => {
    const snapshot = { ...match };
    if (result[0] === SUCCESS) {
      snapshot.loaderData = result[1];
      snapshot.status = "success";
      snapshot.error = undefined;
      snapshot.invalid = false;
      snapshot.isFetching = false;
    } else if (result[0] === ERROR2) {
      snapshot.status = "error";
      snapshot.error = result[1];
    } else if (result[0] === NOT_FOUND) {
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
async function getNotFoundBoundary(router, matches, indexed, signal, fallback = 0) {
  const cause = indexed?.[1][1];
  let index = cause?.routeId ? matches.findIndex((match) => match.routeId === cause.routeId) : indexed?.[0] ?? matches.length - 1;
  if (index < 0)
    index = 0;
  for (let candidate = index;candidate >= 0; candidate--) {
    const route = getRoute(router, matches[candidate]);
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
        kind: NOT_FOUND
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
  const boundary = indexed[2] ?? await getNotFoundBoundary(router, lane.matches, indexed, signal);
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
    kind: NOT_FOUND
  };
}
async function loadNormalChunks(router, lane, end, signal) {
  const chunks = [];
  for (let index = 0;index < lane.matches.length; index++) {
    const match = lane.matches[index];
    if (index >= end || match.ssr !== true || match.status !== "success")
      continue;
    const route = getRoute(router, match);
    try {
      const loading = loadRouteChunk(route);
      if (loading) {
        const chunk = loading.then(() => {
          signal?.throwIfAborted();
        }, (cause) => {
          signal?.throwIfAborted();
          return [index, stampNotFound(match, normalizeError(router, lane, route, cause, signal))];
        });
        chunk.catch(() => {});
        chunks.push(chunk);
      }
    } catch (cause) {
      signal?.throwIfAborted();
      chunks.push([index, stampNotFound(match, normalizeError(router, lane, route, cause, signal))]);
    }
  }
  for (const chunk of chunks) {
    const indexed = Array.isArray(chunk) ? chunk : await chunk;
    if (indexed)
      return indexed;
  }
}
async function projectLane(router, lane, signal) {
  for (const match of lane.matches) {
    const routeOptions = getRoute(router, match).options;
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
      const boundary = await getNotFoundBoundary(router, matched.matches, undefined, signal, plannedGlobalBoundary);
      if (boundary !== plannedGlobalBoundary) {
        matched.matches[plannedGlobalBoundary]._notFound = undefined;
        matched.matches[boundary]._notFound = true;
      }
    }
    const lane = await contextualize(router, matched, signal);
    signal?.throwIfAborted();
    let loaderEnd = lane.end;
    if (lane.failure?.[1][0] === REDIRECTED)
      loaderEnd = 0;
    else if (lane.failure?.[1][0] === NOT_FOUND) {
      lane.failure[2] = await getNotFoundBoundary(router, lane.matches, lane.failure, signal);
      loaderEnd = Math.min(loaderEnd, lane.failure[2] + 1);
    }
    const tasks = [];
    for (let index = 0;index < loaderEnd; index++) {
      const task = createLoaderTask(router, lane, index, tasks, signal);
      tasks.push(task);
    }
    let loaderFailure;
    let control = lane.failure?.[1][0] === REDIRECTED ? lane.failure : undefined;
    try {
      await Promise.all(tasks.map((task) => task.outcome.then((loadedOutcome) => {
        const match = lane.matches[task.index];
        const outcome = loadedOutcome;
        if (outcome[0] === SUCCESS) {
          match.loaderData = outcome[1];
          match.status = "success";
          match.error = undefined;
          match.invalid = false;
          match.isFetching = false;
          match.updatedAt = Date.now();
        } else if (outcome[0] === REDIRECTED) {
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
    if (control?.[1][0] === REDIRECTED) {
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
      const outcomeEnd = failure[2] ??= failure[1][0] === NOT_FOUND ? await getNotFoundBoundary(router, lane.matches, failure, signal) : failure[0];
      for (const task of tasks) {
        if (task.index >= outcomeEnd)
          break;
        const outcome = await task.outcome;
        if (outcome[0] !== SUCCESS && outcome[0] < REDIRECTED && !("loaderData" in lane.matches[task.index])) {
          failure = [task.index, outcome];
          failure[2] = outcome[0] === NOT_FOUND ? await getNotFoundBoundary(router, lane.matches, failure, signal) : task.index;
          break;
        }
      }
      readinessEnd = failure[2];
    } else
      readinessEnd = plannedBoundary < 0 ? lane.matches.length : plannedBoundary;
    const requiredFailure = await loadNormalChunks(router, lane, readinessEnd, signal);
    signal?.throwIfAborted();
    if (requiredFailure) {
      if (requiredFailure[1][0] === REDIRECTED) {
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
        const route = getRoute(router, match);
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
    await projectLane(router, {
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
    result = await waitFor(executeServerLane(router, next, router.matchRoutes(next), opts?._signal), opts?._signal);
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
var SUCCESS = 0, ERROR2 = 1, NOT_FOUND = 2, REDIRECTED = 3, SKIPPED = 4, MATCH_SETTLED_ABORT_REASON, REDIRECT_ABORT_REASON;
var init_load_server = __esm(() => {
  init_not_found();
  init_redirect();
  init_root();
  init_load_client();
  init_await_signal();
  init_router();
  MATCH_SETTLED_ABORT_REASON = Object.freeze({
    name: "AbortError",
    message: "TanStack Router aborted this server match because it settled."
  });
  REDIRECT_ABORT_REASON = Object.freeze({
    name: "AbortError",
    message: "TanStack Router aborted this server match because of a redirect."
  });
});

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/isServer/server.js
var isServer = true;
var init_server3 = __esm(() => {
  init_load_server();
});

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/utils.js
function last(arr) {
  return arr[arr.length - 1];
}
function functionalUpdate(updater, previous) {
  if (typeof updater === "function")
    return updater(previous);
  return updater;
}
function hasKeys(obj) {
  for (const key in obj)
    if (hasOwn.call(obj, key))
      return true;
  return false;
}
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
function isPromise(value) {
  return Boolean(value && typeof value === "object" && typeof value.then === "function");
}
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
function getUrlScheme(url) {
  if (url[0] === "/")
    return;
  if (!url.includes(":"))
    return;
  return /^[\x00-\x20]*([a-z][a-z\d+.\t\n\r-]*:)/i.exec(url)?.[1]?.replace(/[\t\n\r]/g, "").toLowerCase();
}
function isDangerousProtocol(url, allowlist) {
  if (!url)
    return false;
  if (protocolRelativePrefixRegex.test(url))
    return true;
  const scheme = getUrlScheme(url);
  return scheme ? !allowlist.has(scheme) : false;
}
function escapeHtml(str) {
  return str.replace(HTML_ESCAPE_REGEX, (match) => HTML_ESCAPE_LOOKUP[match]);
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
function buildDevStylesUrl(basepath, routeIds) {
  const trimmedBasepath = basepath.replace(/^\/+|\/+$/g, "");
  return `${trimmedBasepath === "" ? "" : `/${trimmedBasepath}`}/@tanstack-start/styles.css?routes=${encodeURIComponent(routeIds.join(","))}`;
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
var hasOwn, createNull = () => Object.create(null), nullReplaceEqualDeep = (prev, next) => replaceEqualDeep(prev, next, true), PATH_UNSAFE_RE, DEFAULT_PROTOCOL_ALLOWLIST, protocolRelativePrefixRegex, HTML_ESCAPE_LOOKUP, HTML_ESCAPE_REGEX;
var init_utils = __esm(() => {
  init_server3();
  hasOwn = Object.prototype.hasOwnProperty;
  PATH_UNSAFE_RE = /[\x00-\x1f\x7f"<>`{}]/g;
  DEFAULT_PROTOCOL_ALLOWLIST = [
    "http:",
    "https:",
    "mailto:",
    "tel:"
  ];
  protocolRelativePrefixRegex = /^[\x00-\x20]*[\\/][\t\n\r]*[\\/]/;
  HTML_ESCAPE_LOOKUP = {
    "&": "\\u0026",
    ">": "\\u003e",
    "<": "\\u003c",
    "\u2028": "\\u2028",
    "\u2029": "\\u2029"
  };
  HTML_ESCAPE_REGEX = /[&><\u2028\u2029]/g;
});

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/path.js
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
var init_path = __esm(() => {
  init_utils();
});

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/sieve-cache.js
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
var init_sieve_cache = () => {};

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/new-process-route-tree.js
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
var SEGMENT_TYPE_INDEX = 4, SEGMENT_TYPE_PATHLESS = 5;
var init_new_process_route_tree = __esm(() => {
  init_invariant();
  init_path();
  init_sieve_cache();
  init_utils();
});

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/scroll-restoration.js
function getSafeSessionStorage() {
  try {
    return sessionStorage;
  } catch {
    return;
  }
}
function createScrollRestorationCache() {
  try {
    return JSON.parse(safeSessionStorage?.getItem("tsr-scroll-restoration-v1_3") || "{}");
  } catch {
    return {};
  }
}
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
var storageKey = "tsr-scroll-restoration-v1_3", safeSessionStorage, scrollRestorationCache, scrollRestorationIdAttribute = "data-scroll-restoration-id", defaultGetScrollRestorationKey = (location) => {
  return location.state.__TSR_key || location.href;
}, ignoreScroll = false, windowScrollTarget = "window";
var init_scroll_restoration = __esm(() => {
  init_server3();
  safeSessionStorage = getSafeSessionStorage();
  scrollRestorationCache = /* @__PURE__ */ createScrollRestorationCache();
});

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/qss.js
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
var init_qss = () => {};

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/searchParams.js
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
var jsonStart, defaultParseSearch, defaultStringifySearch;
var init_searchParams = __esm(() => {
  init_qss();
  jsonStart = /^(?:\s|["[{\d-]|fa|nu|tr)/;
  defaultParseSearch = parseSearchWith(JSON.parse);
  defaultStringifySearch = stringifySearchWith(JSON.stringify, JSON.parse);
});

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/rewrite.js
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
var init_rewrite = __esm(() => {
  init_path();
});

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/stores.js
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
var init_stores = __esm(() => {
  init_utils();
});

// examples/tanstack-start-solid/node_modules/@tanstack/history/dist/esm/index.js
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
function createServerHistory(href) {
  return new ServerHistory(parseHref(href, undefined));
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
var stateIndexKey = "__TSR_index", popStateEvent = "popstate", beforeUnloadEvent = "beforeunload", protocolRelativePrefix, noop = () => {}, ServerHistory = class {
  constructor(location) {
    this.location = location;
  }
  get length() {
    return 1;
  }
  get subscribers() {
    return this._subscribers ??= /* @__PURE__ */ new Set;
  }
  subscribe() {
    return noop;
  }
  push() {}
  replace() {}
  go() {}
  back() {}
  forward() {}
  canGoBack() {
    return false;
  }
  createHref(href) {
    return normalizeHref(href);
  }
  block() {
    return noop;
  }
  flush() {}
  destroy() {}
  notify() {}
  _getBlockers() {
    return [];
  }
};
var init_esm = __esm(() => {
  protocolRelativePrefix = /^[\x00-\x20]*(?:[\\/][\t\n\r]*){2,}/;
});

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/router.js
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
var RouterCore, SearchParamError, PathParamError, EMPTY_RECORD;
var init_router = __esm(() => {
  init_utils();
  init_new_process_route_tree();
  init_path();
  init_sieve_cache();
  init_not_found();
  init_scroll_restoration();
  init_searchParams();
  init_root();
  init_redirect();
  init_load_client();
  init_rewrite();
  init_stores();
  init_esm();
  init_server3();
  RouterCore = class {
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
  if (false) {}
  SearchParamError = class extends Error {
  };
  PathParamError = class extends Error {
  };
  EMPTY_RECORD = Object.freeze({});
});

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/ssr-match-id.js
function dehydrateSsrMatchId(id) {
  return id.replaceAll("/", "#");
}
var init_ssr_match_id = () => {};

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/load-client.js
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
function _getAssetMatches(matches) {
  let end = matches.length;
  for (let index = 0;index < end; index++) {
    const match = matches[index];
    if (match._assetEnd !== undefined) {
      end = Math.min(end, Math.max(index + 1, match._assetEnd));
      continue;
    }
    if (match.status !== "success" || match._notFound) {
      end = index + 1;
      break;
    }
  }
  return end < matches.length ? matches.slice(0, end) : matches;
}
function isControl(result) {
  return typeof result[0] === "number";
}
function waitFor2(value, signal) {
  if (signal.aborted)
    return Promise.race([Promise.reject(signal), value]);
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal);
    signal.addEventListener("abort", abort, { once: true });
    Promise.resolve(value).then(resolve, reject).then(() => signal.removeEventListener("abort", abort));
  });
}
function getRoute2(router, match) {
  return router.routesById[match.routeId];
}
function normalize2(value, rejected, routeId) {
  if (isRedirect(value))
    return [REDIRECTED2, value];
  if (isNotFound(value)) {
    value.routeId ||= routeId;
    return [NOT_FOUND2, value];
  }
  if (!rejected)
    return [SUCCESS2, value];
  if (typeof value?.then === "function")
    value = new Error("A Promise was thrown", { cause: value });
  return [ERROR3, value];
}
function normalizeError2(route, cause) {
  let outcome = normalize2(cause, true, route.id);
  if (outcome[0] !== ERROR3)
    return outcome;
  try {
    route.options.onError?.(outcome[1]);
  } catch (onErrorCause) {
    outcome = normalize2(onErrorCause, true, route.id);
  }
  return outcome;
}
function normalizeLaneError(router, lane, route, cause, options) {
  if (options[0].signal.aborted)
    return CANCELED_OUTCOME;
  return materializeRedirect2(router, lane, route, normalizeError2(route, cause), options);
}
async function contextualize2(router, lane, options, end, planSuccessfulLane, retainedEnd) {
  const [location, matches] = lane;
  const signal = options[0].signal;
  const preload = !!options[3];
  for (let index = options[6] ?? 0;index < end; index++) {
    const match = matches[index];
    const route = getRoute2(router, match);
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
      const result = await (typeof value?.then === "function" ? waitFor2(value, signal) : value);
      if (signal.aborted)
        return [index, CANCELED_OUTCOME];
      const outcome = materializeRedirect2(router, lane, route, normalize2(result, false, route.id), options);
      if (outcome[0] !== SUCCESS2) {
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
function getLoaderContext2(router, lane, match, route, controller, parentMatchPromise, preload) {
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
    return [SUCCESS2, undefined];
  let flight = match._flight;
  setFetching(router, match, "loader", owner);
  try {
    if (!flight) {
      const controller = new AbortController;
      flight = [
        Promise.resolve().then(() => loader(getLoaderContext2(router, lane, match, route, controller, parentMatchPromise, !!options[3]))).then((value) => normalize2(value, false, route.id), (cause) => normalize2(cause, true, route.id)).then((result) => {
          if (result[0] !== SUCCESS2 && router._flights?.get(match.id) === flight) {
            router._flights.delete(match.id);
            if (!flight[2])
              controller.abort();
          }
          return result[0] === ERROR3 && flight[2] ? normalizeError2(route, result[1]) : result;
        }),
        controller,
        1
      ];
      (router._flights ??= /* @__PURE__ */ new Map).set(match.id, flight);
    }
    match._flight = flight;
    match.abortController = flight[1];
    return materializeRedirect2(router, lane, route, await waitFor2(flight[0], signal), options);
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
  if (result[0] === REDIRECTED2)
    return;
  match.status = "success";
  match.error = undefined;
  if (result[0] === SUCCESS2) {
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
  if (outcome[0] === ERROR3 || outcome[0] === NOT_FOUND2)
    return {
      ...match,
      status: outcome[0] === ERROR3 ? "error" : "notFound",
      error: outcome[1],
      _flight: undefined
    };
  return match;
}
function createLoaderTask2(router, lane, index, tasks, semanticParent, options, retainedEnd) {
  const match = lane[1][index];
  const route = getRoute2(router, match);
  const preload = !!options[3];
  const plannedCacheMatch = router._cache.get(match.id);
  let configured;
  let reload = false;
  let reloadFailure;
  try {
    if (match.status === "success") {
      configured = route.options.shouldReload;
      if (typeof configured === "function")
        configured = configured(getLoaderContext2(router, lane, match, route, options[0], semanticParent, preload));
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
    if (result[0] === SUCCESS2) {
      if (routeLoader && !options[0].signal.aborted)
        cacheLoaderMatch(router, match, plannedCacheMatch);
      if (index >= retainedEnd)
        match.status = "pending";
    }
    return result;
  }) : Promise.resolve(reloadFailure ?? [SUCCESS2, match.loaderData]);
  const chunkFailure = (async () => {
    try {
      const chunk = loadRouteChunk(route, undefined, onLazyReady);
      if (chunk)
        await waitFor2(chunk, options[0].signal);
    } catch (cause) {
      if (!lane[1].some((candidate, candidateIndex) => candidateIndex <= index && (candidate.status === "error" || candidate.status === "notFound" || candidate._notFound)))
        return [index, normalizeLaneError(router, lane, route, cause, options)];
    }
    const result = await outcome;
    if (blocking && result[0] === SUCCESS2 && match.status === "pending" && !options[0].signal.aborted) {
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
async function getNotFoundBoundary2(router, matches, indexed, signal, fallback = 0) {
  const cause = indexed?.[1][1];
  let index = cause?.routeId ? matches.findIndex((match) => match.routeId === cause.routeId) : indexed?.[0] ?? matches.length - 1;
  if (index < 0)
    index = 0;
  for (let i = index;i >= 0; i--) {
    const route = getRoute2(router, matches[i]);
    try {
      const loading = loadRouteChunk(route, false);
      if (loading)
        await waitFor2(loading, signal);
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
      if (outcome[0] >= REDIRECTED2)
        throw [taskIndex, outcome];
      if (!loaderFailure && outcome[0] !== SUCCESS2) {
        loaderFailure = [taskIndex, outcome];
        await Promise.all((redirectTasks ?? []).map((nextTask) => {
          if (nextTask[0] <= taskIndex)
            return;
          return nextTask[1].then((nextOutcome) => {
            if (nextOutcome[0] === REDIRECTED2)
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
function materializeRedirect2(router, lane, route, outcome, options, failed) {
  while (outcome[0] === REDIRECTED2) {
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
        return options[3] ? [REDIRECTED2, resolved] : [
          REDIRECTED2,
          resolved,
          publicLocation
        ];
      }
      return [
        REDIRECTED2,
        redirect,
        location
      ];
    } catch (cause) {
      outcome = failed ? [ERROR3, cause] : normalizeError2(route, cause);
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
  const boundaryOf = (found) => found[1][0] === NOT_FOUND2 ? getNotFoundBoundary2(router, matches, found, controller.signal) : found[0];
  let readinessEnd = plannedBoundary < 0 ? matches.length : plannedBoundary;
  if ((failure?.[1][0] ?? 0) >= REDIRECTED2)
    readinessEnd = 0;
  else if (failure) {
    readinessEnd = failure[2] ??= await boundaryOf(failure);
    for (const task of tasks) {
      if (task[0] >= readinessEnd)
        break;
      const outcome = await task[1];
      if (outcome[0] !== SUCCESS2 && outcome[0] < REDIRECTED2 && !("loaderData" in matches[task[0]])) {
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
  if ((failure?.[1][0] ?? 0) >= REDIRECTED2) {
    const outcome = failure[1];
    if (outcome[0] !== REDIRECTED2 || outcome[1].options.reloadDocument || outcome[2]) {
      discardBackground(router, lane);
      return outcome;
    }
    redirectLimitExceeded = true;
    failure = [0, [ERROR3, /* @__PURE__ */ new Error("Too many redirects")]];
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
        if (kind === ERROR3)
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
    const route = getRoute2(router, match);
    try {
      await waitFor2(outcome ? Promise.resolve().then(() => loadRouteChunk(route, kind === ERROR3 ? "errorComponent" : "notFoundComponent")) : Promise.all([loadRouteChunk(route), loadRouteChunk(route, "notFoundComponent")]), controller.signal);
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
async function projectLane2(router, lane, signal, start = 0, end = lane[1].length) {
  const matches = lane[1];
  for (let index = start;index < end; index++) {
    const match = matches[index];
    const routeOptions = getRoute2(router, match).options;
    if (routeOptions.head || routeOptions.scripts)
      try {
        const context = {
          ssr: router.options.ssr,
          matches,
          match,
          params: match.params,
          loaderData: match.loaderData
        };
        const [head, scripts] = await waitFor2(Promise.all([routeOptions.head?.(context), routeOptions.scripts?.(context)]), signal);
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
      const boundary = await getNotFoundBoundary2(router, matches, undefined, signal, plannedBoundary);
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
        semanticParent = createLoaderTask2(router, matched, index, tasks, semanticParent, options, retainedEnd);
      }
    };
    const failure = await contextualize2(router, matched, options, end, planSuccessfulLane, retainedEnd);
    if (failure) {
      options[4] = true;
      end = failure[0];
      if (failure[1][0] === NOT_FOUND2) {
        const boundary = await getNotFoundBoundary2(router, matches, failure, signal);
        failure[2] = boundary;
        end = Math.min(end, boundary + 1);
      } else if (failure[1][0] >= REDIRECTED2)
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
  return projectLane2(router, reduced, signal, options[6] === matches.length ? options[6] : 0);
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
    const route = getRoute2(router, match);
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
    await waitFor2(new Promise((resolve) => {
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
      const route = getRoute2(router, match);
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
    if (reduced[0] === REDIRECTED2 && router._tx === tx && router._committed === base)
      await followRedirect(router, tx, reduced);
    return;
  }
  await projectLane2(router, reduced, tx[0].signal);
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
    const follow = result[0] === REDIRECTED2 && router._tx === tx;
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
var SUCCESS2 = 0, ERROR3 = 1, NOT_FOUND2 = 2, REDIRECTED2 = 3, CANCELED_OUTCOME;
var init_load_client = __esm(() => {
  init_not_found();
  init_redirect();
  init_router();
  CANCELED_OUTCOME = [4];
});

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/bodyScripts.js
function getSsrBodyScriptParts(matches, manifest, nonce, routeScriptAttrs) {
  const assetMatches = _getAssetMatches(matches);
  const routeScripts = [];
  const manifestScripts = [];
  for (const match of assetMatches)
    for (const script of Array.isArray(match.scripts) ? match.scripts : []) {
      if (!script)
        continue;
      const { children, ...attrs } = script;
      routeScripts.push({
        tag: "script",
        attrs: {
          ...attrs,
          ...routeScriptAttrs,
          nonce
        },
        children
      });
    }
  if (manifest)
    for (const match of assetMatches)
      for (const asset of manifest.routes[match.routeId]?.scripts ?? [])
        manifestScripts.push({
          tag: "script",
          attrs: {
            ...asset.attrs,
            nonce
          },
          children: asset.children
        });
  return [routeScripts, manifestScripts];
}
function composeSsrBodyScripts([routeScripts, manifestScripts], initialHydrationScripts) {
  if (!initialHydrationScripts)
    return [...routeScripts, ...manifestScripts];
  return [
    ...initialHydrationScripts.before,
    ...routeScripts,
    ...manifestScripts,
    initialHydrationScripts.boundary
  ];
}
var init_bodyScripts = __esm(() => {
  init_load_client();
});

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/route.js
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
}, BaseRootRoute;
var init_route = __esm(() => {
  init_invariant();
  init_path();
  init_redirect();
  init_root();
  BaseRootRoute = class extends BaseRoute {
    constructor(options) {
      super(options);
    }
  };
});

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/serializer/transformer.js
function createSerializationAdapter(opts) {
  if (false) {}
  return opts;
}
var init_transformer = () => {};

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/serializer/RawStream.js
var RawStream = class {
  constructor(stream, options) {
    this.stream = stream;
    this.hint = options?.hint ?? "binary";
  }
};
var init_RawStream = () => {};

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/index.js
var init_esm2 = __esm(() => {
  init_invariant();
  init_link();
  init_manifest();
  init_load_client();
  init_bodyScripts();
  init_path();
  init_root();
  init_route();
  init_stores();
  init_router();
  init_utils();
  init_redirect();
  init_not_found();
  init_transformer();
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/routerContext.jsx
var routerContext;
var init_routerContext = __esm(() => {
  init_server();
  routerContext = createContext(null);
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/useRouter.jsx
function useRouter(opts) {
  const value = useContext(routerContext);
  if (false) {}
  return value;
}
var init_useRouter = __esm(() => {
  init_server();
  init_routerContext();
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/matchContext.jsx
var defaultNearestMatchContext, nearestMatchContext;
var init_matchContext = __esm(() => {
  init_server();
  defaultNearestMatchContext = [() => {
    return;
  }, () => {
    return;
  }];
  nearestMatchContext = createContext(defaultNearestMatchContext);
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/utils.js
function useIntersectionObserver(ref, callback, preload) {
  createEffect(() => {
    const r = ref();
    const mode = preload();
    if (mode === "viewport" && r && typeof IntersectionObserver === "function") {
      let active = true;
      const observer = new IntersectionObserver((entries) => {
        if (active) {
          callback(entries.pop());
        }
      }, { rootMargin: "100px" });
      observer.observe(r);
      onCleanup(() => {
        active = false;
        observer.disconnect();
        callback();
      });
    } else if (mode) {
      onCleanup(() => callback());
    }
  });
}
var init_utils2 = __esm(() => {
  init_server();
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/ClientOnly.jsx
function ClientOnly(props) {
  const hydrated = useHydrated();
  return createComponent(Show, {
    get when() {
      return hydrated();
    },
    get fallback() {
      return props.fallback ?? null;
    },
    get children() {
      return props.children;
    }
  });
}
function useHydrated() {
  const [hydrated, setHydrated] = createSignal(globalHydrated && !sharedConfig.context);
  onMount(() => {
    globalHydrated = true;
    setHydrated(true);
  });
  return hydrated;
}
var globalHydrated = false;
var init_ClientOnly = __esm(() => {
  init_server2();
  init_server();
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/link.jsx
function createLinkProps(options, ownKeys) {
  const router = useRouter();
  const [, propsSafeToSpread] = splitProps(options, ownKeys);
  const routeId = useContext(nearestMatchContext)[0]();
  const currentLocation = isServer ?? router.isServer ? () => router.stores.location.get() : createMemo((prev) => {
    const location = router.stores.location.get();
    return prev && _isRouteDeparting(router, routeId, location) ? prev : location;
  });
  const getDest = () => {
    const dest = {};
    for (const key of NAVIGATION_KEYS) {
      const value = dest[key] = options[key];
      if (isStore(value) || key === "mask" && value && Object.values(value).some(isStore)) {
        currentLocation();
      }
    }
    return dest;
  };
  const dest = isServer ?? router.isServer ? getDest : createMemo(getDest);
  const hasHydrated = !(isServer ?? router.isServer) && router.options.ssr ? useHydrated() : undefined;
  const getLinkState = (prev) => {
    const location = currentLocation();
    const to = options.to;
    const disabled = options.disabled;
    const scheme = typeof to === "string" && getUrlScheme(to);
    let href;
    let external;
    let active = false;
    if (scheme) {
      if (router.protocolAllowlist.has(scheme)) {
        external = to;
      } else {
        if (false) {}
        external = null;
      }
    } else {
      const options_ = dest();
      options_._fromLocation = location;
      const next = untrack(() => router.buildLocation(options_));
      if (!disabled) {
        const shown = next.maskedLocation ?? next;
        const publicHref = shown.publicHref;
        const shownHref = shown.external ? publicHref : router.history.createHref(publicHref) || "/";
        if ((shown.external || shownHref !== publicHref) && isDangerousProtocol(shownHref, router.protocolAllowlist)) {
          if (false) {}
        } else {
          href = shownHref;
        }
      }
      external = !href && !disabled ? null : href && getUrlScheme(href) ? href : undefined;
      if (external === undefined) {
        const activeOptions = options.activeOptions;
        const currentPath = removeTrailingSlash(location.pathname, router.basepath);
        const nextPath = removeTrailingSlash(next.pathname, router.basepath);
        active = (activeOptions?.exact ? currentPath === nextPath : currentPath.startsWith(nextPath) && (currentPath.length === nextPath.length || currentPath[nextPath.length] === "/")) && (!(activeOptions?.includeSearch ?? true) || deepEqual(location.search, next.search, !activeOptions?.exact, activeOptions?.explicitUndefined)) && (!activeOptions?.includeHash || (hasHydrated && !hasHydrated() ? "" : location.hash) === next.hash);
      }
    }
    href = external === null ? undefined : external || href;
    return prev && prev[0] === href && prev[1] === external && prev[2] === active ? prev : [href, external, active];
  };
  const linkState = isServer ?? router.isServer ? getLinkState : createMemo(getLinkState);
  const resolveLinkStateProps = ([href, external, active], base) => {
    const disabled = options.disabled || external === null;
    base.href = href;
    base.disabled = disabled;
    base.target = options.target;
    if (disabled) {
      Object.assign(base, STATIC_DISABLED_PROPS);
    }
    if (options.activeProps === undefined && options.inactiveProps === undefined && options.class === undefined && options.style === undefined) {
      return active ? Object.assign(base, STATIC_DEFAULT_ACTIVE_ATTRIBUTES) : base;
    }
    const stateProps = functionalUpdate((active ? options.activeProps : options.inactiveProps) ?? (active ? STATIC_ACTIVE_PROPS : EMPTY_OBJECT), {}) ?? EMPTY_OBJECT;
    const baseStyle = options.style;
    const stateStyle = stateProps.style;
    const style = baseStyle || stateStyle ? {
      ...baseStyle,
      ...stateStyle
    } : undefined;
    const baseClass = options.class;
    const stateClass = stateProps.class;
    const className = baseClass ? stateClass ? `${baseClass} ${stateClass}` : baseClass : stateClass;
    return {
      ...base,
      ...stateProps,
      href,
      disabled,
      target: base.target,
      ...style && hasKeys(style) && {
        style
      },
      ...className && {
        class: className
      },
      ...active && STATIC_ACTIVE_ATTRIBUTES
    };
  };
  if (isServer ?? router.isServer) {
    const props = resolveLinkStateProps(linkState(), {
      onClick: options.onClick,
      onBlur: options.onBlur,
      onFocus: options.onFocus,
      onMouseEnter: options.onMouseEnter,
      onMouseLeave: options.onMouseLeave,
      onMouseOut: options.onMouseOut,
      onMouseOver: options.onMouseOver,
      onTouchStart: options.onTouchStart,
      ref: options.ref
    });
    for (const key of STATIC_EVENT_PROPS) {
      if (props[key] === undefined) {
        delete props[key];
      }
    }
    return mergeProps(propsSafeToSpread, props);
  }
  let hasRenderFetched = false;
  const preload = () => !options.reloadDocument && linkState()[1] === undefined && !options.disabled && (options.preload ?? router.options.defaultPreload);
  const preloadDelay = () => options.preloadDelay ?? router.options.defaultPreloadDelay ?? 0;
  const doPreload = () => router.preloadRoute(dest()).catch((err) => {
    console.warn(err);
    console.warn(preloadWarning);
  });
  const [ref, setRef] = createSignal(null);
  let preloadTimeout;
  const cancelPreload = () => {
    clearTimeout(preloadTimeout);
    preloadTimeout = undefined;
  };
  const enqueuePreload = (e) => {
    if (!e) {
      cancelPreload();
      return;
    }
    if (!(e.isIntersecting ?? preload() === "intent")) {
      if (e.isIntersecting === false) {
        cancelPreload();
      }
      return;
    }
    if (!preloadDelay()) {
      doPreload();
      return;
    }
    preloadTimeout ?? (preloadTimeout = setTimeout(() => {
      preloadTimeout = undefined;
      doPreload();
    }, preloadDelay()));
  };
  useIntersectionObserver(ref, enqueuePreload, preload);
  createEffect(() => {
    if (hasRenderFetched) {
      return;
    }
    if (preload() === "render") {
      doPreload();
      hasRenderFetched = true;
    }
  });
  const handleClick = (e) => {
    const elementTarget = e.currentTarget.getAttribute("target");
    const effectiveTarget = options.target !== undefined ? options.target : elementTarget;
    if (!options.disabled && linkState()[1] === undefined && !(e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) && !e.defaultPrevented && (!effectiveTarget || effectiveTarget === "_self") && e.button === 0) {
      e.preventDefault();
      cancelPreload();
      router.navigate(dest());
    }
  };
  const handleTouchStart = () => {
    if (preload() !== "intent")
      return;
    doPreload();
  };
  const handleLeave = () => {
    if (preload() === "intent") {
      cancelPreload();
    }
  };
  const onClick = createComposedHandler(() => options.onClick, handleClick);
  const onBlur = createComposedHandler(() => options.onBlur, handleLeave);
  const onFocus = createComposedHandler(() => options.onFocus, enqueuePreload);
  const onMouseEnter = createComposedHandler(() => options.onMouseEnter, enqueuePreload);
  const onMouseOver = createComposedHandler(() => options.onMouseOver, enqueuePreload);
  const onMouseLeave = createComposedHandler(() => options.onMouseLeave, handleLeave);
  const onMouseOut = createComposedHandler(() => options.onMouseOut, handleLeave);
  const onTouchStart = createComposedHandler(() => options.onTouchStart, handleTouchStart);
  const linkRef = (el) => {
    setRef(el);
    const ref = resolved.ref ?? options.ref;
    if (typeof ref === "function") {
      ref(el);
    }
  };
  let resolved;
  const resolvedProps = () => resolved = resolveLinkStateProps(linkState(), {
    onClick,
    onBlur,
    onFocus,
    onMouseEnter,
    onMouseOver,
    onMouseLeave,
    onMouseOut,
    onTouchStart
  });
  return mergeProps(propsSafeToSpread, resolvedProps, {
    ref: linkRef
  });
}
function callHandler(event, handler) {
  if (typeof handler === "function") {
    handler(event);
  } else {
    handler[0](handler[1], event);
  }
  return event.defaultPrevented;
}
function createComposedHandler(getHandler, fallback) {
  return (event) => {
    const handler = getHandler();
    if (!handler || !callHandler(event, handler))
      fallback(event);
  };
}
var _tmpl$, isStore = (value) => !!value?.[$PROXY], NAVIGATION_KEYS, LINK_OPTION_KEYS, LINK_ELEMENT_KEYS, STATIC_EVENT_PROPS, STATIC_ACTIVE_PROPS, EMPTY_OBJECT, STATIC_DEFAULT_ACTIVE_ATTRIBUTES, STATIC_DISABLED_PROPS, STATIC_ACTIVE_ATTRIBUTES, Link = (props) => {
  const local = props;
  const linkProps = createLinkProps(props, LINK_ELEMENT_KEYS);
  const children = () => {
    const ch = local.children;
    if (typeof ch === "function") {
      return ch({
        get isActive() {
          return linkProps["data-status"] === "active";
        }
      });
    }
    return ch;
  };
  if (local._asChild === "svg") {
    const [_, svgLinkProps] = splitProps(linkProps, ["class"]);
    return ssr(_tmpl$, ssrHydrationKey(), ssrElement("a", svgLinkProps, () => escape2(children()), false));
  }
  if (!local._asChild) {
    return ssrElement("a", linkProps, () => escape2(children()), true);
  }
  const memo = createMemo(children);
  return createComponent(Dynamic, mergeProps({
    get component() {
      return local._asChild;
    }
  }, linkProps, {
    get children() {
      return memo();
    }
  }));
};
var init_link2 = __esm(() => {
  init_server2();
  init_server2();
  init_server2();
  init_server2();
  init_server2();
  init_server2();
  init_server();
  init_esm2();
  init_server3();
  init_server2();
  init_useRouter();
  init_matchContext();
  init_utils2();
  init_ClientOnly();
  _tmpl$ = ["<svg", ">", "</svg>"];
  NAVIGATION_KEYS = ["to", "reloadDocument", "replace", "resetScroll", "hashScrollIntoView", "startTransition", "viewTransition", "ignoreBlocker", "params", "search", "hash", "state", "mask", "unsafeRelative", "from", "href"];
  LINK_OPTION_KEYS = [...NAVIGATION_KEYS, "activeProps", "inactiveProps", "activeOptions", "preload", "preloadDelay", "target", "disabled", "style", "class", "onClick", "onBlur", "onFocus", "onMouseEnter", "onMouseLeave", "onMouseOver", "onMouseOut", "onTouchStart"];
  LINK_ELEMENT_KEYS = [...LINK_OPTION_KEYS, "_asChild", "children", "type"];
  STATIC_EVENT_PROPS = ["onClick", "onBlur", "onFocus", "onMouseEnter", "onMouseLeave", "onMouseOut", "onMouseOver", "onTouchStart"];
  STATIC_ACTIVE_PROPS = {
    class: "active"
  };
  EMPTY_OBJECT = {};
  STATIC_DEFAULT_ACTIVE_ATTRIBUTES = {
    class: "active",
    "data-status": "active",
    "aria-current": "page"
  };
  STATIC_DISABLED_PROPS = {
    role: "link",
    "aria-disabled": true
  };
  STATIC_ACTIVE_ATTRIBUTES = {
    "data-status": "active",
    "aria-current": "page"
  };
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/useMatch.jsx
function useMatch(opts) {
  const router = useRouter();
  const contextMatch = useContext(nearestMatchContext);
  const nearestMatch = opts.from ? undefined : contextMatch;
  const match = () => {
    if (opts.from) {
      return router.stores.getMatchStore(opts.from).get();
    }
    return nearestMatch?.[1]();
  };
  createEffect(() => {
    if (match() !== undefined) {
      return;
    }
    if (opts.shouldThrow ?? true) {
      if (false) {}
      invariant();
    }
  });
  return createMemo((prev) => {
    const selectedMatch = match();
    if (selectedMatch === undefined) {
      return;
    }
    const res = opts.select ? opts.select(selectedMatch) : selectedMatch;
    if (prev === undefined)
      return res;
    return replaceEqualDeep(prev, res);
  });
}
var init_useMatch = __esm(() => {
  init_server();
  init_esm2();
  init_matchContext();
  init_useRouter();
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/useLoaderData.jsx
function useLoaderData(opts) {
  return useMatch({
    from: opts.from,
    strict: opts.strict,
    select: (match) => {
      return opts.select ? opts.select(match.loaderData) : match.loaderData;
    }
  });
}
var init_useLoaderData = __esm(() => {
  init_useMatch();
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/useLoaderDeps.jsx
function useLoaderDeps(opts) {
  return useMatch({
    ...opts,
    select: (match) => {
      return opts.select ? opts.select(match.loaderDeps) : match.loaderDeps;
    }
  });
}
var init_useLoaderDeps = __esm(() => {
  init_useMatch();
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/useParams.jsx
function useParams(opts) {
  return useMatch({
    from: opts.from,
    strict: opts.strict,
    shouldThrow: opts.shouldThrow,
    select: (match) => {
      const params = opts.strict === false ? match.params : match._strictParams;
      return opts.select ? opts.select(params) : params;
    }
  });
}
var init_useParams = __esm(() => {
  init_useMatch();
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/useSearch.jsx
function useSearch(opts) {
  return useMatch({
    from: opts.from,
    strict: opts.strict,
    shouldThrow: opts.shouldThrow,
    select: (match) => {
      const search = match.search;
      return opts.select ? opts.select(search) : search;
    }
  });
}
var init_useSearch = __esm(() => {
  init_useMatch();
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/useNavigate.jsx
function useNavigate(_defaultOpts) {
  const router = useRouter();
  return (options) => {
    return router.navigate({
      ...options,
      from: options.from ?? _defaultOpts?.from
    });
  };
}
var init_useNavigate = __esm(() => {
  init_useRouter();
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/useRouteContext.js
function useRouteContext(opts) {
  return useMatch({
    ...opts,
    select: (match) => opts.select ? opts.select(match.context) : match.context
  });
}
var init_useRouteContext = __esm(() => {
  init_useMatch();
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/route.jsx
function createRoute(options) {
  return new Route(options);
}
function createRootRoute(options) {
  return new RootRoute(options);
}
var Route, RootRoute;
var init_route2 = __esm(() => {
  init_server2();
  init_server2();
  init_esm2();
  init_link2();
  init_useLoaderData();
  init_useLoaderDeps();
  init_useParams();
  init_useSearch();
  init_useNavigate();
  init_useMatch();
  init_useRouteContext();
  Route = class Route extends BaseRoute {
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
        return useNavigate({
          from: this.fullPath
        });
      };
      this.Link = (props) => {
        const _self$ = this;
        return createComponent(Link, mergeProps({
          get from() {
            return _self$.fullPath;
          }
        }, props));
      };
    }
  };
  RootRoute = class RootRoute extends BaseRootRoute {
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
        return useNavigate({
          from: this.fullPath
        });
      };
      this.Link = (props) => {
        const _self$2 = this;
        return createComponent(Link, mergeProps({
          get from() {
            return _self$2.fullPath;
          }
        }, props));
      };
    }
  };
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/fileRoute.js
function createFileRoute(path) {
  return (options) => {
    const route = createRoute(options);
    route.isRoot = false;
    return route;
  };
}
var init_fileRoute = __esm(() => {
  init_route2();
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/history.js
var init_history = () => {};

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/CatchBoundary.jsx
function CatchBoundary(props) {
  return createComponent(ErrorBoundary, {
    fallback: (error, reset) => {
      props.onCatch?.(error);
      createEffect(on(props.getResetKey, () => reset(), {
        defer: true
      }));
      if (false) {}
      return createComponent(Suspense, {
        get children() {
          return createComponent(Dynamic, {
            get component() {
              return props.errorComponent ?? ErrorComponent;
            },
            error,
            reset
          });
        }
      });
    },
    get children() {
      return props.children;
    }
  });
}
function ErrorComponent({
  error
}) {
  const [show, setShow] = createSignal(false);
  return ssr(_tmpl$2, ssrHydrationKey(), ssrStyleProperty("padding:", ".5rem") + ssrStyleProperty(";max-width:", "100%"), ssrStyleProperty("display:", "flex") + ssrStyleProperty(";align-items:", "center") + ssrStyleProperty(";gap:", ".5rem"), ssrStyleProperty("font-size:", "1rem"), ssrStyleProperty("appearance:", "none") + ssrStyleProperty(";font-size:", ".6em") + ssrStyleProperty(";border:", "1px solid currentColor") + ssrStyleProperty(";padding:", ".1rem .2rem") + ssrStyleProperty(";font-weight:", "bold") + ssrStyleProperty(";border-radius:", ".25rem"), show() ? "Hide Error" : "Show Error", ssrStyleProperty("height:", ".25rem"), show() ? ssr(_tmpl$22, ssrHydrationKey(), ssrStyleProperty("font-size:", ".7em") + ssrStyleProperty(";border:", "1px solid red") + ssrStyleProperty(";border-radius:", ".25rem") + ssrStyleProperty(";padding:", ".3rem") + ssrStyleProperty(";color:", "red") + ssrStyleProperty(";overflow:", "auto"), error.message ? ssr(_tmpl$3, ssrHydrationKey(), escape2(error.message)) : escape2(null)) : escape2(null));
}
var _tmpl$2, _tmpl$22, _tmpl$3;
var init_CatchBoundary = __esm(() => {
  init_server2();
  init_server2();
  init_server2();
  init_server2();
  init_server2();
  init_server();
  init_server2();
  _tmpl$2 = ["<div", ' style="', '"><div style="', '"><strong style="', '">Something went wrong!</strong><button style="', '">', '</button></div><div style="', '"></div><!--$-->', "<!--/--></div>"];
  _tmpl$22 = ["<div", '><pre style="', '">', "</pre></div>"];
  _tmpl$3 = ["<code", ">", "</code>"];
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/not-found.jsx
function getNotFound(error) {
  if (isNotFound(error)) {
    return error;
  }
  if (isNotFound(error?.cause)) {
    return error.cause;
  }
  return;
}
function CatchNotFound(props) {
  const router = useRouter();
  const pathname = createMemo(() => router.stores.location.get().pathname);
  const status = createMemo(() => router.stores.status.get());
  return createComponent(CatchBoundary, {
    getResetKey: () => `not-found-${pathname()}-${status()}`,
    onCatch: (error) => {
      const notFoundError = getNotFound(error);
      if (notFoundError) {
        props.onCatch?.(notFoundError);
      } else {
        throw error;
      }
    },
    errorComponent: ({
      error
    }) => {
      const notFoundError = getNotFound(error);
      if (notFoundError) {
        return props.fallback?.(notFoundError);
      } else {
        throw error;
      }
    },
    get children() {
      return props.children;
    }
  });
}
function DefaultGlobalNotFound() {
  return ssr(_tmpl$4, ssrHydrationKey());
}
var _tmpl$4;
var init_not_found2 = __esm(() => {
  init_server2();
  init_server2();
  init_server2();
  init_esm2();
  init_server();
  init_CatchBoundary();
  init_useRouter();
  _tmpl$4 = ["<p", ">Not Found</p>"];
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/SafeFragment.jsx
function SafeFragment(props) {
  return props.children;
}

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/renderRouteNotFound.jsx
function renderRouteNotFound(router, route, data) {
  if (false) {}
  if (!route.options.notFoundComponent) {
    if (router.options.defaultNotFoundComponent) {
      return createComponent(router.options.defaultNotFoundComponent, data);
    }
    return createComponent(DefaultGlobalNotFound, {});
  }
  return createComponent(route.options.notFoundComponent, data);
}
var init_renderRouteNotFound = __esm(() => {
  init_server2();
  init_not_found2();
});

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/scroll-restoration-inline.js
var scroll_restoration_inline_default = 'function(a,f){let l;try{l=JSON.parse(sessionStorage.getItem(a)||"{}")}catch{return}const n=l?.[f||history.state?.__TSR_key];let c=!1;for(const t in n){const e=n[t],o=e?.scrollX,s=e?.scrollY;if(Number.isFinite(o)&&Number.isFinite(s)){if(t==="window")scrollTo(o,s),c=!0;else if(t)try{const r=document.querySelector(t);r&&(r.scrollLeft=o,r.scrollTop=s)}catch{}}}if(c)return;const i=location.hash.slice(1);if(i){const t=history.state?.__hashScrollIntoViewOptions??!0;if(t){const e=document.getElementById(i);e&&e.scrollIntoView(t)}return}scrollTo(0,0)}';
var init_scroll_restoration_inline = () => {};

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/scroll-restoration-script/server.js
function getScrollRestorationScript(key) {
  if (key === undefined)
    return defaultInlineScrollRestorationScript;
  return `(${scroll_restoration_inline_default})(${escapeHtml(JSON.stringify(storageKey))},${escapeHtml(JSON.stringify(key))})`;
}
function getScrollRestorationScriptForRouter(router) {
  if (typeof router.options.scrollRestoration === "function" && !router.options.scrollRestoration({ location: router.latestLocation }))
    return null;
  const getKey = router.options.getScrollRestorationKey;
  if (!getKey)
    return defaultInlineScrollRestorationScript;
  const location = router.latestLocation;
  const userKey = getKey(location);
  if (userKey === defaultGetScrollRestorationKey(location))
    return defaultInlineScrollRestorationScript;
  return getScrollRestorationScript(userKey);
}
var defaultInlineScrollRestorationScript;
var init_server4 = __esm(() => {
  init_scroll_restoration_inline();
  init_scroll_restoration();
  init_utils();
  defaultInlineScrollRestorationScript = `(${scroll_restoration_inline_default})(${escapeHtml(JSON.stringify(storageKey))})`;
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/ScriptOnce.jsx
function ScriptOnce({
  children
}) {
  const router = useRouter();
  if (!(isServer ?? router.isServer)) {
    return null;
  }
  return ssr(_tmpl$5, ssrHydrationKey() + ssrAttribute("nonce", escape2(router.options.ssr?.nonce, true), false), children + ";document.currentScript.remove()");
}
var _tmpl$5;
var init_ScriptOnce = __esm(() => {
  init_server2();
  init_server2();
  init_server2();
  init_server2();
  init_server3();
  init_useRouter();
  _tmpl$5 = ["<script", ' class="$tsr">', "</script>"];
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/scroll-restoration.jsx
function ScrollRestoration() {
  const router = useRouter();
  const script = getScrollRestorationScriptForRouter(router);
  if (!script) {
    return null;
  }
  return createComponent(ScriptOnce, {
    children: script
  });
}
var init_scroll_restoration2 = __esm(() => {
  init_server2();
  init_server4();
  init_useRouter();
  init_ScriptOnce();
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/Match.jsx
var renderScrollRestoration, Match2 = (props) => {
  const router = useRouter();
  const currentMatch = createMemo(() => router.stores.byRoute.get(props.routeId).get());
  const nearestMatch = [() => props.routeId, currentMatch];
  const route = router.routesById[props.routeId];
  const routeOptions = isServer ?? router.isServer ? () => route.options : () => {
    currentMatch();
    return route.options;
  };
  const resolvePendingComponent = () => routeOptions().pendingComponent ?? router.options.defaultPendingComponent;
  const routeErrorComponent = () => routeOptions().errorComponent ?? router.options.defaultErrorComponent;
  const routeNotFoundComponent = () => route.isRoot ? routeOptions().notFoundComponent ?? router.options.notFoundRoute?.options.component : routeOptions().notFoundComponent;
  const resolvedNoSsr = () => currentMatch().ssr === false || currentMatch().ssr === "data-only";
  const shouldSkipSuspenseFallback = () => isServer ?? router.isServer ? resolvedNoSsr() : currentMatch().ssr === "data-only";
  const ShellComponent = route.isRoot ? route.options.shellComponent ?? SafeFragment : SafeFragment;
  const MatchContent = () => createComponent(Show, {
    get when() {
      return currentMatch().status !== "pending";
    },
    get fallback() {
      if (false) {}
      return createComponent(Dynamic, {
        get component() {
          return resolvePendingComponent();
        }
      });
    },
    get children() {
      return createComponent(MatchInner, {});
    }
  });
  return createComponent(ShellComponent, {
    get children() {
      return [createComponent(nearestMatchContext.Provider, {
        value: nearestMatch,
        get children() {
          return createComponent(Suspense, {
            get fallback() {
              if (shouldSkipSuspenseFallback()) {
                return;
              }
              if (false) {}
              return createComponent(Dynamic, {
                get component() {
                  return resolvePendingComponent();
                }
              });
            },
            get children() {
              return createComponent(Dynamic, {
                get component() {
                  return routeErrorComponent() ? CatchBoundary : SafeFragment;
                },
                getResetKey: currentMatch,
                get errorComponent() {
                  return routeErrorComponent();
                },
                onCatch: (error) => {
                  const notFoundError = getNotFound(error);
                  if (notFoundError) {
                    notFoundError.routeId ?? (notFoundError.routeId = currentMatch().routeId);
                    throw notFoundError;
                  }
                  if (false) {}
                  (route.options.onCatch ?? router.options.defaultOnCatch)?.(error);
                },
                get children() {
                  return createComponent(Dynamic, {
                    get component() {
                      return routeNotFoundComponent() ? CatchNotFound : SafeFragment;
                    },
                    fallback: (error) => {
                      const notFoundError = getNotFound(error) ?? error;
                      notFoundError.routeId ?? (notFoundError.routeId = currentMatch().routeId);
                      if (notFoundError.routeId !== currentMatch().routeId) {
                        throw notFoundError;
                      }
                      return createComponent(Dynamic, mergeProps({
                        get component() {
                          return routeNotFoundComponent();
                        }
                      }, notFoundError));
                    },
                    get children() {
                      return createComponent(Switch, {
                        get children() {
                          return [createComponent(Match, {
                            get when() {
                              return resolvedNoSsr();
                            },
                            get children() {
                              return createComponent(ClientOnly, {
                                get fallback() {
                                  if (false) {}
                                  return createComponent(Dynamic, {
                                    get component() {
                                      return resolvePendingComponent();
                                    }
                                  });
                                },
                                get children() {
                                  return createComponent(MatchContent, {});
                                }
                              });
                            }
                          }), createComponent(Match, {
                            get when() {
                              return !resolvedNoSsr();
                            },
                            get children() {
                              return createComponent(MatchContent, {});
                            }
                          })];
                        }
                      });
                    }
                  });
                }
              });
            }
          });
        }
      }), renderScrollRestoration?.(router, route)];
    }
  });
}, MatchInner = () => {
  const router = useRouter();
  const nearestMatch = useContext(nearestMatchContext);
  const match = nearestMatch[1];
  const routeId = nearestMatch[0];
  const route = router.routesById[routeId()];
  const currentMatch = () => match();
  const componentKey = () => {
    const current = currentMatch();
    const remount = route.options.remountDeps ?? router.options.defaultRemountDeps;
    if (!remount) {
      return routeId();
    }
    const deps = remount({
      routeId: routeId(),
      loaderDeps: current.loaderDeps,
      params: current._strictParams,
      search: current._strictSearch
    });
    return JSON.stringify(deps) ?? routeId();
  };
  const out = () => {
    const Comp = route.options.component ?? router.options.defaultComponent;
    if (Comp) {
      return createComponent(Comp, {});
    }
    return createComponent(Outlet, {});
  };
  const keyedOut = () => createComponent(Show, {
    get when() {
      return componentKey();
    },
    keyed: true,
    children: (_key) => out()
  });
  return createComponent(Switch, {
    get children() {
      return [createComponent(Match, {
        get when() {
          return currentMatch().status === "notFound";
        },
        children: (_) => renderRouteNotFound(router, route, currentMatch().error)
      }), createComponent(Match, {
        get when() {
          return currentMatch().status === "error";
        },
        children: (_) => {
          if (isServer ?? router.isServer) {
            const thrown = currentMatch().error;
            const error = thrown instanceof Error ? thrown : new Error(typeof thrown === "string" ? thrown : "Unknown error", {
              cause: thrown
            });
            const RouteErrorComponent = (route.options.errorComponent ?? router.options.defaultErrorComponent) || ErrorComponent;
            return createComponent(RouteErrorComponent, {
              error,
              info: {
                componentStack: ""
              }
            });
          }
          throw currentMatch().error;
        }
      }), createComponent(Match, {
        get when() {
          return currentMatch().status === "success";
        },
        get children() {
          return keyedOut();
        }
      })];
    }
  });
}, Outlet = () => {
  if (false) {}
  const router = useRouter();
  const nearestParentMatch = useContext(nearestMatchContext);
  const parentMatch = nearestParentMatch[1];
  const routeId = nearestParentMatch[0];
  const route = router.routesById[routeId()];
  const childRouteId = () => {
    if (parentMatch()._notFound) {
      return;
    }
    const ids = router.stores.ids.get();
    return ids[ids.indexOf(routeId()) + 1];
  };
  return createComponent(Show, {
    get when() {
      return childRouteId();
    },
    keyed: true,
    get fallback() {
      return memo(() => !!parentMatch()._notFound)() ? renderRouteNotFound(router, route, parentMatch().error) : undefined;
    },
    children: (_routeKey) => {
      return createComponent(Show, {
        get when() {
          return routeId() === rootRouteId;
        },
        get fallback() {
          return createComponent(Match2, {
            get routeId() {
              return childRouteId();
            }
          });
        },
        get children() {
          return createComponent(Suspense, {
            get fallback() {
              if (false) {}
              return createComponent(Dynamic, {
                get component() {
                  return router.options.defaultPendingComponent;
                }
              });
            },
            get children() {
              return createComponent(Match2, {
                get routeId() {
                  return childRouteId();
                }
              });
            }
          });
        }
      });
    }
  });
};
var init_Match = __esm(() => {
  init_server2();
  init_server2();
  init_server2();
  init_server();
  init_esm2();
  init_server3();
  init_server2();
  init_CatchBoundary();
  init_useRouter();
  init_not_found2();
  init_matchContext();
  init_renderRouteNotFound();
  init_scroll_restoration2();
  init_ClientOnly();
  renderScrollRestoration = isServer === false ? undefined : (router, route) => (isServer ?? router.isServer) && route.parentRoute?.id === rootRouteId && router.options.scrollRestoration ? createComponent(ScrollRestoration, {}) : null;
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/routerStores.js
function createSolidMutableStore(initialValue) {
  const [signal, setSignal] = createSignal(initialValue);
  return { get: signal, set: setSignal };
}
function createSolidReadonlyStore(read) {
  return { get: createRoot(() => createMemo(read)) };
}
var getStoreFactory = (opts) => {
  if (isServer ?? opts.isServer) {
    return {
      createMutableStore: createNonReactiveMutableStore,
      createReadonlyStore: createNonReactiveReadonlyStore,
      batch: (fn) => fn()
    };
  }
  return {
    createMutableStore: createSolidMutableStore,
    createReadonlyStore: createSolidReadonlyStore,
    batch
  };
};
var init_routerStores = __esm(() => {
  init_server();
  init_esm2();
  init_server3();
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/router.js
var createRouter = (options) => {
  return new Router(options);
}, Router;
var init_router2 = __esm(() => {
  init_esm2();
  init_routerStores();
  Router = class Router extends RouterCore {
    constructor(options) {
      super(options, getStoreFactory);
    }
  };
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/Transitioner.jsx
function getResolvedLocation(router) {
  const resolvedLocation = router.stores.resolvedLocation.get();
  if (resolvedLocation?.href === router.latestLocation.href && resolvedLocation.state.__TSR_key === router.latestLocation.state.__TSR_key) {
    return resolvedLocation;
  }
  return;
}
function Transitioner() {
  const router = useRouter();
  if (isServer ?? router.isServer) {
    return null;
  }
  let settleCurrent;
  router.startTransition = (fn) => {
    settleCurrent?.(false);
    return new Promise((resolve, reject) => {
      const settle = (rendered) => {
        if (settleCurrent !== settle) {
          return;
        }
        settleCurrent = undefined;
        resolve(rendered);
      };
      const fail = (cause) => {
        if (settleCurrent !== settle) {
          return;
        }
        settleCurrent = undefined;
        reject(cause);
      };
      settleCurrent = settle;
      startTransition(() => {
        if (settleCurrent === settle) {
          try {
            fn();
          } catch (cause) {
            fail(cause);
          }
        }
      }).then(() => settle(true), fail);
    });
  };
  onCleanup(() => {
    settleCurrent?.(false);
  });
  onMount(() => {
    onCleanup(router.history.subscribe(router.load));
    const nextLocation = router.buildLocation({
      to: router.latestLocation.pathname,
      search: true,
      params: true,
      hash: true,
      state: true,
      _includeValidateSearch: true
    });
    if (trimPathRight(router.latestLocation.publicHref) !== trimPathRight(nextLocation.publicHref)) {
      router.commitLocation({
        ...nextLocation,
        replace: true,
        ignoreBlocker: true
      });
      return;
    }
    if (!getResolvedLocation(router) && !router._tx) {
      router.load().catch(console.error);
    }
  });
  return null;
}
function Rendered() {
  const router = useRouter();
  onMount(() => {
    const resolvedLocation = getResolvedLocation(router);
    if (resolvedLocation) {
      router.emit({
        type: "onRendered",
        ...getLocationChangeInfo(resolvedLocation, resolvedLocation)
      });
    }
  });
  return null;
}
var init_Transitioner = __esm(() => {
  init_server();
  init_esm2();
  init_server3();
  init_useRouter();
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/Matches.jsx
function Matches() {
  const router = useRouter();
  const ResolvedSuspense = (isServer ?? router.isServer) || typeof document !== "undefined" && router.ssr ? SafeFragment : Suspense;
  const rootRoute = () => router.routesById[rootRouteId];
  const PendingComponent = rootRoute().options.pendingComponent ?? router.options.defaultPendingComponent;
  const OptionalWrapper = router.options.InnerWrap || SafeFragment;
  return createComponent(OptionalWrapper, {
    get children() {
      return createComponent(ResolvedSuspense, {
        get fallback() {
          return PendingComponent ? (() => {
            if (false) {}
            return createComponent(PendingComponent, {});
          })() : null;
        },
        get children() {
          return [createComponent(Transitioner, {}), createComponent(MatchesInner, {}), createComponent(Rendered, {})];
        }
      });
    }
  });
}
function MatchesInner() {
  const router = useRouter();
  const routeId = () => router.stores.ids.get()[0];
  const match = () => routeId() ? router.stores.byRoute.get(routeId())?.get() : undefined;
  const nearestMatch = [routeId, match];
  const matchComponent = () => {
    return createComponent(Show, {
      get when() {
        return routeId();
      },
      get children() {
        return createComponent(Match2, {
          get routeId() {
            return routeId();
          }
        });
      }
    });
  };
  return createComponent(nearestMatchContext.Provider, {
    value: nearestMatch,
    get children() {
      return router.options.disableGlobalCatchBoundary ? matchComponent() : createComponent(CatchBoundary, {
        getResetKey: match,
        errorComponent: ErrorComponent,
        get onCatch() {
          return;
        },
        get children() {
          return matchComponent();
        }
      });
    }
  });
}
var init_Matches = __esm(() => {
  init_server2();
  init_server();
  init_esm2();
  init_server3();
  init_CatchBoundary();
  init_useRouter();
  init_Transitioner();
  init_matchContext();
  init_Match();
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/RouterProvider.jsx
function RouterContextProvider({
  router,
  children,
  ...rest
}) {
  router.update({
    ...router.options,
    ...rest,
    context: {
      ...router.options.context,
      ...rest.context
    }
  });
  const OptionalWrapper = router.options.Wrap || SafeFragment;
  return createComponent(OptionalWrapper, {
    get children() {
      return createComponent(routerContext.Provider, {
        value: router,
        get children() {
          return children();
        }
      });
    }
  });
}
function RouterProvider({
  router,
  ...rest
}) {
  return createComponent(RouterContextProvider, mergeProps({
    router
  }, rest, {
    children: () => createComponent(Matches, {})
  }));
}
var init_RouterProvider = __esm(() => {
  init_server2();
  init_server2();
  init_routerContext();
  init_Matches();
});

// examples/tanstack-start-solid/node_modules/@solidjs/meta/dist/index.jsx
function useHead(tagDesc) {
  const c = useContext(MetaContext);
  if (!c)
    throw new Error("<MetaProvider /> should be in the tree");
  createRenderEffect(() => {
    const index = c.addTag(tagDesc);
    onCleanup(() => c.removeTag(tagDesc, index));
  });
}
var MetaContext, metaTagProperties, MetaTag = (tag, props, setting) => {
  useHead({
    tag,
    props,
    setting,
    id: createUniqueId(),
    get name() {
      return props.name || props.property;
    }
  });
  return null;
}, Title = (props) => MetaTag("title", props, {
  escape: true,
  close: true
}), Style = (props) => MetaTag("style", props, {
  close: true
}), Meta = (props) => MetaTag("meta", props), Link2 = (props) => MetaTag("link", props);
var init_dist2 = __esm(() => {
  init_server();
  MetaContext = createContext();
  metaTagProperties = ["name", "http-equiv", "content", "charset", "media"].concat(["property"]);
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/Asset.jsx
function Asset(asset) {
  const {
    tag,
    attrs,
    children
  } = asset;
  switch (tag) {
    case "title":
      return createComponent(Title, mergeProps(attrs, {
        children
      }));
    case "meta":
      return createComponent(Meta, attrs);
    case "link":
      return createComponent(Link2, attrs);
    case "style":
      if (asset.inlineCss && (process.env.TSS_INLINE_CSS_ENABLED === "true" || process.env.TSS_INLINE_CSS_ENABLED === undefined && isServer)) {
        return createComponent(InlineCssStyle, {
          attrs,
          children
        });
      }
      return createComponent(Style, mergeProps(attrs, {
        children
      }));
    case "script":
      return createComponent(Script, {
        attrs,
        children
      });
    default:
      return null;
  }
}
function InlineCssStyle({
  attrs,
  children
}) {
  const isInlineCssPlaceholder = children === undefined;
  const html = isInlineCssPlaceholder ? typeof document === "undefined" ? "" : document.querySelector(`style[${INLINE_CSS_HYDRATION_ATTR}]`)?.textContent ?? "" : children ?? "";
  return createComponent(Style, mergeProps(attrs, {
    [INLINE_CSS_HYDRATION_ATTR]: ""
  }, {
    children: html
  }));
}
function Script({
  attrs,
  children
}) {
  const router = useRouter();
  const dataScript = typeof attrs?.type === "string" && attrs.type !== "" && attrs.type !== "text/javascript" && attrs.type !== "module";
  onMount(() => {
    if (dataScript)
      return;
    if (attrs?.src) {
      const normSrc = (() => {
        try {
          const base = document.baseURI || window.location.href;
          return new URL(attrs.src, base).href;
        } catch {
          return attrs.src;
        }
      })();
      const existingScript = Array.from(document.querySelectorAll("script[src]")).find((el) => el.src === normSrc);
      if (existingScript) {
        return;
      }
      const script = document.createElement("script");
      for (const [key, value] of Object.entries(attrs)) {
        if (value !== undefined && value !== false) {
          script.setAttribute(key, typeof value === "boolean" ? "" : String(value));
        }
      }
      document.head.appendChild(script);
      onCleanup(() => {
        if (script.parentNode) {
          script.parentNode.removeChild(script);
        }
      });
    } else if (typeof children === "string") {
      const typeAttr = typeof attrs?.type === "string" ? attrs.type : "text/javascript";
      const nonceAttr = typeof attrs?.nonce === "string" ? attrs.nonce : undefined;
      const existingScript = Array.from(document.querySelectorAll("script:not([src])")).find((el) => {
        if (!(el instanceof HTMLScriptElement))
          return false;
        const sType = el.getAttribute("type") ?? "text/javascript";
        const sNonce = el.getAttribute("nonce") ?? undefined;
        return el.textContent === children && sType === typeAttr && sNonce === nonceAttr;
      });
      if (existingScript) {
        return;
      }
      const script = document.createElement("script");
      script.textContent = children;
      if (attrs) {
        for (const [key, value] of Object.entries(attrs)) {
          if (value !== undefined && value !== false) {
            script.setAttribute(key, typeof value === "boolean" ? "" : String(value));
          }
        }
      }
      document.head.appendChild(script);
      onCleanup(() => {
        if (script.parentNode) {
          script.parentNode.removeChild(script);
        }
      });
    }
  });
  if (!(isServer ?? router.isServer)) {
    if (dataScript && typeof children === "string") {
      return ssrElement("script", mergeProps(attrs, {
        innerHTML: children
      }), undefined, true);
    }
    return null;
  }
  if (attrs?.src && typeof attrs.src === "string") {
    return ssrElement("script", attrs, undefined, true);
  }
  if (typeof children === "string") {
    return ssrElement("script", mergeProps(attrs, {
      innerHTML: children
    }), undefined, true);
  }
  return null;
}
var INLINE_CSS_HYDRATION_ATTR = "data-tsr-inline-css";
var init_Asset = __esm(() => {
  init_server2();
  init_server2();
  init_server2();
  init_dist2();
  init_server();
  init_server3();
  init_useRouter();
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/Scripts.jsx
var Scripts = () => {
  const router = useRouter();
  const nonce = router.options.ssr?.nonce;
  const scripts = createMemo((previous) => {
    const next = composeSsrBodyScripts(getSsrBodyScriptParts(router.stores.matches.get(), router.ssr?.manifest, nonce));
    return previous ? replaceEqualDeep(previous, next) : next;
  });
  const initialHydrationScripts = (isServer ?? router.isServer) && router.serverSsr ? router.serverSsr.takeInitialHydrationScriptTags() : undefined;
  const tags = () => initialHydrationScripts ? composeSsrBodyScripts([scripts(), []], initialHydrationScripts) : scripts();
  return createComponent(For, {
    get each() {
      return tags();
    },
    children: (asset) => createComponent(Asset, asset)
  });
};
var init_Scripts = __esm(() => {
  init_server2();
  init_server();
  init_esm2();
  init_server3();
  init_Asset();
  init_useRouter();
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/index.jsx
var init_source = __esm(() => {
  init_fileRoute();
  init_history();
  init_Match();
  init_route2();
  init_router2();
  init_RouterProvider();
  init_Scripts();
});

// examples/tanstack-start-solid/node_modules/cookie-es/dist/index.mjs
function parseSetCookie(str, options) {
  const len = str.length;
  let _endIdx = len;
  let eqIdx = -1;
  for (let i = 0;i < len; i++) {
    const c = str.charCodeAt(i);
    if (c === 59) {
      _endIdx = i;
      break;
    }
    if (c === 61 && eqIdx === -1)
      eqIdx = i;
  }
  if (eqIdx >= _endIdx)
    eqIdx = -1;
  const name = eqIdx === -1 ? "" : _trim(str, 0, eqIdx);
  if (name && name in _nullProto)
    return;
  let value = eqIdx === -1 ? _trim(str, 0, _endIdx) : _trim(str, eqIdx + 1, _endIdx);
  if (!name && !value)
    return;
  if (name.length + value.length > 4096)
    return;
  if (options?.decode !== false)
    value = _decode(value, options?.decode);
  const setCookie = {
    name,
    value
  };
  let index = _endIdx + 1;
  while (index < len) {
    let endIdx = len;
    let attrEqIdx = -1;
    for (let i = index;i < len; i++) {
      const c = str.charCodeAt(i);
      if (c === 59) {
        endIdx = i;
        break;
      }
      if (c === 61 && attrEqIdx === -1)
        attrEqIdx = i;
    }
    if (attrEqIdx >= endIdx)
      attrEqIdx = -1;
    const attr = attrEqIdx === -1 ? _trim(str, index, endIdx) : _trim(str, index, attrEqIdx);
    const val = attrEqIdx === -1 ? undefined : _trim(str, attrEqIdx + 1, endIdx);
    if (val === undefined || val.length <= 1024)
      switch (attr.toLowerCase()) {
        case "httponly":
          setCookie.httpOnly = true;
          break;
        case "secure":
          setCookie.secure = true;
          break;
        case "partitioned":
          setCookie.partitioned = true;
          break;
        case "domain":
          if (val)
            setCookie.domain = (val.charCodeAt(0) === 46 ? val.slice(1) : val).toLowerCase();
          break;
        case "path":
          setCookie.path = val;
          break;
        case "max-age":
          if (val && maxAgeRegExp.test(val))
            setCookie.maxAge = Math.min(Number(val), COOKIE_MAX_AGE_LIMIT);
          break;
        case "expires": {
          if (!val)
            break;
          const date = new Date(val);
          if (Number.isFinite(date.valueOf())) {
            const maxDate = new Date(Date.now() + COOKIE_MAX_AGE_LIMIT * 1000);
            setCookie.expires = date > maxDate ? maxDate : date;
          }
          break;
        }
        case "priority": {
          if (!val)
            break;
          const priority = val.toLowerCase();
          if (priority === "low" || priority === "medium" || priority === "high")
            setCookie.priority = priority;
          break;
        }
        case "samesite": {
          if (!val)
            break;
          const sameSite = val.toLowerCase();
          if (sameSite === "lax" || sameSite === "strict" || sameSite === "none")
            setCookie.sameSite = sameSite;
          else
            setCookie.sameSite = "lax";
          break;
        }
        default: {
          const attrLower = attr.toLowerCase();
          if (attrLower && !(attrLower in _nullProto))
            setCookie[attrLower] = val;
        }
      }
    index = endIdx + 1;
  }
  return setCookie;
}
function _trim(str, start, end) {
  if (start === end)
    return "";
  let s = start;
  let e = end;
  while (s < e && (str.charCodeAt(s) === 32 || str.charCodeAt(s) === 9))
    s++;
  while (e > s && (str.charCodeAt(e - 1) === 32 || str.charCodeAt(e - 1) === 9))
    e--;
  return str.slice(s, e);
}
function _decode(value, decode) {
  if (!decode && !value.includes("%"))
    return value;
  try {
    return (decode || decodeURIComponent)(value);
  } catch {
    return value;
  }
}
function splitSetCookieString(cookiesString) {
  if (Array.isArray(cookiesString))
    return cookiesString.flatMap((c) => splitSetCookieString(c));
  if (typeof cookiesString !== "string")
    return [];
  const cookiesStrings = [];
  let pos = 0;
  let start;
  let ch;
  let lastComma;
  let nextStart;
  let cookiesSeparatorFound;
  const skipWhitespace = () => {
    while (pos < cookiesString.length && /\s/.test(cookiesString.charAt(pos)))
      pos += 1;
    return pos < cookiesString.length;
  };
  const notSpecialChar = () => {
    ch = cookiesString.charAt(pos);
    return ch !== "=" && ch !== ";" && ch !== ",";
  };
  while (pos < cookiesString.length) {
    start = pos;
    cookiesSeparatorFound = false;
    while (skipWhitespace()) {
      ch = cookiesString.charAt(pos);
      if (ch === ",") {
        lastComma = pos;
        pos += 1;
        skipWhitespace();
        nextStart = pos;
        while (pos < cookiesString.length && notSpecialChar())
          pos += 1;
        if (pos < cookiesString.length && cookiesString.charAt(pos) === "=") {
          cookiesSeparatorFound = true;
          pos = nextStart;
          cookiesStrings.push(cookiesString.slice(start, lastComma));
          start = pos;
        } else
          pos = lastComma + 1;
      } else
        pos += 1;
    }
    if (!cookiesSeparatorFound || pos >= cookiesString.length)
      cookiesStrings.push(cookiesString.slice(start));
  }
  return cookiesStrings;
}
var COOKIE_MAX_AGE_LIMIT = 34560000, maxAgeRegExp, _nullProto;
var init_dist3 = __esm(() => {
  maxAgeRegExp = /^-?\d+$/;
  _nullProto = /* @__PURE__ */ Object.getPrototypeOf({});
});

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/headers.js
function toHeadersInstance(init) {
  if (init instanceof Headers)
    return init;
  else if (Array.isArray(init))
    return new Headers(init);
  else if (typeof init === "object")
    return new Headers(init);
  else
    return null;
}
function mergeHeaders(...headers) {
  return headers.reduce((acc, header) => {
    const headersInstance = toHeadersInstance(header);
    if (!headersInstance)
      return acc;
    for (const [key, value] of headersInstance.entries())
      if (key === "set-cookie")
        splitSetCookieString(value).forEach((cookie) => acc.append("set-cookie", cookie));
      else
        acc.set(key, value);
    return acc;
  }, new Headers);
}
var init_headers = __esm(() => {
  init_dist3();
});

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/serializer/ShallowErrorPlugin.js
var ShallowErrorPlugin;
var init_ShallowErrorPlugin = __esm(() => {
  init_dist();
  ShallowErrorPlugin = /* @__PURE__ */ createPlugin({
    tag: "$TSR/Error",
    test(value) {
      return value instanceof Error;
    },
    parse: {
      sync(value, ctx) {
        return { message: ctx.parse(value.message) };
      },
      async async(value, ctx) {
        return { message: await ctx.parse(value.message) };
      },
      stream(value, ctx) {
        return { message: ctx.parse(value.message) };
      }
    },
    serialize(node, ctx) {
      return "new Error(" + ctx.serialize(node.message) + ")";
    },
    deserialize(node, ctx) {
      return new Error(ctx.deserialize(node.message));
    }
  });
});

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/serializer/rawStreamCodec.js
function toBase64(bytes) {
  const chunks = [];
  for (let i = 0;i < bytes.length; i += 32768)
    chunks.push(String.fromCharCode.apply(null, bytes.subarray(i, i + 32768)));
  return btoa(chunks.join(""));
}
function fromBase64(value) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0;i < binary.length; i++)
    bytes[i] = binary.charCodeAt(i);
  return bytes;
}
function encodeText(value) {
  try {
    return "t" + textDecoder.decode(value);
  } catch {
    return "b" + toBase64(value);
  }
}
function decodeText(value) {
  const data = value.slice(1);
  return value[0] === "t" ? textEncoder2.encode(data) : fromBase64(data);
}
function pumpEncodedStream(readable, encode, signal) {
  signal?.throwIfAborted();
  const stream = createStream();
  const reader = readable.getReader();
  let active = true;
  const release = () => {
    active = false;
    signal?.removeEventListener("abort", abort);
    reader.releaseLock();
  };
  const stop = (reason) => {
    if (!active)
      return false;
    reader.cancel(reason).catch(() => {});
    release();
    return true;
  };
  const abort = () => {
    if (stop(signal.reason))
      stream.throw(signal.reason);
  };
  signal?.addEventListener("abort", abort);
  (async () => {
    try {
      while (active) {
        const { done, value } = await reader.read();
        if (!active)
          return;
        if (done) {
          release();
          stream.return(undefined);
          return;
        }
        stream.next(encode(value));
      }
    } catch (error) {
      if (stop(error))
        stream.throw(error);
    }
  })();
  return [stream, stop];
}
function fromEncodedStream(source, decode) {
  let unsubscribe;
  let done = false;
  return new ReadableStream({
    start(controller) {
      const dispose = source.on({
        next(value) {
          if (done)
            return;
          try {
            controller.enqueue(decode(value));
          } catch (error) {
            done = true;
            const stop = unsubscribe;
            unsubscribe = undefined;
            stop?.();
            controller.error(error);
          }
        },
        throw(error) {
          if (!done) {
            done = true;
            unsubscribe = undefined;
            controller.error(error);
          }
        },
        return() {
          if (!done) {
            done = true;
            unsubscribe = undefined;
            controller.close();
          }
        }
      });
      if (done)
        dispose();
      else
        unsubscribe = dispose;
    },
    cancel() {
      const dispose = unsubscribe;
      unsubscribe = undefined;
      dispose?.();
    }
  });
}
var textDecoder, textEncoder2;
var init_rawStreamCodec = __esm(() => {
  init_dist();
  textDecoder = /* @__PURE__ */ new TextDecoder("utf-8", {
    fatal: true,
    ignoreBOM: true
  });
  textEncoder2 = /* @__PURE__ */ new TextEncoder;
});

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/serializer/RawStreamJSONPlugin.js
// @__NO_SIDE_EFFECTS__
function createRawStreamJSONPlugin(signal) {
  return /* @__PURE__ */ createPlugin({
    tag: "tss/RawStream",
    test: (value) => value instanceof RawStream,
    parse: { async: async (value, ctx) => {
      const text = await ctx.parse(value.hint === "text");
      const [stream] = pumpEncodedStream(value.stream, value.hint === "text" ? encodeText : toBase64, signal);
      return {
        text,
        stream: await ctx.parse(stream)
      };
    } },
    serialize: undefined,
    deserialize: undefined
  });
}
var RawStreamJSONPlugin, RawStreamJSONDeserializePlugin;
var init_RawStreamJSONPlugin = __esm(() => {
  init_RawStream();
  init_rawStreamCodec();
  init_dist();
  RawStreamJSONPlugin = /* @__PURE__ */ createRawStreamJSONPlugin();
  RawStreamJSONDeserializePlugin = /* @__PURE__ */ createPlugin({
    tag: "tss/RawStream",
    test: () => false,
    parse: {},
    serialize: undefined,
    deserialize(node, ctx) {
      return fromEncodedStream(ctx.deserialize(node.stream), ctx.deserialize(node.text) ? decodeText : fromBase64);
    }
  });
});

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/serializer/seroval-plugins.js
// @__NO_SIDE_EFFECTS__
function createDefaultSerovalPlugins(signal) {
  return [
    ShallowErrorPlugin,
    signal ? /* @__PURE__ */ createRawStreamJSONPlugin(signal) : RawStreamJSONPlugin,
    ReadableStreamPlugin
  ];
}
var defaultSerovalPlugins, defaultSerovalDeserializerPlugins;
var init_seroval_plugins = __esm(() => {
  init_ShallowErrorPlugin();
  init_RawStreamJSONPlugin();
  init_web();
  defaultSerovalPlugins = /* @__PURE__ */ createDefaultSerovalPlugins();
  defaultSerovalDeserializerPlugins = [RawStreamJSONDeserializePlugin, ...defaultSerovalPlugins];
});

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/serializer/RawStreamRPCPlugin.js
// @__NO_SIDE_EFFECTS__
function createRawStreamRPCPlugin(onRawStream) {
  let nextStreamId = 1;
  return /* @__PURE__ */ createPlugin({
    tag: "tss/RawStream",
    test(value) {
      return value instanceof RawStream;
    },
    parse: { stream(value, ctx) {
      const streamId = nextStreamId++;
      onRawStream(streamId, value.stream);
      return { streamId: ctx.parse(streamId) };
    } },
    serialize: undefined,
    deserialize: undefined
  });
}
var init_RawStreamRPCPlugin = __esm(() => {
  init_RawStream();
  init_dist();
});

// forge-start:tanstack-start-manifest:v
var tsrStartManifest = () => ({ "routes": { "__root__": { "preloads": ["/_forge/start/client-4sqp6jx2.js"], "scripts": [{ "attrs": { "type": "module", "src": "/_forge/start/client-4sqp6jx2.js" } }], "css": [] } } });

// examples/tanstack-start-solid/node_modules/@tanstack/start-client-core/dist/esm/constants.js
var TSS_FORMDATA_CONTEXT = "__TSS_CONTEXT", TSS_SERVER_FUNCTION, TSS_SERVER_FUNCTION_FACTORY, X_TSS_SERIALIZED = "x-tss-serialized", X_TSS_RAW_RESPONSE = "x-tss-raw", TSS_CONTENT_TYPE_FRAMED = "application/x-tss-framed", FRAME_TYPE_JSON = 0, FRAME_TYPE_CHUNK = 1, FRAME_TYPE_END = 2, FRAME_TYPE_ERROR = 3, FRAME_HEADER_SIZE = 9, MAX_FRAME_PAYLOAD_SIZE = 16777216, MAX_FRAMED_STREAMS = 1024, TSS_CONTENT_TYPE_FRAMED_VERSIONED;
var init_constants = __esm(() => {
  TSS_SERVER_FUNCTION = Symbol.for("TSS_SERVER_FUNCTION");
  TSS_SERVER_FUNCTION_FACTORY = Symbol.for("TSS_SERVER_FUNCTION_FACTORY");
  TSS_CONTENT_TYPE_FRAMED_VERSIONED = `${TSS_CONTENT_TYPE_FRAMED}; v=1`;
});

// examples/tanstack-start-solid/node_modules/@tanstack/start-storage-context/dist/esm/async-local-storage.js
import { AsyncLocalStorage as AsyncLocalStorage2 } from "async_hooks";
function runWithStartContext(context, fn) {
  return startStorage.run(context, fn);
}
function getStartContext(opts) {
  const context = startStorage.getStore();
  if (!context && opts?.throwIfNotFound !== false)
    throw new Error(`No Start context found in AsyncLocalStorage. Make sure you are using the function within the server runtime.`);
  return context;
}
var GLOBAL_STORAGE_KEY, globalObj2, startStorage;
var init_async_local_storage = __esm(() => {
  GLOBAL_STORAGE_KEY = Symbol.for("tanstack-start:start-storage-context");
  globalObj2 = globalThis;
  if (!globalObj2[GLOBAL_STORAGE_KEY])
    globalObj2[GLOBAL_STORAGE_KEY] = new AsyncLocalStorage2;
  startStorage = globalObj2[GLOBAL_STORAGE_KEY];
});

// examples/tanstack-start-solid/node_modules/@tanstack/start-storage-context/dist/esm/index.js
var init_esm3 = __esm(() => {
  init_async_local_storage();
});

// examples/tanstack-start-solid/node_modules/@tanstack/start-client-core/dist/esm/getStartOptions.js
var getStartOptions = () => getStartContext().startOptions;
var init_getStartOptions = __esm(() => {
  init_esm3();
});

// examples/tanstack-start-solid/node_modules/@tanstack/start-client-core/dist/esm/getStartContextServerOnly.js
var init_getStartContextServerOnly = __esm(() => {
  init_esm3();
});

// examples/tanstack-start-solid/node_modules/@tanstack/start-client-core/dist/esm/safeObjectMerge.js
function isSafeKey(key) {
  return key !== "__proto__" && key !== "constructor" && key !== "prototype";
}
function safeObjectMerge(target, source) {
  const result = Object.create(null);
  if (target) {
    const keys = Object.keys(target);
    for (let i = 0;i < keys.length; i++) {
      const key = keys[i];
      if (isSafeKey(key))
        result[key] = target[key];
    }
  }
  if (source && typeof source === "object") {
    const keys = Object.keys(source);
    for (let i = 0;i < keys.length; i++) {
      const key = keys[i];
      if (isSafeKey(key))
        result[key] = source[key];
    }
  }
  return result;
}
function createNullProtoObject(source) {
  return source ? safeObjectMerge(source, undefined) : Object.create(null);
}
var init_safeObjectMerge = () => {};

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/serializer/makeSerovalPlugin.js
// @__NO_SIDE_EFFECTS__
function makeSerovalPlugin2(serializationAdapter) {
  return /* @__PURE__ */ createPlugin({
    tag: "$TSR/t/" + serializationAdapter.key,
    test: serializationAdapter.test,
    parse: {
      sync(value, ctx) {
        return { v: ctx.parse(serializationAdapter.toSerializable(value)) };
      },
      async async(value, ctx) {
        return { v: await ctx.parse(serializationAdapter.toSerializable(value)) };
      },
      stream(value, ctx) {
        return { v: ctx.parse(serializationAdapter.toSerializable(value)) };
      }
    },
    serialize: undefined,
    deserialize(node, ctx) {
      return serializationAdapter.fromSerializable(ctx.deserialize(node.v));
    }
  });
}
var init_makeSerovalPlugin = __esm(() => {
  init_dist();
});

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/client.js
var init_client = __esm(() => {
  init_headers();
  init_makeSerovalPlugin();
});

// examples/tanstack-start-solid/node_modules/@tanstack/start-client-core/dist/esm/createServerFn.js
function mergeOptionalSendContext(target, source) {
  return target === undefined && source === undefined ? undefined : safeObjectMerge(target, source);
}
function mergeOptionalHeaders(target, source) {
  return target || source ? mergeHeaders(target, source) : undefined;
}
async function executeMiddleware(middlewares, env, opts) {
  const flattenedMiddlewares = flattenMiddlewares((getStartOptions()?.functionMiddleware || []).concat(middlewares), undefined, env === "server" ? new Set(getStartContext({ throwIfNotFound: false })?.executedRequestMiddlewares) : undefined);
  let index = 0;
  const callNextMiddleware = async (callerCtx, userCtx) => {
    let ctx = callerCtx;
    if (userCtx !== undefined) {
      ctx = {
        ...callerCtx,
        ...userCtx
      };
      ctx.context = safeObjectMerge(callerCtx.context, userCtx.context);
      ctx.sendContext = mergeOptionalSendContext(callerCtx.sendContext, userCtx.sendContext);
      ctx.headers = mergeOptionalHeaders(callerCtx.headers, userCtx.headers);
      ctx._callSiteFetch = callerCtx._callSiteFetch;
      ctx.fetch = callerCtx._callSiteFetch ?? userCtx.fetch ?? callerCtx.fetch;
      ctx.result = userCtx.result !== undefined ? userCtx.result : userCtx instanceof Response ? userCtx : callerCtx.result;
    }
    let result = ctx;
    while (index < flattenedMiddlewares.length) {
      const options = flattenedMiddlewares[index++].options;
      const validator = options.validator;
      if (validator && env === "server")
        ctx.data = await execValidator(validator, ctx.data);
      const middlewareFn = env === "client" ? options.client : options.server;
      if (middlewareFn) {
        result = await middlewareFn({
          ...ctx,
          next: (nextCtx = {}) => callNextMiddleware(ctx, nextCtx)
        });
        if (result instanceof Response) {
          if (isRedirect(result))
            throw result;
          result = {
            ...ctx,
            result
          };
        } else if (!result)
          throw new Error("User middleware returned undefined. You must call next() or return a result in your middlewares.");
        break;
      }
    }
    if ("error" in result)
      throw result.error;
    return result;
  };
  const initialCtx = {
    ...opts,
    headers: opts.headers || (env === "client" ? {} : undefined),
    sendContext: opts.sendContext,
    context: opts.context || createNullProtoObject(),
    _callSiteFetch: opts.fetch
  };
  if (initialCtx.sendContext !== undefined)
    initialCtx.sendContext ||= {};
  try {
    return await callNextMiddleware(initialCtx);
  } catch (error) {
    return {
      ...initialCtx,
      error
    };
  }
}
function flattenMiddlewares(middlewares, maxDepth = 100, seen = /* @__PURE__ */ new Set) {
  const flattened = [];
  const recurse = (middleware, depth) => {
    if (depth > maxDepth)
      throw new Error(`Middleware nesting depth exceeded maximum of ${maxDepth}. Check for circular references.`);
    middleware.forEach((m) => {
      if (m.options.middleware)
        recurse(m.options.middleware, depth + 1);
      if (!seen.has(m)) {
        seen.add(m);
        flattened.push(m);
      }
    });
  };
  recurse(middlewares, 0);
  return flattened;
}
async function execValidator(validator, input) {
  if (validator == null)
    return {};
  if ("~standard" in validator) {
    const result = await validator["~standard"].validate(input);
    if (result.issues)
      throw new Error(JSON.stringify(result.issues, undefined, 2));
    return result.value;
  }
  if ("parse" in validator)
    return validator.parse(input);
  if (typeof validator === "function")
    return validator(input);
  throw new Error("Invalid validator type!");
}
function serverFnBaseToMiddleware(options) {
  return {
    "~types": undefined,
    options: {
      validator: options.validator,
      client: async ({ next, sendContext, fetch, ...ctx }) => {
        const payload = {
          ...ctx,
          context: sendContext,
          fetch
        };
        return next(await options.extractedFn?.(payload));
      },
      server: isServer ?? typeof window === "undefined" ? async ({ next: _next, ...ctx }) => {
        const result = await options.serverFn?.(ctx);
        return {
          ...ctx,
          result
        };
      } : undefined
    }
  };
}
var createServerFn = (options, __opts) => {
  const resolvedOptions = __opts || options || {};
  if (typeof resolvedOptions.method === "undefined")
    resolvedOptions.method = "GET";
  const res = {
    options: resolvedOptions,
    middleware: (middleware) => {
      const newMiddleware = [...resolvedOptions.middleware || []];
      middleware.forEach((item) => {
        if (TSS_SERVER_FUNCTION_FACTORY in item) {
          if (item.options.middleware)
            newMiddleware.push(...item.options.middleware);
        } else
          newMiddleware.push(item);
      });
      const res = createServerFn(undefined, {
        ...resolvedOptions,
        middleware: newMiddleware
      });
      res[TSS_SERVER_FUNCTION_FACTORY] = true;
      return res;
    },
    validator: (validator) => {
      return createServerFn(undefined, {
        ...resolvedOptions,
        validator
      });
    },
    handler: (...args) => {
      const [extractedFn, serverFn] = args;
      const newOptions = {
        ...resolvedOptions,
        extractedFn,
        serverFn
      };
      const resolvedMiddleware = [...newOptions.middleware || [], serverFnBaseToMiddleware(newOptions)];
      extractedFn.method = resolvedOptions.method;
      return Object.assign(async (opts) => {
        const result = await executeMiddleware(resolvedMiddleware, "client", {
          ...extractedFn,
          ...newOptions,
          data: opts?.data,
          headers: opts?.headers,
          signal: opts?.signal,
          fetch: opts?.fetch,
          context: createNullProtoObject()
        });
        if ("error" in result)
          throw parseRedirect(result.error) ?? result.error;
        return result.result;
      }, {
        ...extractedFn,
        method: resolvedOptions.method,
        __executeServer: isServer ?? typeof window === "undefined" ? async (opts) => {
          const startContext = getStartContext();
          const serverContextAfterGlobalMiddlewares = startContext.contextAfterGlobalMiddlewares;
          const ctx = {
            ...extractedFn,
            data: opts.data,
            method: opts.method ?? resolvedOptions.method,
            serverFnMeta: extractedFn.serverFnMeta,
            context: safeObjectMerge(opts.context, serverContextAfterGlobalMiddlewares),
            request: startContext.request
          };
          const result = await executeMiddleware(resolvedMiddleware, "server", ctx);
          if ("error" in result)
            return { error: result.error };
          return result.sendContext === undefined ? { result: result.result } : {
            result: result.result,
            context: result.sendContext
          };
        } : undefined
      });
    }
  };
  const fun = (options) => {
    return createServerFn(undefined, {
      ...resolvedOptions,
      ...options
    });
  };
  return Object.assign(fun, res);
};
var init_createServerFn = __esm(() => {
  init_constants();
  init_getStartOptions();
  init_getStartContextServerOnly();
  init_safeObjectMerge();
  init_client();
  init_esm2();
  init_server3();
});

// examples/tanstack-start-solid/node_modules/@tanstack/start-client-core/dist/esm/createMiddleware.js
var createMiddleware = (options, __opts) => {
  const resolvedOptions = {
    type: "request",
    ...__opts || options
  };
  return {
    options: resolvedOptions,
    middleware: (middleware) => {
      return createMiddleware({}, Object.assign(resolvedOptions, { middleware }));
    },
    validator: (validator) => {
      return createMiddleware({}, Object.assign(resolvedOptions, { validator }));
    },
    client: (client) => {
      return createMiddleware({}, Object.assign(resolvedOptions, { client }));
    },
    server: (server) => {
      return createMiddleware({}, Object.assign(resolvedOptions, { server }));
    }
  };
};
var init_createMiddleware = () => {};

// examples/tanstack-start-solid/node_modules/@tanstack/start-fn-stubs/dist/esm/createIsomorphicFn.js
function createIsomorphicFn() {
  return createRuntimeFn(() => {
    return;
  });
}
function createRuntimeFn(fn, serverImpl) {
  return Object.assign(fn, {
    server: (nextServerImpl) => {
      return createRuntimeFn(nextServerImpl, nextServerImpl);
    },
    client: (clientImpl) => {
      return createRuntimeFn(serverImpl ?? clientImpl, serverImpl);
    }
  });
}
var init_createIsomorphicFn = () => {};

// examples/tanstack-start-solid/node_modules/@tanstack/start-fn-stubs/dist/esm/index.js
var init_esm4 = __esm(() => {
  init_createIsomorphicFn();
});

// examples/tanstack-start-solid/node_modules/@tanstack/start-client-core/dist/esm/createCsrfMiddleware.js
function isValidationResultAllowed(result, opts) {
  return result === true || result === undefined && opts.allowRequestsWithoutOriginCheck === true;
}
function validateCsrfRequest(opts, ctx) {
  const fetchSite = ctx.request.headers.get("Sec-Fetch-Site");
  if (fetchSite !== null)
    return matchValue(opts.secFetchSite ?? "same-origin", fetchSite, ctx);
  const origin = ctx.request.headers.get("Origin");
  if (origin !== null) {
    if (opts.origin)
      return matchValue(opts.origin, origin, ctx);
    return origin === new URL(ctx.request.url).origin;
  }
  const referer = ctx.request.headers.get("Referer");
  if (referer === null || opts.referer === false)
    return;
  if (typeof opts.referer === "function")
    return opts.referer(referer, ctx);
  if (opts.origin) {
    const refererOrigin = getOriginFromUrl(referer);
    return refererOrigin !== undefined && matchValue(opts.origin, refererOrigin, ctx);
  }
  return isRefererSameOrigin(referer, new URL(ctx.request.url).origin);
}
function matchValue(matcher, value, ctx) {
  if (typeof matcher === "function")
    return matcher(value, ctx);
  if (Array.isArray(matcher))
    return matcher.includes(value);
  return value === matcher;
}
function getOriginFromUrl(url) {
  try {
    return new URL(url).origin;
  } catch {
    return;
  }
}
function isRefererSameOrigin(referer, requestOrigin) {
  if (referer === requestOrigin)
    return true;
  if (!referer.startsWith(requestOrigin))
    return false;
  if (referer.length === requestOrigin.length)
    return true;
  const code = referer.charCodeAt(requestOrigin.length);
  return code === 47 || code === 63 || code === 35;
}
function getFailureResponse(opts, ctx) {
  if (typeof opts.failureResponse === "function")
    return opts.failureResponse(ctx);
  return opts.failureResponse?.clone() ?? new Response("Forbidden", { status: 403 });
}
var csrfSymbol, innerCreateCsrfMiddleware = (opts = {}) => {
  const continueRequest = (result, ctx) => {
    return isValidationResultAllowed(result, opts) ? ctx.next() : getFailureResponse(opts, ctx);
  };
  const validateRequest = (ctx) => {
    const result = validateCsrfRequest(opts, ctx);
    if (isPromise(result))
      return result.then((result) => continueRequest(result, ctx));
    return continueRequest(result, ctx);
  };
  const middleware = createMiddleware().server((ctx) => {
    const csrfCtx = ctx;
    try {
      if (opts.filter) {
        const shouldValidate = opts.filter(csrfCtx);
        if (isPromise(shouldValidate))
          return shouldValidate.then((shouldValidate) => shouldValidate ? validateRequest(csrfCtx) : ctx.next());
        if (!shouldValidate)
          return ctx.next();
      }
      return validateRequest(csrfCtx);
    } catch (error) {
      return Promise.reject(error);
    }
  });
  if (false)
    ;
  return middleware;
}, createCsrfMiddleware;
var init_createCsrfMiddleware = __esm(() => {
  init_createMiddleware();
  init_esm2();
  init_esm4();
  csrfSymbol = Symbol.for("tanstack-start:csrf-middleware");
  createCsrfMiddleware = createIsomorphicFn().server(innerCreateCsrfMiddleware);
});

// examples/tanstack-start-solid/node_modules/@tanstack/start-client-core/dist/esm/getDefaultSerovalPlugins.js
function getSerovalPlugins(routerPlugins) {
  return [...getStartOptions()?.serializationAdapters?.map(makeSerovalPlugin2) ?? [], ...routerPlugins];
}
var init_getDefaultSerovalPlugins = __esm(() => {
  init_getStartOptions();
  init_client();
});

// examples/tanstack-start-solid/node_modules/@tanstack/start-client-core/dist/esm/index.js
var init_esm5 = __esm(() => {
  init_createServerFn();
  init_createMiddleware();
  init_createCsrfMiddleware();
  init_constants();
  init_getDefaultSerovalPlugins();
  init_safeObjectMerge();
  init_client();
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-start/dist/esm/index.js
var init_esm6 = __esm(() => {
  init_esm5();
  init_esm5();
});

// examples/tanstack-start-solid/.forge-rpc-cY5T8D/src/private.server.ts
var marker = "solid-handler-private:";
var init_private_server = __esm(() => {
  init_server2();
});

// examples/tanstack-start-solid/node_modules/@tanstack/start-server-core/dist/esm/createServerRpc.js
var createServerRpc = (serverFnMeta, splitImportFn) => {
  const url = "/_serverFn/" + serverFnMeta.id;
  return Object.assign(splitImportFn, {
    url,
    serverFnMeta,
    [TSS_SERVER_FUNCTION]: true
  });
};
var init_createServerRpc = __esm(() => {
  init_esm5();
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-start/dist/esm/server-rpc.js
var init_server_rpc = __esm(() => {
  init_createServerRpc();
});

// forge-start:forge-start:provider:c3JjL2FjdGlvbnMudHN4
var _tmpl$6, client, __forgeExtractedRpc, action;
var init_forge_start_provider_c3JjL2FjdGlvbnMudHN4 = __esm(() => {
  init_server2();
  init_server2();
  init_esm6();
  init_private_server();
  init_server_rpc();
  _tmpl$6 = ["<i", ">solid-provider-private</i>"];
  client = createMiddleware({
    type: "function"
  }).client(({
    next
  }) => next({
    sendContext: {
      label: typeof window === "undefined" ? "ssr" : "chrome"
    }
  }));
  __forgeExtractedRpc = createServerRpc({
    id: "c3JjL2FjdGlvbnMudHN4",
    name: "action",
    filename: "src/actions.tsx"
  }, (options) => action.__executeServer(options));
  action = createServerFn({
    method: "POST"
  }).middleware([client]).handler(__forgeExtractedRpc, ({
    context
  }) => context.label + (renderToString(() => ssr(_tmpl$6, ssrHydrationKey())).includes("<i") ? ":server" : ":wrong"));
});

// forge-start:#tanstack-start-server-fn-resolver
async function getServerFnById(id) {
  const load = providers.get(id);
  if (!load)
    throw new Error("Unknown Start server function");
  return load();
}
var providers;
var init___tanstack_start_server_fn_resolver = __esm(() => {
  providers = new Map([["c3JjL2FjdGlvbnMudHN4", () => Promise.resolve().then(() => (init_forge_start_provider_c3JjL2FjdGlvbnMudHN4(), {})).then((module) => __forgeExtractedRpc)]]);
});

// examples/tanstack-start-solid/node_modules/@tanstack/start-server-core/dist/esm/getServerFnById.js
var init_getServerFnById = __esm(() => {
  init___tanstack_start_server_fn_resolver();
});

// examples/tanstack-start-solid/.forge-rpc-cY5T8D/src/routes/__root.tsx
var _tmpl$7, _tmpl$23, Route2;
var init___root = __esm(() => {
  init_server2();
  init_server2();
  init_server2();
  init_server2();
  init_server2();
  init_source();
  init_server2();
  _tmpl$7 = ["<head>", "</head>"];
  _tmpl$23 = ["<html", ">", "<body><!--$-->", "<!--/--><!--$-->", "<!--/--></body></html>"];
  Route2 = createRootRoute({
    component: () => ssr(_tmpl$23, ssrHydrationKey(), createComponent(NoHydration, {
      get children() {
        return ssr(_tmpl$7, escape2(createComponent(HydrationScript, {})));
      }
    }), escape2(createComponent(Outlet, {})), escape2(createComponent(Scripts, {})))
  });
});

// examples/tanstack-start-solid/node_modules/@tanstack/start-server-core/dist/esm/createSsrRpc.js
var createSsrRpc = (functionId) => {
  const url = "/_serverFn/" + functionId;
  const serverFnMeta = { id: functionId };
  const fn = async (...args) => {
    return (await getServerFnById(functionId, { origin: "server" }))(...args);
  };
  return Object.assign(fn, {
    url,
    serverFnMeta,
    [TSS_SERVER_FUNCTION]: true
  });
};
var init_createSsrRpc = __esm(() => {
  init_getServerFnById();
  init_esm5();
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-start/dist/esm/ssr-rpc.js
var init_ssr_rpc = __esm(() => {
  init_createSsrRpc();
});

// examples/tanstack-start-solid/.forge-rpc-cY5T8D/src/actions.tsx
var client2, action2;
var init_actions = __esm(() => {
  init_esm6();
  init_ssr_rpc();
  client2 = createMiddleware({
    type: "function"
  }).client(({
    next
  }) => next({
    sendContext: {
      label: typeof window === "undefined" ? "ssr" : "chrome"
    }
  }));
  action2 = createServerFn({
    method: "POST"
  }).middleware([client2]).handler(createSsrRpc("c3JjL2FjdGlvbnMudHN4"));
});

// examples/tanstack-start-solid/.forge-rpc-cY5T8D/src/routes/index.tsx
function Page() {
  const data = Route3.useLoaderData();
  const [ready, setReady] = createSignal(false);
  const [value, setValue] = createSignal(data());
  onMount(() => setReady(true));
  return [ssr(_tmpl$8, ssrHydrationKey()), ssr(_tmpl$24, ssrHydrationKey(), ssrAttribute("data-ready", escape2(ready(), true), false)), ssr(_tmpl$32, ssrHydrationKey(), escape2(value()))];
}
var _tmpl$8, _tmpl$24, _tmpl$32, Route3;
var init_routes = __esm(() => {
  init_server2();
  init_server2();
  init_server2();
  init_server2();
  init_source();
  init_server();
  init_actions();
  init_private_server();
  _tmpl$8 = ["<strong", ">Solid label</strong>"];
  _tmpl$24 = ["<button", ' id="rpc"', ">Call</button>"];
  _tmpl$32 = ["<output", ">", "</output>"];
  Route3 = createFileRoute("/")({
    loader: () => action2(),
    server: {
      handlers: {
        POST: async ({
          request
        }) => new Response(marker + await request.text(), {
          status: 201
        })
      }
    },
    component: Page
  });
});

// forge-start:virtual:tanstack-route-tree
var routeTree;
var init_virtual_tanstack_route_tree = __esm(() => {
  init___root();
  init_routes();
  Route3.update({ id: "/", path: "/", getParentRoute: () => Route2 });
  routeTree = Route2._addFileChildren({ route0: Route3 });
});

// examples/tanstack-start-solid/.forge-rpc-cY5T8D/src/router.ts
var exports_router = {};
__export(exports_router, {
  getRouter: () => getRouter
});
var getRouter = () => createRouter({ routeTree });
var init_router3 = __esm(() => {
  init_source();
  init_virtual_tanstack_route_tree();
});

// forge-start:#tanstack-start-entry
var exports___tanstack_start_entry = {};
__export(exports___tanstack_start_entry, {
  startInstance: () => startInstance
});
var startInstance = undefined;

// forge-start:#tanstack-start-plugin-adapters
var exports___tanstack_start_plugin_adapters = {};
__export(exports___tanstack_start_plugin_adapters, {
  hasPluginAdapters: () => hasPluginAdapters,
  pluginSerializationAdapters: () => pluginSerializationAdapters
});
var hasPluginAdapters = false, pluginSerializationAdapters;
var init___tanstack_start_plugin_adapters = __esm(() => {
  pluginSerializationAdapters = [];
});

// examples/tanstack-start-solid/node_modules/@tanstack/solid-start-server/dist/esm/StartServer.js
init_server2();
init_source();
function StartServer(props) {
  return createComponent(RouterProvider, { get router() {
    return props.router;
  } });
}

// examples/tanstack-start-solid/node_modules/@tanstack/solid-start-server/dist/esm/defaultStreamHandler.js
init_server2();
// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/ssr/renderRouterToStream.jsx
init_server2();

// examples/tanstack-start-solid/node_modules/isbot/index.mjs
var fullPattern = " daum[ /]| deusu/|(?:^|[^g])news(?!sapphire)|(?<! channel/|google/)google(?!(?:wv|app|/google| pixel| tv))|(?<! cu)bots?(?:\\b|_)|(?<!cam)scan|(?<!lib)http|-user/|24x7|;\\s\\w+;$|@[a-z][\\w-]+\\.|\\(\\)|\\.com\\b|\\b\\w+/1\\.0;|\\bbw/|\\bdlc\\b|\\bort/|\\bperl\\b|\\btime/|\\||^[<\\(;]|^[\\w \\.\\-\\(?:\\):%]+(?:/v?\\d+(?:\\.\\d+)?(?:\\.\\d{1,10})*?)?(?:,|$)|^[\\w\\-]+/[\\w]+$|^[^ ]{50,}$|^\\d+\\b|^\\w*search\\b|^\\w+/[\\w\\(\\)]*$|^\\w+/\\d\\.\\d\\s\\([\\w@]+\\)$|^active|^ad muncher|^amaya|^apache/|^avsdevicesdk/|^azure|^biglotron|^blackbox exporter|^bot|^clamav[ /]|^claude-code/|^client/|^cobweb/|^codex|^custom|^ddg[_-]android|^discourse|^dispatch/\\d|^downcast/|^duckduckgo|^email|^exodusmovement|^facebook|^getright/|^gozilla/|^hobbit|^hotzonu|^hwcdn/|^igetter/|^jeode/|^jetty/|^jigsaw|^microsoft bits|^movabletype|^mozilla/\\d\\.\\d\\s[\\w\\.-]+$|^mozilla/\\d\\.\\d\\s\\((?:compatible;)?(?:\\s?[\\w\\d-.]+[\\s/]\\d+\\.\\d+)?\\)$|^navermailapp|^netsurf|^offline|^openai|^owler|^php|^postman|^ps_daily/|^python|^rank|^read|^reed|^remove\\.bg/|^rest|^rss|^snapchat|^sora |^space bison|^stape/|^svn|^swcd |^taringa|^thumbor/|^track|^w3c|^webbandit/|^webcopier|^wget|^whatsapp|^wordpress|^xenu link sleuth|^yahoo|^yandex|^zdm/\\d|^zoom marketplace/|abuse|advisor|agent\\b|analyzer|archive|ask jeeves/teoma|attracta|audit|bluecoat drtr|browsex|burpcollaborator|capture|catch|check\\b|checker|chrome-lighthouse|chromeframe|classifier|cloudflare|collapsify\\b|convertify|cookiehubverify/|crawl|cursor/|cypress/|dareboost|datanyze|dejaclick|detect|discovery|dmbrowser|download|exaleadcloudview|feed|firephp|foregenix|functionize|grab|hardenize\\b|headless|hotjar|httrack|hubspot marketing grader|ibisbrowser|infrawatch|insight|inspect|iplabel|java(?!;)|library|linkcheck|linktiger|mail\\.ru/|marketgoo/|measure|monitor\\b|neustar wpm|node\\b|nutch|offbyone|openvas|optimize|pageburst|pagespeed|parser|phantomjs|pingdom|playwright|powermarks|preview|productfinder|prospectingstudio|proxy|ptst[ /]\\d|radar|readable/|retriever|rexx;|rigor|rss\\b|scrape|securityheaders|selenium|server|silktide|sindup/|sogou|sparkler/|speedcurve|spider|splash|statuscake|supercleaner|synapse|synthetic|testlocally|tools|torrent|transcoder|url|validator|virtuoso|wappalyzer|watchtowr|webglance|webkit2png|whatcms/|xtate/";
var naivePattern = /bot|crawl|http|lighthouse|scan|search|spider/i;
var pattern;
function getPattern() {
  if (pattern instanceof RegExp) {
    return pattern;
  }
  try {
    pattern = new RegExp(fullPattern, "i");
  } catch (error) {
    pattern = naivePattern;
  }
  return pattern;
}
var isNonEmptyString = (value) => typeof value === "string" && value !== "";
function isBot(userAgent) {
  return isNonEmptyString(userAgent) && getPattern().test(userAgent);
}
var isbot = isBot;

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/ssr-server.js
init_invariant();
init_manifest();
init_utils();
init_sieve_cache();
init_root();
init_load_client();
init_await_signal();

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/hydrationScripts.js
init_invariant();

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/tsrScript.js
var tsrScript_default = "self.$_TSR={h(){this.hydrated=!0,this.c()},e(){this.streamEnded=!0,this.c()},c(){this.hydrated&&this.streamEnded&&(delete self.$_TSR,delete self.$R.tsr)},p(e){this.initialized?e():this.buffer.push(e)},buffer:[]}";

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/constants.js
var GLOBAL_TSR = "$_TSR";

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/htmlBoundaryScanner.js
var textEncoder = new TextEncoder;
var DOCUMENT_CLOSE = "</body></html>";
var SCRIPT_CLOSE = "</script>";
var DOCUMENT_CLOSE_ANCHOR_INDEX = DOCUMENT_CLOSE.indexOf("y");
var SCRIPT_CLOSE_ANCHOR_INDEX = SCRIPT_CLOSE.indexOf("p");
var DOCUMENT_CLOSE_BYTES = textEncoder.encode(DOCUMENT_CLOSE);
var SCRIPT_CLOSE_BYTES = textEncoder.encode(SCRIPT_CLOSE);
function encodeIntoBoundedChunk(source, sourceOffset, output, outputOffset = 0) {
  return textEncoder.encodeInto(sourceOffset === 0 ? source : source.slice(sourceOffset), outputOffset === 0 ? output : output.subarray(outputOffset));
}
function advanceByteMatcher(matcher, value, startIndex = 0, findLast = false) {
  const { pattern, anchorIndex } = matcher;
  let matched = matcher.matched;
  let lastMatchEnd;
  let index = startIndex;
  while (index < value.length) {
    if (matched === 0) {
      if (anchorIndex > 0 && index < value.length - anchorIndex) {
        const anchor = value.indexOf(pattern[anchorIndex], index + anchorIndex);
        if (anchor < 0) {
          index = value.length - anchorIndex;
          continue;
        }
        index = anchor - anchorIndex;
      } else {
        index = value.indexOf(pattern[0], index);
        if (index < 0) {
          matcher.matched = matched;
          return lastMatchEnd;
        }
      }
    }
    const byte = value[index];
    if (byte === pattern[matched])
      matched++;
    else
      matched = byte === pattern[0] ? 1 : 0;
    index++;
    if (matched === pattern.length) {
      matched = 0;
      if (!findLast) {
        matcher.matched = matched;
        return index;
      }
      lastMatchEnd = index;
    }
  }
  matcher.matched = matched;
  return lastMatchEnd;
}
function findExactBytes(value, pattern, startIndex = 0, anchorIndex = 0) {
  let anchor = value.indexOf(pattern[anchorIndex], startIndex + anchorIndex);
  while (anchor >= 0) {
    const candidate = anchor - anchorIndex;
    if (candidate + pattern.length > value.length)
      return -1;
    let patternIndex = 0;
    while (patternIndex < pattern.length && value[candidate + patternIndex] === pattern[patternIndex])
      patternIndex++;
    if (patternIndex === pattern.length)
      return candidate;
    anchor = value.indexOf(pattern[anchorIndex], anchor + 1);
  }
  return -1;
}
function getExactBytesPrefixAtEnd(value, pattern, startIndex = 0) {
  candidate:
    for (let length = Math.min(pattern.length - 1, value.length - startIndex);length > 0; length--) {
      const candidateStart = value.length - length;
      for (let index = 0;index < length; index++)
        if (value[candidateStart + index] !== pattern[index])
          continue candidate;
      return candidateStart;
    }
}

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/hydrationScripts.js
init_dist();
var encoder = new TextEncoder;
var SOURCE_SEPARATOR = ";";
var MAX_INITIAL_SOURCE_CODE_UNITS = 16384;
var MAX_BACKLOG_CODE_UNITS = 16777216;
var MAX_BACKLOG_SOURCES = 4096;
var MIN_OUTPUT_BYTES = 256;
var MAX_DIRECT_CODE_UNITS = 16384;
var MAX_HYDRATION_OUTPUT_CHUNK_BYTES = 65536;
var MAX_DYNAMIC_RECORD_CODE_UNITS = MAX_HYDRATION_OUTPUT_CHUNK_BYTES;
var STREAM_PART_ATTRIBUTE = "data-tsr-stream-part";
var INITIAL_CLEANUP_SOURCE = `{let s=document.currentScript,p;while((p=s.previousElementSibling)&&p.hasAttribute('${STREAM_PART_ATTRIBUTE}'))p.remove();s.remove()}`;
var INITIAL_CLEANUP_SUFFIX = SOURCE_SEPARATOR + INITIAL_CLEANUP_SOURCE;
var DYNAMIC_CLOSE_SOURCE = "document.currentScript.remove()</script>";
var HYDRATION_SCRIPT_BOUNDARY_SOURCE = "document.currentScript.remove();/*$tsr-stream-boundary*/";
var HYDRATION_SCRIPT_BOUNDARY_SUFFIX = ";/*$tsr-stream-boundary*/</script>";
var HYDRATION_SCRIPT_BOUNDARY_ANCHOR_INDEX = HYDRATION_SCRIPT_BOUNDARY_SUFFIX.lastIndexOf("*");
var HYDRATION_SCRIPT_BOUNDARY_BYTES = encoder.encode(HYDRATION_SCRIPT_BOUNDARY_SUFFIX);
var ROUTER_PREFIX = GLOBAL_TSR + ".router=";
var PROMISE_PREFIX = GLOBAL_TSR + ".p(()=>";
var DEFAULT_INITIAL_SOURCES = [getCrossReferenceHeader("tsr"), tsrScript_default];
var HydrationScriptOutputState = {
  Waiting: 0,
  Ready: 1,
  Active: 2,
  Done: 3,
  Failed: 4
};
function escapeAttribute(value) {
  return value.replace(/[&"'<>]/g, (char) => `&#${char.charCodeAt(0)};`);
}
function createInitialTags(sources, nonce) {
  const before = [];
  for (const source of sources) {
    if (!source)
      continue;
    const previous = before[before.length - 1];
    if (previous?.children && previous.children.length + 1 + source.length <= MAX_INITIAL_SOURCE_CODE_UNITS)
      previous.children += SOURCE_SEPARATOR + source;
    else
      before.push({
        tag: "script",
        attrs: {
          nonce,
          [STREAM_PART_ATTRIBUTE]: ""
        },
        children: source
      });
  }
  const lastHydrationTag = before[before.length - 1];
  if (lastHydrationTag) {
    const lastSource = lastHydrationTag.children;
    if (lastSource.length + INITIAL_CLEANUP_SUFFIX.length <= MAX_INITIAL_SOURCE_CODE_UNITS)
      lastHydrationTag.children = lastSource + INITIAL_CLEANUP_SUFFIX;
    else
      before.push({
        tag: "script",
        attrs: {
          nonce,
          [STREAM_PART_ATTRIBUTE]: ""
        },
        children: INITIAL_CLEANUP_SOURCE
      });
  }
  return {
    before,
    boundary: {
      tag: "script",
      attrs: { nonce },
      children: HYDRATION_SCRIPT_BOUNDARY_SOURCE
    }
  };
}
var HydrationScriptsOwner = class {
  constructor(nonce, initialSources) {
    this.nonce = nonce;
    this.queuedSources = [];
    this.queuedSourceHead = 0;
    this.initialTaken = false;
    this.barrierLifted = false;
    this.producerDone = false;
    this.retainedSources = 0;
    this.regularCodeUnits = 0;
    this.hasOversizedSource = false;
    this.segmentIndex = 0;
    this.closingSegmentIndex = 0;
    this.source = "";
    this.sourceOffset = 0;
    this.outputCapacity = MIN_OUTPUT_BYTES;
    this.outputState = HydrationScriptOutputState.Waiting;
    this.takeInitialHydrationScriptTags = this.takeInitialHydrationScriptTags.bind(this);
    const seedSources = initialSources ?? DEFAULT_INITIAL_SOURCES;
    for (const seedSource of seedSources) {
      if (!this.account(seedSource))
        break;
      this.queuedSources.push(seedSource);
    }
  }
  get state() {
    return this.outputState;
  }
  get error() {
    return this.outputError;
  }
  notify() {
    try {
      this.listener?.();
    } catch (listenerError) {
      console.error("Hydration script output listener error:", listenerError);
    }
  }
  refresh(notifyChange = true) {
    const next = this.outputState === HydrationScriptOutputState.Failed ? HydrationScriptOutputState.Failed : this.active ? HydrationScriptOutputState.Active : typeof this.consumer === "object" && this.initialTaken && this.barrierLifted && !this.queueIsEmpty() ? HydrationScriptOutputState.Ready : this.producerDone && this.initialTaken && this.queueIsEmpty() ? HydrationScriptOutputState.Done : HydrationScriptOutputState.Waiting;
    if (this.outputState !== next) {
      this.outputState = next;
      if (notifyChange)
        this.notify();
    }
  }
  clearTimeoutIfSet() {
    if (this.timeout !== undefined) {
      clearTimeout(this.timeout);
      this.timeout = undefined;
    }
  }
  queueIsEmpty() {
    return this.queuedSourceHead === this.queuedSources.length;
  }
  clearQueue() {
    this.queuedSources = [];
    this.queuedSourceHead = 0;
  }
  dropBufferedOutput() {
    this.clearQueue();
    this.active = undefined;
    this.retainedSources = 0;
    this.regularCodeUnits = 0;
    this.hasOversizedSource = false;
    this.segmentIndex = 0;
    this.closingSegmentIndex = 0;
    this.source = "";
    this.sourceOffset = 0;
    this.outputCapacity = MIN_OUTPUT_BYTES;
    this.opening = undefined;
  }
  fail(reason) {
    if (this.consumer === "cleaned" || this.outputState === HydrationScriptOutputState.Failed)
      return;
    this.outputError = reason;
    this.clearTimeoutIfSet();
    this.dropBufferedOutput();
    this.outputState = HydrationScriptOutputState.Failed;
    this.notify();
  }
  rejectBacklog(kind) {
    this.fail(/* @__PURE__ */ new Error(`SSR hydration backlog exceeded maximum ${kind} count`));
    return false;
  }
  account(nextSource) {
    if (this.retainedSources === MAX_BACKLOG_SOURCES)
      return this.rejectBacklog("source-part");
    if (nextSource.length > MAX_BACKLOG_CODE_UNITS) {
      if (this.hasOversizedSource)
        return this.rejectBacklog("code-unit");
      this.hasOversizedSource = true;
    } else if (this.regularCodeUnits + nextSource.length > MAX_BACKLOG_CODE_UNITS)
      return this.rejectBacklog("code-unit");
    else
      this.regularCodeUnits += nextSource.length;
    this.retainedSources++;
    return true;
  }
  releaseSource(part) {
    this.retainedSources--;
    if (part.length > MAX_BACKLOG_CODE_UNITS)
      this.hasOversizedSource = false;
    else
      this.regularCodeUnits -= part.length;
  }
  releaseAccounting(batch) {
    for (const part of batch)
      if (part !== undefined)
        this.releaseSource(part);
  }
  liftBarrier() {
    if (this.consumer !== "cleaned" && !this.barrierLifted) {
      this.barrierLifted = true;
      this.refresh();
    }
  }
  producerCanWrite() {
    return this.consumer !== "cleaned" && this.outputState !== HydrationScriptOutputState.Failed && !this.producerDone;
  }
  pushSource(nextSource) {
    if (!this.producerCanWrite())
      return false;
    if (this.account(nextSource)) {
      this.queuedSources.push(nextSource);
      if (this.initialTaken)
        this.refresh();
    } else
      return false;
    return this.producerCanWrite();
  }
  takeQueuedBatch(batchLength) {
    if (this.queuedSourceHead === 0 && batchLength === this.queuedSources.length) {
      const batch = this.queuedSources;
      this.clearQueue();
      return batch;
    }
    const end = this.queuedSourceHead + batchLength;
    const batch = this.queuedSources.slice(this.queuedSourceHead, end);
    for (let index = this.queuedSourceHead;index < end; index++)
      this.queuedSources[index] = undefined;
    this.queuedSourceHead = end;
    if (this.queueIsEmpty())
      this.clearQueue();
    else if (this.queuedSourceHead >= 1024 && this.queuedSourceHead >= this.queuedSources.length - this.queuedSourceHead) {
      this.queuedSources = this.queuedSources.slice(this.queuedSourceHead);
      this.queuedSourceHead = 0;
    }
    return batch;
  }
  release(batch) {
    this.releaseAccounting(batch);
    this.active = undefined;
    this.source = "";
    this.sourceOffset = 0;
    this.refresh(false);
  }
  advanceSource() {
    const batch = this.active;
    if (this.segmentIndex > 0 && this.segmentIndex < this.closingSegmentIndex) {
      const partIndex = this.segmentIndex - 1 >> 1;
      if (this.segmentIndex % 2 === 1) {
        const part = batch[partIndex];
        if (part !== undefined) {
          this.releaseSource(part);
          batch[partIndex] = undefined;
        }
      }
    }
    this.segmentIndex++;
    if (this.segmentIndex < this.closingSegmentIndex) {
      const partIndex = this.segmentIndex - 1 >> 1;
      this.source = this.segmentIndex % 2 === 1 ? batch[partIndex] : SOURCE_SEPARATOR;
    } else if (this.segmentIndex === this.closingSegmentIndex)
      this.source = DYNAMIC_CLOSE_SOURCE;
    else
      this.release(batch);
    this.sourceOffset = 0;
  }
  pullActive() {
    const bytes = new Uint8Array(this.outputCapacity);
    let offset = 0;
    while (this.active)
      if (this.sourceOffset === this.source.length)
        this.advanceSource();
      else if (offset === bytes.length)
        break;
      else {
        const result = encodeIntoBoundedChunk(this.source, this.sourceOffset, bytes, offset);
        if (result.read === 0)
          break;
        this.sourceOffset += result.read;
        offset += result.written;
      }
    if (offset === 0)
      throw new Error("SSR router script record produced no output");
    if (offset === bytes.length)
      return bytes;
    return offset * 2 < bytes.length ? bytes.slice(0, offset) : bytes.subarray(0, offset);
  }
  pullReady() {
    const scriptOpening = this.opening ??= this.nonce ? `<script nonce="${escapeAttribute(this.nonce)}">` : "<script>";
    let codeUnits = scriptOpening.length + 40;
    let batchLength = 0;
    for (let index = this.queuedSourceHead;index < this.queuedSources.length; index++) {
      const part = this.queuedSources[index];
      const nextCodeUnits = codeUnits + 1 + part.length;
      if (batchLength > 0 && nextCodeUnits > MAX_DYNAMIC_RECORD_CODE_UNITS)
        break;
      codeUnits = nextCodeUnits;
      batchLength++;
      if (codeUnits > MAX_DYNAMIC_RECORD_CODE_UNITS)
        break;
    }
    const batch = this.takeQueuedBatch(batchLength);
    if (codeUnits <= MAX_DIRECT_CODE_UNITS) {
      const joined = batch.length === 1 ? batch[0] : batch.join(SOURCE_SEPARATOR);
      const bytes = encoder.encode(scriptOpening + joined + ";document.currentScript.remove()</script>");
      this.release(batch);
      return bytes;
    }
    this.active = batch;
    this.segmentIndex = 0;
    this.closingSegmentIndex = (batch.length << 1) + 1;
    this.source = scriptOpening;
    this.sourceOffset = 0;
    this.outputCapacity = Math.max(MIN_OUTPUT_BYTES, Math.min(MAX_HYDRATION_OUTPUT_CHUNK_BYTES, codeUnits));
    this.outputState = HydrationScriptOutputState.Active;
    return this.pullActive();
  }
  pullChunk() {
    if (this.outputState !== HydrationScriptOutputState.Ready && this.outputState !== HydrationScriptOutputState.Active)
      throw new Error("Hydration script output is not ready");
    try {
      return this.outputState === HydrationScriptOutputState.Ready ? this.pullReady() : this.pullActive();
    } catch (cause) {
      this.fail(cause);
      throw cause;
    }
  }
  subscribe(onChange) {
    if (this.consumer === "cleaned")
      return () => {};
    if (this.listener)
      throw new Error("SSR hydration output already has a subscriber");
    this.listener = onChange;
    return () => {
      if (this.listener === onChange)
        this.listener = undefined;
    };
  }
  pushSerializedSource(data, initial, wrap) {
    let serialized = initial ? ROUTER_PREFIX + data : data;
    if (wrap)
      serialized = PROMISE_PREFIX + serialized + ")";
    return this.pushSource(serialized);
  }
  finish() {
    if (!this.pushSource("$_TSR.e()"))
      return;
    this.producerDone = true;
    this.clearTimeoutIfSet();
    this.refresh();
  }
  takeInitialHydrationScriptTags() {
    if (this.consumer === "cleaned" || this.outputState === HydrationScriptOutputState.Failed || this.initialTaken)
      return;
    const sources = this.queuedSources;
    const tags = createInitialTags(sources, this.nonce);
    this.initialTaken = true;
    this.releaseAccounting(sources);
    sources.length = 0;
    this.queuedSourceHead = 0;
    this.refresh();
    return tags;
  }
  disableHydration() {
    if (this.consumer === "cleaned" || this.outputState === HydrationScriptOutputState.Failed)
      return;
    if (this.initialTaken || this.consumer !== undefined || this.producerDone) {
      if (false)
        ;
      invariant();
    }
    this.releaseAccounting(this.queuedSources);
    this.clearQueue();
    this.initialTaken = true;
    this.barrierLifted = true;
    this.producerDone = true;
    this.refresh();
  }
  isInitialTaken() {
    return this.initialTaken;
  }
  skipInitialTake() {
    if (this.consumer !== "cleaned" && !this.initialTaken) {
      this.initialTaken = true;
      this.refresh();
    }
  }
  claimOutput() {
    if (this.consumer === "cleaned")
      throw new Error("SSR hydration script output is already cleaned up");
    if (this.consumer !== undefined)
      throw new Error("SSR hydration script output already has a consumer");
    this.consumer = this;
    this.refresh(false);
    return this;
  }
  reserveFastPath(output) {
    const ownsConsumer = this.consumer === output;
    if (this.outputState === HydrationScriptOutputState.Failed || !this.producerDone || !this.initialTaken || !this.queueIsEmpty() || this.active || !ownsConsumer)
      return false;
    this.consumer = "fast-path";
    return true;
  }
  startSerializationTimeout(timeoutMs) {
    if (this.consumer === "cleaned" || this.outputState === HydrationScriptOutputState.Failed || this.producerDone || this.timeout !== undefined)
      return;
    this.timeout = setTimeout(() => {
      this.timeout = undefined;
      if (this.consumer !== "cleaned" && this.outputState !== HydrationScriptOutputState.Failed && !this.producerDone) {
        console.error("Serialization timeout after app render finished");
        this.fail(/* @__PURE__ */ new Error("Serialization timeout after app render finished"));
      }
    }, timeoutMs);
  }
  cleanup() {
    if (this.consumer === "cleaned")
      return;
    this.consumer = "cleaned";
    this.clearTimeoutIfSet();
    this.dropBufferedOutput();
    this.listener = undefined;
    this.outputError = undefined;
    this.producerDone = true;
    this.outputState = HydrationScriptOutputState.Done;
  }
};
function createHydrationScripts(nonce, initialSources) {
  return new HydrationScriptsOwner(nonce, initialSources);
}

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/ssr-server.js
init_ssr_match_id();

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/serializer/seroval-plugins.ssr.js
init_ShallowErrorPlugin();

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/serializer/RawStreamSSRPlugin.js
init_RawStream();
init_rawStreamCodec();
init_dist();
var nodeBuffer = globalThis.Buffer;
var toBase64Fast = nodeBuffer ? (bytes) => nodeBuffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64") : toBase64;
var BINARY_FACTORY = () => {};
var TEXT_FACTORY = () => {};
var FACTORY_BINARY = `((s,u=1)=>new ReadableStream({start(c,f){f=s.on({next(b){const d=atob(b),a=new Uint8Array(d.length);for(let i=0;i<d.length;i++)a[i]=d.charCodeAt(i);c.enqueue(a)},throw(e){s=u=0;c.error(e)},return(){s=u=0;c.close()}});u=u&&f},cancel(){u&&u()}}))`;
var FACTORY_TEXT = `((s,u=1,e=new TextEncoder)=>new ReadableStream({start(c,f){f=s.on({next(v){const x=v.slice(1);if(v[0]==='t')c.enqueue(e.encode(x));else{const d=atob(x),a=new Uint8Array(d.length);for(let i=0;i<d.length;i++)a[i]=d.charCodeAt(i);c.enqueue(a)}},throw(x){s=u=0;c.error(x)},return(){s=u=0;c.close()}});u=u&&f},cancel(){u&&u()}}))`;
function makeFactoryPlugin(tag, sentinel, source) {
  return createPlugin({
    tag,
    test(value) {
      return value === sentinel;
    },
    parse: { stream() {
      return {};
    } },
    serialize() {
      return source;
    },
    deserialize: undefined
  });
}
var RawStreamSSRPlugin = /* @__PURE__ */ createPlugin({
  tag: "tss/RawStream",
  extends: [/* @__PURE__ */ makeFactoryPlugin("tss/RawStreamFactory", BINARY_FACTORY, FACTORY_BINARY), /* @__PURE__ */ makeFactoryPlugin("tss/RawStreamFactoryText", TEXT_FACTORY, FACTORY_TEXT)],
  test(value) {
    return value instanceof RawStream;
  },
  parse: { stream(value, ctx) {
    const text = value.hint === "text";
    const factory = ctx.parse(text ? TEXT_FACTORY : BINARY_FACTORY);
    const [stream, stop] = pumpEncodedStream(value.stream, text ? encodeText : toBase64Fast);
    ctx.addCleanup(stop);
    return {
      factory,
      stream: ctx.parse(stream)
    };
  } },
  serialize(node, ctx) {
    return "(" + ctx.serialize(node.factory) + ")(" + ctx.serialize(node.stream) + ")";
  },
  deserialize: undefined
});

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/serializer/seroval-plugins.ssr.js
init_web();
var ssrSerovalPlugins = [
  ShallowErrorPlugin,
  RawStreamSSRPlugin,
  ReadableStreamPlugin
];

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/serializer/makeSsrSerovalPlugin.js
init_dist();
// @__NO_SIDE_EFFECTS__
function makeSsrSerovalPlugin(serializationAdapter, tracker) {
  return /* @__PURE__ */ createPlugin({
    tag: "$TSR/t/" + serializationAdapter.key,
    test: serializationAdapter.test,
    parse: { stream(value, ctx) {
      return { v: ctx.parse(serializationAdapter.toSerializable(value)) };
    } },
    serialize(node, ctx) {
      if (tracker)
        tracker.didRun = true;
      return GLOBAL_TSR + '.t.get("' + serializationAdapter.key + '")(' + ctx.serialize(node.v) + ")";
    },
    deserialize: undefined
  });
}

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/ssr-server.js
init_dist();
function dehydrateMatch(match) {
  const dehydratedMatch = {
    i: dehydrateSsrMatchId(match.id),
    u: match.updatedAt,
    s: match.status
  };
  for (const [key, shorthand] of [
    ["__beforeLoadContext", "b"],
    ["loaderData", "l"],
    ["error", "e"],
    ["ssr", "ssr"]
  ])
    if (match[key] !== undefined)
      dehydratedMatch[shorthand] = match[key];
  if (match._notFound)
    dehydratedMatch.g = true;
  return dehydratedMatch;
}
function disposeSerializationSafely(dispose) {
  try {
    dispose?.();
  } catch (err) {
    console.error("Error disposing SSR serialization:", err);
  }
}
function notifyAndClearListeners(listeners, errorMessage, arg) {
  const pending = listeners.slice();
  listeners.length = 0;
  for (const listener of pending)
    try {
      listener(arg);
    } catch (error) {
      console.error(errorMessage, error);
    }
}
var isProd = true;
var MANIFEST_CACHE_SIZE = 100;
var manifestCaches = /* @__PURE__ */ new WeakMap;
function getManifestCache(manifest) {
  const cache = manifestCaches.get(manifest);
  if (cache)
    return cache;
  const newCache = createSieveCache(MANIFEST_CACHE_SIZE);
  manifestCaches.set(manifest, newCache);
  return newCache;
}
function getInlineCssForPreparedRoutes(manifest, preparedRoutes) {
  const styles = manifest.inlineCss?.styles;
  const hrefs = preparedRoutes.inlineCssHrefs;
  if (!styles || !hrefs?.length)
    return;
  let css = "";
  for (const href of hrefs)
    css += styles[href];
  return css;
}
function getInlineCssAssetForPreparedRoutes(manifest, preparedRoutes) {
  const css = getInlineCssForPreparedRoutes(manifest, preparedRoutes);
  return css === undefined ? undefined : createInlineCssStyleAsset(css);
}
function getMatchedRoutesCacheKey(matches) {
  let cacheKey = "";
  for (let i = 0;i < matches.length; i++)
    cacheKey += (i === 0 ? "" : "\x00") + matches[i].routeId;
  return cacheKey;
}
function getPreparedMatchedManifestRoutes(manifest, matches, cacheKey) {
  if (isProd) {
    const cached = getManifestCache(manifest).get(cacheKey);
    if (cached)
      return cached;
  }
  const preparedRoutes = prepareMatchedManifestRoutes(manifest, matches);
  if (isProd)
    getManifestCache(manifest).set(cacheKey, preparedRoutes);
  return preparedRoutes;
}
function prepareMatchedManifestRoutes(manifest, matches) {
  const inlineStyles = manifest.inlineCss?.styles;
  const routes = {};
  if (!inlineStyles) {
    for (const match of matches) {
      const route = manifest.routes[match.routeId];
      if (route)
        routes[match.routeId] = route;
    }
    return {
      routes,
      hasStrippedRoutes: false
    };
  }
  const inlineCssHrefs = [];
  const seenInlineCssHrefs = /* @__PURE__ */ new Set;
  let hasStrippedRoutes = false;
  for (const match of matches) {
    const routeId = match.routeId;
    const route = manifest.routes[routeId];
    if (!route)
      continue;
    const nextRoute = stripInlinedStylesheetAssetsFromRoute(inlineStyles, route, inlineCssHrefs, seenInlineCssHrefs);
    if (nextRoute !== route)
      hasStrippedRoutes = true;
    routes[routeId] = nextRoute;
  }
  return {
    routes,
    hasStrippedRoutes,
    ...inlineCssHrefs.length ? { inlineCssHrefs } : {}
  };
}
function stripInlinedStylesheetAssetsFromRoute(inlineStyles, route, inlineCssHrefs, seenInlineCssHrefs) {
  const css = route.css;
  if (!css)
    return route;
  if (css.length === 0) {
    const nextRoute = { ...route };
    delete nextRoute.css;
    return nextRoute;
  }
  let cssLinks;
  for (let i = 0;i < css.length; i++) {
    const link = css[i];
    const href = getStylesheetHref(link);
    if (inlineStyles[href] === undefined) {
      if (cssLinks)
        cssLinks.push(link);
      continue;
    }
    if (!seenInlineCssHrefs.has(href)) {
      seenInlineCssHrefs.add(href);
      inlineCssHrefs.push(href);
    }
    if (!cssLinks)
      cssLinks = css.slice(0, i);
  }
  if (!cssLinks)
    return route;
  if (cssLinks.length > 0)
    return {
      ...route,
      css: cssLinks
    };
  const nextRoute = { ...route };
  delete nextRoute.css;
  return nextRoute;
}
function hasRouteAssets(route) {
  return !!route.scripts?.length || !!route.css?.length;
}
function hasRequestAssets(assets) {
  return !!assets && (!!assets.preloads?.length || hasRouteAssets(assets));
}
function mergeRequestAssetsIntoRootRoute(rootRoute, requestAssets) {
  const preloads = requestAssets?.preloads?.length ? [...requestAssets.preloads, ...rootRoute?.preloads ?? []] : rootRoute?.preloads;
  const scripts = requestAssets?.scripts?.length ? [...requestAssets.scripts, ...rootRoute?.scripts ?? []] : rootRoute?.scripts;
  const cssLinks = requestAssets?.css?.length ? [...requestAssets.css, ...rootRoute?.css ?? []] : rootRoute?.css;
  return {
    ...rootRoute ?? {},
    ...preloads?.length ? { preloads } : {},
    ...scripts?.length ? { scripts } : {},
    ...cssLinks?.length ? { css: cssLinks } : {}
  };
}
function composeManifest(scriptFormat, inlineStyle, routes, requestAssets) {
  const base = {
    ...scriptFormat ? { scriptFormat } : {},
    ...inlineStyle ? { inlineStyle } : {},
    routes
  };
  if (!hasRequestAssets(requestAssets))
    return base;
  return {
    ...base,
    routes: {
      ...routes,
      [rootRouteId]: mergeRequestAssetsIntoRootRoute(routes[rootRouteId], requestAssets)
    }
  };
}
function attachRouterServerSsrUtils({ router, manifest, getRequestAssets }) {
  let memoizedPreparedManifest;
  router.ssr = { get manifest() {
    if (!manifest)
      return manifest;
    const requestAssets = getRequestAssets?.();
    const hasAssets = hasRequestAssets(requestAssets);
    if (!hasAssets && !manifest.inlineCss)
      return manifest;
    let inlineCssAsset;
    let routes = manifest.routes;
    if (manifest.inlineCss) {
      const matches = _getRenderedMatches(router.stores.matches.get());
      const cacheKey = getMatchedRoutesCacheKey(matches);
      if (memoizedPreparedManifest?.cacheKey === cacheKey) {
        inlineCssAsset = memoizedPreparedManifest.inlineCssAsset;
        routes = memoizedPreparedManifest.routes;
      } else {
        const preparedManifest = getPreparedMatchedManifestRoutes(manifest, matches, cacheKey);
        inlineCssAsset = getInlineCssAssetForPreparedRoutes(manifest, preparedManifest);
        if (preparedManifest.hasStrippedRoutes)
          routes = {
            ...manifest.routes,
            ...preparedManifest.routes
          };
        memoizedPreparedManifest = {
          cacheKey,
          inlineCssAsset,
          routes
        };
      }
    }
    return composeManifest(manifest.scriptFormat, inlineCssAsset, routes, hasAssets ? requestAssets : undefined);
  } };
  let dehydrationPhase = "idle";
  let renderFinished = false;
  const renderFinishedListeners = [];
  const cleanupListeners = [];
  let cleanupStarted = false;
  let settled = false;
  let disposeSerialization;
  const hydrationScripts = createHydrationScripts(router.options.ssr?.nonce);
  const serverSsr = {
    hydrationScripts,
    dehydrate: async (opts) => {
      if (dehydrationPhase !== "idle") {
        if (false)
          ;
        invariant();
      }
      opts?.signal?.throwIfAborted();
      dehydrationPhase = "started";
      let matchesToDehydrate = _getRenderedMatches(router.stores.matches.get());
      if (router.isShell())
        matchesToDehydrate = matchesToDehydrate.slice(0, 1);
      const matches = matchesToDehydrate.map(dehydrateMatch);
      let manifestToDehydrate = undefined;
      if (manifest) {
        const cacheKey = getMatchedRoutesCacheKey(matchesToDehydrate);
        const preparedManifest = getPreparedMatchedManifestRoutes(manifest, matchesToDehydrate, cacheKey);
        manifestToDehydrate = composeManifest(manifest.scriptFormat, preparedManifest.inlineCssHrefs ? createInlineCssPlaceholderAsset() : undefined, preparedManifest.routes, opts?.requestAssets);
      }
      const dehydratedRouter = {
        manifest: manifestToDehydrate,
        matches
      };
      const dehydrate = router.options.dehydrate;
      const dehydratedData = dehydrate ? opts?.signal ? await waitForReason(dehydrate.call(router.options), opts.signal) : await dehydrate.call(router.options) : undefined;
      opts?.signal?.throwIfAborted();
      if (cleanupStarted)
        return;
      if (dehydratedData !== undefined)
        dehydratedRouter.dehydratedData = dehydratedData;
      const trackPlugins = { didRun: false };
      const serializationAdapters = router.options.serializationAdapters;
      const plugins = serializationAdapters ? [...serializationAdapters.map((adapter) => /* @__PURE__ */ makeSsrSerovalPlugin(adapter, trackPlugins)), ...ssrSerovalPlugins] : ssrSerovalPlugins;
      let serializationCompleteSignaled = false;
      let initialSerialized = false;
      const completeScriptSerialization = (result) => {
        if (serializationCompleteSignaled || cleanupStarted)
          return;
        serializationCompleteSignaled = true;
        const dispose = disposeSerialization;
        disposeSerialization = undefined;
        if (result === true) {
          settled = true;
          hydrationScripts.finish();
        } else if (result)
          hydrationScripts.fail(result.error);
        if (dispose)
          queueMicrotask(() => disposeSerializationSafely(dispose));
      };
      let synchronousFailure;
      const dispose = crossSerializeStream(dehydratedRouter, {
        refs: /* @__PURE__ */ new Map,
        plugins,
        onSerialize: (data, initial) => {
          if (serializationCompleteSignaled || cleanupStarted)
            return;
          initialSerialized ||= initial;
          if (!hydrationScripts.pushSerializedSource(data, initial, trackPlugins.didRun))
            completeScriptSerialization(false);
        },
        onError: (err) => {
          if (serializationCompleteSignaled || cleanupStarted)
            return;
          console.error("Serialization error:", err);
          synchronousFailure = { error: err };
          completeScriptSerialization({ error: err });
        },
        scopeId: "tsr",
        onDone: () => {
          if (initialSerialized)
            completeScriptSerialization(true);
        }
      });
      if (cleanupStarted || serializationCompleteSignaled)
        disposeSerializationSafely(dispose);
      else
        disposeSerialization = dispose;
      if (synchronousFailure)
        throw synchronousFailure.error;
    },
    onRenderFinished: (listener) => {
      if (cleanupStarted)
        return;
      if (renderFinished) {
        try {
          listener();
        } catch (error) {
          console.error("Error in render finished listener:", error);
        }
        return;
      }
      renderFinishedListeners.push(listener);
    },
    onCleanup: (listener) => {
      if (cleanupStarted) {
        try {
          listener(settled);
        } catch (error) {
          console.error("Error in SSR cleanup listener:", error);
        }
        return;
      }
      cleanupListeners.push(listener);
    },
    setRenderFinished: () => {
      if (cleanupStarted || renderFinished)
        return;
      renderFinished = true;
      hydrationScripts.liftBarrier();
      notifyAndClearListeners(renderFinishedListeners, "Error in render finished listener:", undefined);
    },
    disableHydration: () => {
      if (cleanupStarted || dehydrationPhase === "disabled")
        return;
      if (dehydrationPhase !== "idle") {
        if (false)
          ;
        invariant();
      }
      hydrationScripts.disableHydration();
      dehydrationPhase = "disabled";
    },
    takeInitialHydrationScriptTags: hydrationScripts.takeInitialHydrationScriptTags,
    cleanup() {
      if (cleanupStarted)
        return;
      cleanupStarted = true;
      hydrationScripts.cleanup();
      const dispose = disposeSerialization;
      disposeSerialization = undefined;
      disposeSerializationSafely(dispose);
      notifyAndClearListeners(cleanupListeners, "Error in SSR cleanup listener:", settled);
      renderFinishedListeners.length = 0;
      router.ssr = undefined;
      router.serverSsr = undefined;
    }
  };
  router.serverSsr = serverSsr;
  for (const listener of router.serverSsrLifecycle?.onServerSsrAttach ?? [])
    try {
      listener(serverSsr);
    } catch (err) {
      console.error("SSR attach listener error:", err);
    }
}
function getNormalizedURL(url, base) {
  const rawUrl = typeof url === "string" ? new URL(url.replace("\\", "%5C"), base) : url;
  const handledProtocolRelativeURL = rawUrl.pathname.startsWith("//");
  const decodedPathname = decodePath(handledProtocolRelativeURL ? rawUrl.pathname.replace(/^\/+/, "/") : rawUrl.pathname);
  const searchParams = new URLSearchParams(rawUrl.search);
  const normalizedHref = decodedPathname + (searchParams.size > 0 ? "?" : "") + searchParams.toString() + rawUrl.hash;
  return {
    url: new URL(normalizedHref, rawUrl.origin),
    handledProtocolRelativeURL
  };
}

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/handlerCallback.js
function isSsrResponse(value) {
  if (typeof value !== "object" || value === null || !("response" in value) || !(value.response instanceof Response) || !("serverSsrCleanup" in value))
    return false;
  if (value.serverSsrCleanup === "none")
    return true;
  return value.serverSsrCleanup === "stream" && "dispose" in value && typeof value.dispose === "function";
}
function normalizeSsrResponse(result) {
  if (result instanceof Response)
    return {
      response: result,
      serverSsrCleanup: "none"
    };
  if (isSsrResponse(result))
    return result;
  throw new TypeError("Expected a Response from the SSR handler");
}
function cancelResponseBody(response, reason) {
  const body = response.body;
  if (!body)
    return;
  body.cancel(reason).catch(console.error);
}
function disposeSsrResponse(result, reason) {
  const response = normalizeSsrResponse(result);
  if (response.serverSsrCleanup === "stream")
    response.dispose(reason);
  else
    cancelResponseBody(response.response, reason);
}
function getSsrStatus(router) {
  return router._serverResult?.type === "render" ? router._serverResult.status : 200;
}
function createSsrStreamResponse(router, response) {
  const body = response.body;
  if (!body)
    throw new Error("Invariant failed: SSR stream response requires a body");
  return {
    response,
    serverSsrCleanup: "stream",
    dispose(reason) {
      router.serverSsr?.cleanup();
      body.cancel(reason).catch(() => {});
    }
  };
}
function bindSsrResponseToRequest(router, result, signal) {
  const ssrResponse = normalizeSsrResponse(result);
  if (ssrResponse.serverSsrCleanup !== "stream") {
    if (signal.aborted)
      disposeSsrResponse(result, signal.reason);
    return ssrResponse;
  }
  const abort = () => {
    disposeSsrResponse(ssrResponse, signal.reason);
  };
  if (signal.aborted) {
    abort();
    return ssrResponse;
  }
  const serverSsr = router?.serverSsr;
  if (serverSsr?.hydrationScripts.requestSignal === signal) {
    serverSsr.onCleanup(() => {
      if (signal.aborted)
        abort();
    });
    return ssrResponse;
  }
  signal.addEventListener("abort", abort, { once: true });
  if (!serverSsr)
    return ssrResponse;
  serverSsr.onCleanup(() => {
    signal.removeEventListener("abort", abort);
  });
  return ssrResponse;
}
function stripSsrResponseBody(result, reason) {
  const ssrResponse = normalizeSsrResponse(result);
  disposeSsrResponse(ssrResponse, reason);
  return {
    response: new Response(null, ssrResponse.response),
    serverSsrCleanup: "none"
  };
}
function defineHandlerCallback(handler) {
  return handler;
}

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/server.js
init_await_signal();

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/transformStreamWithRouter.js
var DEFAULT_SERIALIZATION_TIMEOUT_MS = 60000;
var MIN_APPLICATION_STRING_CHUNK_BYTES = 256;
var MAX_APPLICATION_STRING_CHUNK_BYTES = 65536;
var ApplicationPhase = {
  BeforeBoundary: 0,
  Merge: 1,
  HeldClose: 2,
  PassThrough: 3
};
function releaseReader(reader) {
  try {
    reader.releaseLock();
  } catch {}
}
function cancelReader(reader, reason) {
  const cancelled = reader.cancel(reason).catch(() => {});
  releaseReader(reader);
  return cancelled;
}
function finalizeSsrStream(kind, reason, controller, reader, serverSsr, onAbort) {
  try {
    if (kind === "complete")
      controller.close();
    else if (kind === "failure")
      controller.error(reason);
  } catch {}
  const aborted = kind !== "complete";
  if (aborted)
    try {
      onAbort?.(reason);
    } catch {}
  const readerDone = aborted ? cancelReader(reader, reason) : releaseReader(reader);
  serverSsr.cleanup();
  return readerDone;
}
function getLifetimeMs(opts) {
  return opts?.lifetimeMs ?? (opts?.timeoutMs ?? DEFAULT_SERIALIZATION_TIMEOUT_MS) * 2;
}
function createCleanupAbortError() {
  const error = /* @__PURE__ */ new Error("SSR stream transform aborted by router SSR cleanup");
  error.name = "AbortError";
  return error;
}
function listenForAbort(signal, onAbort) {
  if (!signal)
    return;
  const listener = () => onAbort(signal.reason);
  signal.addEventListener("abort", listener, { once: true });
  return () => signal.removeEventListener("abort", listener);
}
function setUnrefTimeout(callback, timeoutMs) {
  const handle = setTimeout(callback, timeoutMs);
  handle.unref?.();
  return handle;
}
function armStreamLifecycle(serverSsr, opts, isTerminal, terminate) {
  const signal = opts?.signal;
  let lifetimeTimeoutHandle;
  let stopAbortListener;
  const disarm = () => {
    stopAbortListener?.();
    stopAbortListener = undefined;
    if (signal && serverSsr.hydrationScripts.requestSignal === signal)
      serverSsr.hydrationScripts.requestSignal = undefined;
    if (lifetimeTimeoutHandle !== undefined) {
      clearTimeout(lifetimeTimeoutHandle);
      lifetimeTimeoutHandle = undefined;
    }
  };
  const lifetimeMs = getLifetimeMs(opts);
  lifetimeTimeoutHandle = setUnrefTimeout(() => {
    if (isTerminal())
      return;
    const error = /* @__PURE__ */ new Error("Stream lifetime exceeded");
    console.warn(`SSR stream transform exceeded maximum lifetime (${lifetimeMs}ms), forcing cleanup`);
    terminate("failure", error);
  }, lifetimeMs);
  stopAbortListener = listenForAbort(signal, (reason) => {
    terminate("failure", reason);
  });
  if (signal)
    serverSsr.hydrationScripts.requestSignal = signal;
  serverSsr.onCleanup(() => {
    if (!isTerminal())
      terminate("failure", createCleanupAbortError());
  });
  return disarm;
}
function cleanupFailedStreamCreation(serverSsr, onAbort, error) {
  try {
    onAbort?.(error);
  } catch {}
  serverSsr.cleanup();
}
function encodeStringSource(value, offset) {
  const remaining = value.length - offset;
  const capacity = Math.min(MAX_APPLICATION_STRING_CHUNK_BYTES, Math.max(MIN_APPLICATION_STRING_CHUNK_BYTES, Math.min(value.length, remaining * 3)));
  const output = new Uint8Array(capacity);
  const { read, written } = encodeIntoBoundedChunk(value, offset, output);
  return {
    bytes: written === output.length ? output : output.subarray(0, written),
    read
  };
}
function transformReadableStreamWithRouter(router, appStream, opts) {
  const serverSsr = router.serverSsr;
  if (!serverSsr)
    throw new Error("Invariant failed: router.serverSsr is required");
  const hydrationScripts = serverSsr.hydrationScripts;
  let reader;
  try {
    reader = appStream.getReader();
  } catch (error) {
    cleanupFailedStreamCreation(serverSsr, opts?.onAbort, error);
    throw error;
  }
  try {
    opts?.signal?.throwIfAborted();
    if (hydrationScripts.reserveFastPath())
      return makeMergeStream(serverSsr, reader, undefined, opts);
    const hydrationOutput = hydrationScripts.claimOutput();
    if (hydrationOutput.state === HydrationScriptOutputState.Failed)
      throw hydrationOutput.error;
    return makeMergeStream(serverSsr, reader, hydrationOutput, opts);
  } catch (error) {
    cancelReader(reader, error);
    cleanupFailedStreamCreation(serverSsr, opts?.onAbort, error);
    throw error;
  }
}
function makeMergeStream(serverSsr, reader, hydrationOutput, opts) {
  const hydrationScripts = serverSsr.hydrationScripts;
  let controller;
  let terminal = false;
  let appDone = false;
  let applicationPhase = hydrationOutput ? ApplicationPhase.BeforeBoundary : ApplicationPhase.PassThrough;
  let insertionBoundary = false;
  let stopHydrationOutputListener;
  let appReadPending = false;
  let settledAppRead;
  let appBytes;
  let appOffset = 0;
  let documentCloseIndex;
  let appString;
  let appStringOffset = 0;
  const useScriptCloseSafePoints = opts?.rendererSafePoint === "script-close";
  const useRecordEndSafePoints = opts?.rendererSafePoint === "record-end";
  let barrierMatcher;
  let safePointMatcher;
  let closeCarry;
  let wakeResolve;
  let disarmLifecycle = () => {};
  function waitForWake() {
    return new Promise((resolve) => {
      wakeResolve = resolve;
    });
  }
  function wakePump() {
    const resolve = wakeResolve;
    wakeResolve = undefined;
    resolve?.();
  }
  function enqueueAppBytes(value) {
    if (value.length === 0)
      return false;
    controller.enqueue(value);
    return true;
  }
  function finishAppChunk() {
    appBytes = undefined;
    documentCloseIndex = undefined;
    if (appString === undefined && useRecordEndSafePoints && closeCarry === undefined)
      insertionBoundary = true;
  }
  function emitAppRange(end, safePoint, finishCurrentChunk = end === appBytes.length) {
    const value = appBytes;
    const output = appOffset === 0 && end === value.length ? value : value.subarray(appOffset, end);
    appOffset = end;
    if (safePoint)
      insertionBoundary = true;
    if (finishCurrentChunk)
      finishAppChunk();
    return enqueueAppBytes(output);
  }
  function loadNextAppStringChunk() {
    const value = appString;
    const encoded = encodeStringSource(value, appStringOffset);
    appStringOffset += encoded.read;
    appBytes = encoded.bytes;
    appOffset = 0;
    if (appStringOffset === value.length)
      appString = undefined;
  }
  function processUntilBarrier() {
    const value = appBytes;
    if (!hydrationScripts.isInitialTaken())
      return emitAppRange(value.length, false);
    const matchEnd = advanceByteMatcher(barrierMatcher ??= {
      pattern: HYDRATION_SCRIPT_BOUNDARY_BYTES,
      anchorIndex: HYDRATION_SCRIPT_BOUNDARY_ANCHOR_INDEX,
      matched: 0
    }, value, appOffset);
    if (matchEnd === undefined)
      return emitAppRange(value.length, false);
    applicationPhase = ApplicationPhase.Merge;
    hydrationScripts.liftBarrier();
    return emitAppRange(matchEnd, true);
  }
  function enterHeldClose(consumed, prefix) {
    appOffset = consumed;
    applicationPhase = ApplicationPhase.HeldClose;
    if (safePointMatcher)
      safePointMatcher.matched = 0;
    insertionBoundary = true;
    if (appOffset === appBytes.length)
      finishAppChunk();
    return prefix ? enqueueAppBytes(prefix) : false;
  }
  function holdDocumentClose(matchStart) {
    const value = appBytes;
    return enterHeldClose(matchStart + DOCUMENT_CLOSE_BYTES.length, matchStart === appOffset ? undefined : value.subarray(appOffset, matchStart));
  }
  function processUntilSafePoint(endIndex) {
    const matchEnd = findSafePointEnd(appBytes, appOffset, endIndex);
    if (matchEnd === undefined)
      return false;
    return emitAppRange(matchEnd, true);
  }
  function findSafePointEnd(value, startIndex, endIndex) {
    const hydrationState = hydrationOutput.state;
    if (endIndex === startIndex || hydrationState === HydrationScriptOutputState.Done)
      return;
    const scanValue = endIndex === value.length ? value : value.subarray(0, endIndex);
    const matcher = safePointMatcher ??= {
      pattern: SCRIPT_CLOSE_BYTES,
      anchorIndex: SCRIPT_CLOSE_ANCHOR_INDEX,
      matched: 0
    };
    const waiting = hydrationState === HydrationScriptOutputState.Waiting;
    const matchEnd = advanceByteMatcher(matcher, scanValue, startIndex, waiting);
    if (matchEnd === undefined)
      return;
    if (waiting)
      matcher.matched = 0;
    return matchEnd;
  }
  function processCloseCarry() {
    const value = appBytes;
    const carry = closeCarry;
    const headLength = Math.min(value.length - appOffset, DOCUMENT_CLOSE_BYTES.length);
    const combined = new Uint8Array(carry.length + headLength);
    combined.set(carry);
    combined.set(value.subarray(appOffset, appOffset + headLength), carry.length);
    const matchStart = findExactBytes(combined, DOCUMENT_CLOSE_BYTES, 0, DOCUMENT_CLOSE_ANCHOR_INDEX);
    const partial = matchStart < 0 ? getExactBytesPrefixAtEnd(combined, DOCUMENT_CLOSE_BYTES) : undefined;
    const safeEnd = matchStart >= 0 ? matchStart : partial ?? combined.length;
    if (useScriptCloseSafePoints) {
      const safePointEnd = findSafePointEnd(combined, 0, safeEnd);
      if (safePointEnd !== undefined) {
        appOffset += safePointEnd - carry.length;
        closeCarry = undefined;
        insertionBoundary = true;
        if (appOffset === value.length)
          finishAppChunk();
        return enqueueAppBytes(combined.subarray(0, safePointEnd));
      }
    }
    if (matchStart >= 0) {
      closeCarry = undefined;
      return enterHeldClose(appOffset + matchStart + DOCUMENT_CLOSE_BYTES.length - carry.length, matchStart === 0 ? undefined : combined.subarray(0, matchStart));
    }
    closeCarry = partial === undefined ? undefined : combined.slice(partial);
    appOffset += headLength;
    return enqueueAppBytes(safeEnd === combined.length ? combined : combined.subarray(0, safeEnd));
  }
  function processUntilDocumentClose() {
    const value = appBytes;
    if (closeCarry) {
      if (processCloseCarry())
        return true;
      if (applicationPhase === ApplicationPhase.HeldClose)
        return false;
      if (appOffset >= value.length) {
        finishAppChunk();
        return false;
      }
    }
    const matchStart = documentCloseIndex ??= findExactBytes(value, DOCUMENT_CLOSE_BYTES, appOffset, DOCUMENT_CLOSE_ANCHOR_INDEX);
    if (matchStart >= 0) {
      if (useScriptCloseSafePoints && processUntilSafePoint(matchStart))
        return true;
      return holdDocumentClose(matchStart);
    }
    const partial = getExactBytesPrefixAtEnd(value, DOCUMENT_CLOSE_BYTES, appOffset);
    const safeEnd = partial ?? value.length;
    if (useScriptCloseSafePoints && processUntilSafePoint(safeEnd))
      return true;
    closeCarry = partial === undefined ? undefined : value.slice(partial);
    return emitAppRange(safeEnd, false, true);
  }
  function processAppChunk() {
    if (appOffset >= appBytes.length) {
      finishAppChunk();
      return false;
    }
    insertionBoundary = false;
    if (applicationPhase === ApplicationPhase.BeforeBoundary)
      return processUntilBarrier();
    if (applicationPhase === ApplicationPhase.Merge)
      return processUntilDocumentClose();
    const value = appBytes;
    if (useScriptCloseSafePoints && processUntilSafePoint(value.length))
      return true;
    return emitAppRange(value.length, false);
  }
  function terminate(kind, reason) {
    if (terminal)
      return;
    terminal = true;
    stopHydrationOutputListener?.();
    stopHydrationOutputListener = undefined;
    disarmLifecycle();
    settledAppRead = undefined;
    appBytes = undefined;
    documentCloseIndex = undefined;
    appString = undefined;
    closeCarry = undefined;
    wakePump();
    return finalizeSsrStream(kind, reason, controller, reader, serverSsr, opts?.onAbort);
  }
  function startAppRead() {
    if (appReadPending || settledAppRead || terminal)
      return;
    appReadPending = true;
    reader.read().then((result) => {
      appReadPending = false;
      if (!terminal) {
        if (result.done)
          acceptAppRead(result);
        else
          settledAppRead = result;
        wakePump();
      }
    }, (error) => {
      appReadPending = false;
      if (!terminal)
        handlePumpError(error);
    });
  }
  function acceptAppRead(result) {
    if (result.done) {
      appDone = true;
      insertionBoundary = closeCarry === undefined;
      hydrationScripts.startSerializationTimeout(opts?.timeoutMs ?? DEFAULT_SERIALIZATION_TIMEOUT_MS);
      serverSsr.setRenderFinished();
      return;
    }
    const value = result.value;
    if (typeof value === "string") {
      if (value.length === 0)
        return;
      appString = value;
      appStringOffset = 0;
      insertionBoundary = false;
      loadNextAppStringChunk();
      return;
    }
    if (value.byteLength === 0)
      return;
    appBytes = value;
    appOffset = 0;
    insertionBoundary = false;
  }
  async function loadNextAppChunk() {
    if (appString !== undefined) {
      loadNextAppStringChunk();
      return;
    }
    if (settledAppRead) {
      const settled = settledAppRead;
      settledAppRead = undefined;
      acceptAppRead(settled);
      return;
    }
    if (!(applicationPhase !== ApplicationPhase.BeforeBoundary && insertionBoundary && hydrationOutput.state !== HydrationScriptOutputState.Done) && !appReadPending) {
      const result = await reader.read();
      if (terminal)
        return;
      acceptAppRead(result);
      return;
    }
    const wake = waitForWake();
    startAppRead();
    await wake;
  }
  async function pumpPassThrough() {
    try {
      for (;; ) {
        if (appBytes) {
          const remainder = appOffset === 0 ? appBytes : appBytes.subarray(appOffset);
          appBytes = undefined;
          if (enqueueAppBytes(remainder))
            return;
          continue;
        }
        if (appString !== undefined) {
          loadNextAppStringChunk();
          continue;
        }
        if (appDone) {
          terminate("complete");
          return;
        }
        if (appReadPending) {
          await waitForWake();
          continue;
        }
        let result = settledAppRead;
        if (result)
          settledAppRead = undefined;
        else {
          result = await reader.read();
          if (terminal)
            return;
        }
        if (result.done || typeof result.value === "string") {
          acceptAppRead(result);
          continue;
        }
        if (result.value.byteLength > 0) {
          controller.enqueue(result.value);
          return;
        }
      }
    } catch (error) {
      handlePumpError(error);
    }
  }
  async function pump() {
    const output = hydrationOutput;
    while (!terminal) {
      const hydrationState = output.state;
      if (hydrationState === HydrationScriptOutputState.Active) {
        controller.enqueue(output.pullChunk());
        return;
      }
      if (applicationPhase !== ApplicationPhase.BeforeBoundary && insertionBoundary && hydrationState === HydrationScriptOutputState.Ready) {
        if (!appDone && !appBytes && appString === undefined)
          startAppRead();
        controller.enqueue(output.pullChunk());
        return;
      }
      if (applicationPhase === ApplicationPhase.Merge && hydrationState === HydrationScriptOutputState.Done && closeCarry === undefined && hydrationScripts.reserveFastPath(output)) {
        applicationPhase = ApplicationPhase.PassThrough;
        stopHydrationOutputListener?.();
        stopHydrationOutputListener = undefined;
        return pumpPassThrough();
      }
      if (appBytes) {
        if (processAppChunk())
          return;
        continue;
      }
      if (appDone) {
        if (applicationPhase === ApplicationPhase.BeforeBoundary) {
          hydrationScripts.skipInitialTake();
          applicationPhase = ApplicationPhase.Merge;
          insertionBoundary = true;
          continue;
        }
        if (closeCarry) {
          const carry = closeCarry;
          closeCarry = undefined;
          insertionBoundary = true;
          if (enqueueAppBytes(carry))
            return;
          continue;
        }
        if (hydrationState === HydrationScriptOutputState.Waiting) {
          await waitForWake();
          continue;
        }
        if (applicationPhase === ApplicationPhase.HeldClose) {
          controller.enqueue(DOCUMENT_CLOSE_BYTES.slice());
          terminate("complete");
          return;
        }
        terminate("complete");
        return;
      }
      await loadNextAppChunk();
    }
  }
  function handlePumpError(error) {
    if (terminal)
      return;
    console.error("Error processing appStream:", error);
    terminate("failure", error);
  }
  const stream = new ReadableStream({
    start(c) {
      controller = c;
    },
    pull() {
      return applicationPhase === ApplicationPhase.PassThrough ? pumpPassThrough() : pump().catch(handlePumpError);
    },
    cancel(reason) {
      return terminate("cancel", reason);
    }
  });
  if (hydrationOutput)
    stopHydrationOutputListener = hydrationOutput.subscribe(() => {
      if (hydrationOutput.state === HydrationScriptOutputState.Failed) {
        terminate("failure", hydrationOutput.error);
        return;
      }
      wakePump();
    });
  disarmLifecycle = armStreamLifecycle(serverSsr, opts, () => terminal, terminate);
  return stream;
}

// examples/tanstack-start-solid/node_modules/@tanstack/router-core/dist/esm/ssr/server.js
init_seroval_plugins();
init_RawStreamRPCPlugin();

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/ssr/renderOptions.js
var pluginCache = new WeakMap;
function getPlugin(adapter) {
  let plugin = pluginCache.get(adapter);
  if (!plugin) {
    plugin = makeSsrSerovalPlugin(adapter);
    pluginCache.set(adapter, plugin);
  }
  return plugin;
}
function getSolidRenderOptions(router) {
  return {
    nonce: router.options.ssr?.nonce,
    plugins: router.options.serializationAdapters?.map(getPlugin)
  };
}

// examples/tanstack-start-solid/node_modules/@tanstack/solid-router/dist/source/ssr/renderRouterToStream.jsx
var renderRouterToStream = async ({
  request,
  router,
  responseHeaders,
  children
}) => {
  const signal = request.signal;
  if (signal.aborted) {
    router.serverSsr?.cleanup();
    throw signal.reason;
  }
  try {
    const docType = ssr("<!DOCTYPE html>");
    const stream = renderToStream(() => [docType, children()], getSolidRenderOptions(router));
    const {
      readable,
      writable
    } = new TransformStream;
    const rendererAbort = isbot(request.headers.get("User-Agent")) ? new AbortController : undefined;
    const responseStream = transformReadableStreamWithRouter(router, readable, {
      rendererSafePoint: "record-end",
      signal,
      onAbort: rendererAbort ? (reason) => rendererAbort.abort(reason) : undefined
    });
    if (rendererAbort) {
      await waitForReason(stream, rendererAbort.signal);
    }
    Promise.resolve(stream.pipeTo(writable)).catch((error) => {
      console.error("Error in Solid render stream:", error);
      writable.abort(error).catch(() => {});
    });
    return createSsrStreamResponse(router, new Response(responseStream, {
      status: getSsrStatus(router),
      headers: responseHeaders
    }));
  } catch (error) {
    router.serverSsr?.cleanup();
    throw error;
  }
};
// examples/tanstack-start-solid/node_modules/@tanstack/solid-start-server/dist/esm/defaultStreamHandler.js
var defaultStreamHandler2 = defineHandlerCallback(({ request, router, responseHeaders }) => renderRouterToStream({
  request,
  router,
  responseHeaders,
  children: () => createComponent(StartServer, { router })
}));

// examples/tanstack-start-solid/node_modules/@tanstack/start-server-core/dist/esm/headers.js
init_dist3();
function getSetCookieValues(headers) {
  const headersWithSetCookie = headers;
  if (typeof headersWithSetCookie.getSetCookie === "function")
    return headersWithSetCookie.getSetCookie();
  const value = headers.get("set-cookie");
  return value ? splitSetCookieString(value) : [];
}

// examples/tanstack-start-solid/node_modules/@tanstack/start-server-core/dist/esm/internal-request-response.js
init_esm2();
init_dist3();
import { AsyncLocalStorage } from "async_hooks";
var GLOBAL_EVENT_STORAGE_KEY = Symbol.for("tanstack-start:event-storage");
var globalObj = globalThis;
if (!globalObj[GLOBAL_EVENT_STORAGE_KEY])
  globalObj[GLOBAL_EVENT_STORAGE_KEY] = new AsyncLocalStorage;
var eventStorage = globalObj[GLOBAL_EVENT_STORAGE_KEY];
var PROTECTED_RESPONSE_HEADERS = Symbol.for("tanstack-start:protected-response-headers");
function getProtectedResponseHeaders(response) {
  return response[PROTECTED_RESPONSE_HEADERS];
}
function installProtectedResponseHeaders(response, headers) {
  Object.defineProperty(response, PROTECTED_RESPONSE_HEADERS, {
    value: headers,
    configurable: true
  });
}
function transferResponseProtocol(source, target) {
  const protectedHeaders = getProtectedResponseHeaders(source);
  if (protectedHeaders && getProtectedResponseHeaders(target) !== protectedHeaders)
    installProtectedResponseHeaders(target, protectedHeaders);
}
function transferResponseMetadata(source, target) {
  transferResponseProtocol(source, target);
  const event = eventStorage.getStore();
  const appliedHeaderAppends = event?.responseHeaderAppends?.get(source);
  if (appliedHeaderAppends)
    event.responseHeaderAppends.set(target, appliedHeaderAppends);
}
function sanitizeStatusMessage(statusMessage) {
  return statusMessage.replace(/[^\t\x20-\x7e]/g, "");
}
function sanitizeStatusCode(statusCode) {
  const code = typeof statusCode === "string" ? Number(statusCode) : statusCode;
  if (code === undefined || !Number.isInteger(code) || code < 200 || code > 599)
    return;
  return code;
}
function getObjectProperty(value, key) {
  if (typeof value === "object" && value || typeof value === "function")
    return value[key];
}
function getStatusCodeProperty(value, key) {
  const property = getObjectProperty(value, key);
  if (typeof property === "string" || typeof property === "number")
    return property;
}
function getErrorStatus(error) {
  const cause = getObjectProperty(error, "cause");
  return sanitizeStatusCode(getStatusCodeProperty(error, "status") ?? getStatusCodeProperty(error, "statusCode") ?? getStatusCodeProperty(cause, "status") ?? getStatusCodeProperty(cause, "statusCode"));
}
function getErrorStatusText(error) {
  const cause = getObjectProperty(error, "cause");
  const statusText = getObjectProperty(error, "statusText") ?? getObjectProperty(error, "statusMessage") ?? getObjectProperty(cause, "statusText") ?? getObjectProperty(cause, "statusMessage");
  if (typeof statusText === "string")
    return sanitizeStatusMessage(statusText);
}
var GENERATED_BODY_EXCLUDED_HEADERS = /* @__PURE__ */ new Set([
  "connection",
  "content-encoding",
  "content-length",
  "keep-alive",
  "proxy-connection",
  "te",
  "trailer",
  "transfer-encoding"
]);
function isResponse(value) {
  return value instanceof Response || Object.prototype.toString.call(value) === "[object Response]";
}
function getErrorHeaders(error) {
  let init = getObjectProperty(error, "headers");
  if (!init) {
    const cause = getObjectProperty(error, "cause");
    if (isResponse(cause))
      return;
    init = getObjectProperty(cause, "headers");
  }
  if (!init)
    return;
  let headers;
  try {
    headers = new Headers(init);
  } catch {
    return;
  }
  for (const name of GENERATED_BODY_EXCLUDED_HEADERS)
    headers.delete(name);
  return headers;
}
function getDistinctCookieKey(name, options, defaultPath = "") {
  return [
    name,
    options.domain || "",
    options.path ?? defaultPath
  ].join(";");
}
function getDistinctCookieKeyFromHeader(cookie) {
  const parsed = parseSetCookie(cookie);
  return parsed ? getDistinctCookieKey(parsed.name, parsed) : `\x00${cookie}`;
}
function replaceSetCookieValues(headers, cookies) {
  headers.delete("set-cookie");
  for (const cookie of cookies)
    headers.append("set-cookie", cookie);
}
function getCookieKey(state, cookie) {
  const keys = state.setCookieKeys ||= /* @__PURE__ */ new Map;
  let key = keys.get(cookie);
  if (key === undefined) {
    key = getDistinctCookieKeyFromHeader(cookie);
    keys.set(cookie, key);
  }
  return key;
}
function getMergedSetCookieValues(state, currentCookies, cookiesToMerge) {
  if (currentCookies.length === 0)
    return cookiesToMerge;
  const cookieKeysToMerge = /* @__PURE__ */ new Set;
  for (const cookie of cookiesToMerge)
    cookieKeysToMerge.add(getCookieKey(state, cookie));
  return currentCookies.filter((cookie) => !cookieKeysToMerge.has(getCookieKey(state, cookie))).concat(cookiesToMerge);
}
function hasProtectedHeaderChanges(response, protectedHeaders) {
  const headers = response.headers;
  for (const [name, value] of protectedHeaders)
    if (headers.get(name) !== value)
      return true;
  return false;
}
function applyProtectedHeaders(protectedHeaders, headers) {
  for (const [name, value] of protectedHeaders)
    if (value === null)
      headers.delete(name);
    else
      headers.set(name, value);
}
function applyHeaderState(target, state, generatedBody, protectedHeaders, appliedHeaderAppends) {
  let headers = target;
  const mutableHeaders = () => {
    if (headers === target)
      headers = new Headers(target);
    return headers;
  };
  if (state.clearHeaders) {
    for (const name of Array.from(target.keys()))
      if (!protectedHeaders?.has(name))
        mutableHeaders().delete(name);
  }
  if (!state.clearHeaders && state.removedHeaders) {
    for (const name of state.removedHeaders)
      if (!protectedHeaders?.has(name) && headers.has(name))
        mutableHeaders().delete(name);
  }
  for (const [name, value] of state.headers)
    if (name !== "set-cookie" && !protectedHeaders?.has(name) && !(generatedBody && GENERATED_BODY_EXCLUDED_HEADERS.has(name))) {
      let append = state.headerAppends?.get(name);
      if (!append) {
        if (headers.get(name) !== value)
          mutableHeaders().set(name, value);
        continue;
      }
      const applied = appliedHeaderAppends?.get(name);
      const pending = [];
      while (append && append !== applied) {
        pending.push(append.value);
        append = append.previous;
      }
      for (let index = pending.length - 1;index >= 0; index--)
        mutableHeaders().append(name, pending[index]);
    }
  if (state.setCookieBehavior && !protectedHeaders?.has("set-cookie")) {
    const eventSetCookies = getSetCookieValues(state.headers);
    const currentCookies = getSetCookieValues(headers);
    const cookies = state.setCookieBehavior === "replace" ? eventSetCookies : getMergedSetCookieValues(state, currentCookies, eventSetCookies);
    if (cookies.length !== currentCookies.length || cookies.some((cookie, index) => cookie !== currentCookies[index]))
      replaceSetCookieValues(mutableHeaders(), cookies);
  }
  return headers;
}
function canHaveBody(method, status) {
  return method !== "HEAD" && status !== 204 && status !== 205 && status !== 304;
}
function isSerializedResponse(protectedHeaders) {
  return typeof protectedHeaders?.get("content-type") === "string";
}
function getHelperStatus(state, serialized) {
  const status = state?.status;
  if (!serialized || status === undefined || canHaveBody("GET", status))
    return status;
  if (false) {}
}
function getHelperStatusText(state, helperStatus) {
  return helperStatus === state?.status ? state?.statusText : undefined;
}
function cancelDroppedBody(response, reason) {
  try {
    response.body?.cancel(reason).catch(() => {});
  } catch {}
}
function createReconciledResponse(body, status, statusText, headers) {
  try {
    return new Response(body, {
      status,
      statusText,
      headers
    });
  } catch (cause) {
    throw new Error("Unable to reconcile response because its body has already been consumed or locked.", { cause });
  }
}
function finalizeResponse(response, event) {
  return applyResponseState(response, event, event.request.method);
}
function applyResponseState(response, event, method, disposeBody) {
  const protectedHeaders = getProtectedResponseHeaders(response);
  const serialized = isSerializedResponse(protectedHeaders);
  let helperStatus = getHelperStatus(event.responseState, serialized);
  const mustDropBody = !canHaveBody(method, helperStatus ?? response.status) && response.body !== null;
  if (mustDropBody) {
    const reason = method === "HEAD" ? "HEAD body stripped" : "Response body dropped by Start reconciliation";
    if (disposeBody)
      disposeBody(reason);
    else
      cancelDroppedBody(response, reason);
    helperStatus = getHelperStatus(event.responseState, serialized);
  }
  const state = event.responseState;
  if (!state && !mustDropBody) {
    event.currentResponse = response;
    return response;
  }
  const status = helperStatus ?? response.status;
  const statusText = getHelperStatusText(state, helperStatus) ?? response.statusText;
  const statusChanged = status !== response.status;
  const statusTextChanged = statusText !== response.statusText;
  const headers = state ? applyHeaderState(response.headers, state, serialized, protectedHeaders, event.responseHeaderAppends?.get(response)) : response.headers;
  const reconciled = statusChanged || statusTextChanged || mustDropBody || headers !== response.headers ? createReconciledResponse(mustDropBody ? null : response.body, status, statusText, headers) : response;
  if (protectedHeaders && reconciled !== response)
    installProtectedResponseHeaders(reconciled, protectedHeaders);
  return publishResponse(reconciled, event);
}
function publishResponse(response, event) {
  const headerAppends = event.responseState?.headerAppends;
  if (headerAppends?.size)
    (event.responseHeaderAppends ||= /* @__PURE__ */ new WeakMap).set(response, new Map(headerAppends));
  event.currentResponse = response;
  return response;
}
function getHttpErrorStatus(status) {
  return status !== undefined && status >= 400 ? status : undefined;
}
function resolveErrorStatus(error, event) {
  const metadataStatus = getErrorStatus(error);
  const errorStatus = getHttpErrorStatus(metadataStatus);
  if (errorStatus === undefined)
    console.error(error);
  const state = event?.responseState;
  const helperStatus = getHttpErrorStatus(state?.status);
  const status = helperStatus ?? errorStatus ?? 500;
  const statusText = getHelperStatusText(state, helperStatus) ?? (status === errorStatus || metadataStatus === undefined ? getErrorStatusText(error) : undefined) ?? "";
  if (state && state.status !== helperStatus) {
    state.status = undefined;
    state.statusText = undefined;
  }
  return {
    status,
    statusText
  };
}
function resolveErrorResponseStatus(error) {
  return resolveErrorStatus(error, eventStorage.getStore());
}
function createErrorResponse(error, event) {
  let headers = getErrorHeaders(error) ?? new Headers;
  const { status, statusText } = resolveErrorStatus(error, event);
  const state = event.responseState;
  const body = canHaveBody(event.request.method, status) ? JSON.stringify({
    status,
    statusText,
    unhandled: true,
    message: "HTTPError"
  }) : null;
  if (!headers.has("content-type"))
    headers.set("content-type", "application/json");
  if (state)
    headers = applyHeaderState(headers, state, true);
  return publishResponse(new Response(body !== null && !headers.has("content-type") ? new TextEncoder().encode(body) : body, {
    status,
    statusText,
    headers
  }), event);
}
function finalizeError(error, event) {
  if (error instanceof Response)
    return finalizeResponse(error, event);
  return createErrorResponse(error, event);
}
function handleStartError(error) {
  const event = eventStorage.getStore();
  if (event)
    return finalizeError(error, event);
  if (error instanceof Response)
    return error;
  const request = new Request("http://localhost");
  return createErrorResponse(error, {
    request,
    requestUrl: new URL(request.url)
  });
}
function reconcileResponse(response, event, disposeBody) {
  if (!event.responseState && (response === event.currentResponse || canHaveBody("GET", response.status)) || isRedirect(response)) {
    event.currentResponse = response;
    return response;
  }
  return applyResponseState(response, event, "GET", disposeBody);
}
function restoreResponseProtocol(response, event) {
  const protectedHeaders = getProtectedResponseHeaders(response);
  if (!protectedHeaders || !hasProtectedHeaderChanges(response, protectedHeaders))
    return response;
  const headers = new Headers(response.headers);
  applyProtectedHeaders(protectedHeaders, headers);
  const restored = createReconciledResponse(response.body, response.status, response.statusText, headers);
  transferResponseMetadata(response, restored);
  event.currentResponse = restored;
  return restored;
}
function createFinalizedResponse(body, headers, protectedHeaders, event) {
  const state = event.responseState;
  let status = 200;
  let statusText = "";
  if (state) {
    const helperStatus = getHelperStatus(state, true);
    status = helperStatus ?? 200;
    statusText = getHelperStatusText(state, helperStatus) ?? "";
    headers = applyHeaderState(headers, state, true, protectedHeaders);
  }
  const response = new Response(canHaveBody(event.request.method, status) ? body : null, {
    status,
    statusText,
    headers
  });
  installProtectedResponseHeaders(response, protectedHeaders);
  return publishResponse(response, event);
}
function protectResponseHeaders(response, headers) {
  const previous = getProtectedResponseHeaders(response);
  if (previous === headers)
    return;
  if (previous) {
    const merged = new Map(previous);
    for (const [name, value] of headers)
      merged.set(name, value);
    headers = merged;
  }
  installProtectedResponseHeaders(response, headers);
}
function setProtectedResponseHeaders(response, headers) {
  let next;
  try {
    next = new Response(response.body, response);
    applyProtectedHeaders(headers, next.headers);
  } catch (cause) {
    throw new Error("Unable to set response header because its body has already been consumed or locked.", { cause });
  }
  transferResponseMetadata(response, next);
  protectResponseHeaders(next, headers);
  return next;
}
function decodePathname(pathname) {
  try {
    return decodeURI(pathname);
  } catch (error) {
    if (error instanceof URIError)
      return;
    throw error;
  }
}
function runInStartRequest(request, requestOpts, handler) {
  let requestUrl;
  try {
    requestUrl = new URL(request.url);
  } catch (error) {
    if (error instanceof TypeError)
      return new Response(null, {
        status: 400,
        statusText: "Bad Request"
      });
    throw error;
  }
  const pathname = requestUrl.pathname;
  if (pathname.includes("%") && decodePathname(pathname) === undefined)
    return new Response(null, {
      status: 400,
      statusText: "Bad Request"
    });
  const event = {
    request,
    requestUrl
  };
  return eventStorage.run(event, handler, request, requestOpts, event);
}
function createServerEntry(entry) {
  return { fetch: withStartRequest(async (request, requestOpts) => {
    try {
      return await entry.fetch(request, requestOpts);
    } catch (error) {
      return handleStartError(error);
    }
  }) };
}
function withStartRequest(handler) {
  return (request, requestOpts) => {
    const event = eventStorage.getStore();
    if (event?.request === request)
      return handler(request, requestOpts, event);
    return runInStartRequest(request, requestOpts, handler);
  };
}
function getStartEvent() {
  const event = eventStorage.getStore();
  if (!event)
    throw new Error(`No StartEvent found in AsyncLocalStorage. Make sure you are using the function within the server runtime.`);
  return event;
}
function getParsedRequestUrl(request) {
  const event = eventStorage.getStore();
  if (event && event.request === request)
    return event.requestUrl;
  return new URL(request.url);
}
function getSerializedResponseState() {
  const state = getStartEvent().responseState;
  const status = getHelperStatus(state, true);
  return {
    status,
    statusText: getHelperStatusText(state, status)
  };
}

// examples/tanstack-start-solid/node_modules/@tanstack/start-server-core/dist/esm/router-manifest.js
init_esm2();
var DEV_SSR_STYLES_BASEPATH = process.env.TSS_DEV_SSR_STYLES_BASEPATH || "/";
async function getStartManifest(matchedRoutes) {
  await Promise.resolve();
  const startManifest = tsrStartManifest();
  let routes = startManifest.routes;
  let rootRoute = routes[rootRouteId];
  const updateRootRoute = (nextRootRoute) => {
    rootRoute = nextRootRoute;
    routes = {
      ...routes,
      [rootRouteId]: rootRoute
    };
  };
  if (false === "true" && process.env.TSS_DEV_SSR_STYLES_ENABLED !== "false" && matchedRoutes) {
    const matchedRouteIds = matchedRoutes.map((route) => route.id);
    updateRootRoute({
      ...rootRoute,
      css: [...rootRoute?.css ?? [], {
        href: buildDevStylesUrl(DEV_SSR_STYLES_BASEPATH, matchedRouteIds),
        [DEV_STYLES_ATTR]: true
      }]
    });
  }
  const manifestRoutes = {};
  for (const k in routes) {
    const v = routes[k];
    const result = {};
    if (v.preloads && v.preloads.length > 0)
      result.preloads = v.preloads;
    if (v.scripts && v.scripts.length > 0)
      result.scripts = v.scripts;
    if (v.css?.length)
      result.css = v.css;
    if (result.preloads || result.scripts || result.css)
      manifestRoutes[k] = result;
  }
  return {
    ...startManifest.scriptFormat ? { scriptFormat: startManifest.scriptFormat } : {},
    ...startManifest.inlineCss ? { inlineCss: startManifest.inlineCss } : {},
    routes: manifestRoutes
  };
}

// examples/tanstack-start-solid/node_modules/@tanstack/start-server-core/dist/esm/server-functions-handler.js
init_getServerFnById();

// examples/tanstack-start-solid/node_modules/@tanstack/start-client-core/dist/esm/client-rpc/index.js
init_constants();

// examples/tanstack-start-solid/node_modules/@tanstack/start-server-core/dist/esm/frame-protocol.js
var textEncoder3 = new TextEncoder;
var EMPTY_PAYLOAD = /* @__PURE__ */ new Uint8Array(0);
var MAX_ERROR_MESSAGE_CODE_UNITS = 4096;
function encodeFrame(type, streamId, payload) {
  if (payload.byteLength > MAX_FRAME_PAYLOAD_SIZE)
    throw new RangeError(`Frame payload exceeds ${MAX_FRAME_PAYLOAD_SIZE} bytes`);
  const frame = new Uint8Array(FRAME_HEADER_SIZE + payload.length);
  frame[0] = type;
  frame[1] = streamId >>> 24 & 255;
  frame[2] = streamId >>> 16 & 255;
  frame[3] = streamId >>> 8 & 255;
  frame[4] = streamId & 255;
  frame[5] = payload.length >>> 24 & 255;
  frame[6] = payload.length >>> 16 & 255;
  frame[7] = payload.length >>> 8 & 255;
  frame[8] = payload.length & 255;
  frame.set(payload, FRAME_HEADER_SIZE);
  return frame;
}
function encodeErrorPayload(error) {
  const originalMessage = error instanceof Error ? error.message : String(error ?? "Unknown error");
  const message = originalMessage.length > MAX_ERROR_MESSAGE_CODE_UNITS ? `${originalMessage.slice(0, MAX_ERROR_MESSAGE_CODE_UNITS)}\u2026` : originalMessage;
  return textEncoder3.encode(message);
}
function createMultiplexedStream(recordStream, options = {}) {
  let controller;
  let stopped = false;
  let activePumps = 0;
  let wakeDemand;
  let admission;
  const readers = /* @__PURE__ */ new Set;
  const pendingRawStreams = /* @__PURE__ */ new Set;
  const abortOutput = () => errorOutput(options.signal?.reason);
  const wakeAdmission = () => {
    const wake = wakeDemand;
    wakeDemand = undefined;
    wake?.();
  };
  const cancelReader = (reader, reason) => {
    reader.cancel(reason).catch(() => {});
  };
  const cancelStream = (stream, reason) => {
    stream.cancel(reason).catch(() => {});
  };
  const stop = (reason) => {
    if (stopped)
      return false;
    stopped = [reason];
    options.signal?.removeEventListener("abort", abortOutput);
    wakeAdmission();
    for (const reader of readers)
      cancelReader(reader, reason);
    for (const stream of pendingRawStreams)
      cancelStream(stream, reason);
    pendingRawStreams.clear();
    return true;
  };
  const errorOutput = (error) => {
    if (!stop(error))
      return;
    try {
      controller.error(error);
    } catch {}
  };
  const waitForDemand = async () => {
    while (!stopped && (controller.desiredSize ?? 0) <= 0)
      await new Promise((resolve) => {
        wakeDemand = resolve;
      });
    return !stopped;
  };
  const admitFrame = (type, streamId, payload) => {
    if (stopped)
      return false;
    if (!admission && (controller.desiredSize ?? 0) > 0) {
      controller.enqueue(encodeFrame(type, streamId, payload));
      return true;
    }
    const runAdmission = async () => {
      if (!await waitForDemand())
        return false;
      controller.enqueue(encodeFrame(type, streamId, payload));
      return true;
    };
    const result = admission ? admission.then(runAdmission) : runAdmission();
    const clearAdmission = () => {
      if (admission === tail)
        admission = undefined;
    };
    const tail = result.then(clearAdmission, clearAdmission);
    admission = tail;
    return result;
  };
  const maybeClose = () => {
    if (activePumps !== 0 || !stop())
      return;
    try {
      controller.close();
    } catch {}
  };
  const startPump = (pump) => {
    activePumps++;
    pump().then(() => {
      activePumps--;
      maybeClose();
    }, (error) => {
      activePumps--;
      errorOutput(error);
    });
  };
  async function pumpRawStream(streamId, stream) {
    const reader = stream.getReader();
    readers.add(reader);
    try {
      while (!stopped) {
        const { done, value } = await reader.read();
        if (stopped)
          return;
        if (done) {
          const frameAdmission = admitFrame(FRAME_TYPE_END, streamId, EMPTY_PAYLOAD);
          if (frameAdmission !== true)
            await frameAdmission;
          return;
        }
        if (!(value instanceof Uint8Array))
          throw new TypeError("RawStream chunks must be Uint8Array");
        let offset = 0;
        do {
          const chunk = value.byteLength <= MAX_FRAME_PAYLOAD_SIZE ? value : value.subarray(offset, offset + MAX_FRAME_PAYLOAD_SIZE);
          const frameAdmission = admitFrame(FRAME_TYPE_CHUNK, streamId, chunk);
          if (frameAdmission !== true && (frameAdmission === false || !await frameAdmission))
            return;
          offset += MAX_FRAME_PAYLOAD_SIZE;
        } while (offset < value.byteLength);
      }
    } catch (error) {
      if (!stopped) {
        const frameAdmission = admitFrame(FRAME_TYPE_ERROR, streamId, encodeErrorPayload(error));
        if (frameAdmission !== true)
          await frameAdmission;
      }
    } finally {
      readers.delete(reader);
      reader.releaseLock();
    }
  }
  async function pumpRecords() {
    const reader = recordStream.getReader();
    readers.add(reader);
    try {
      while (!stopped) {
        const { done, value } = await reader.read();
        if (stopped) {
          if (!done)
            for (const registration of value.rawStreams)
              cancelStream(registration.stream, stopped[0]);
          return;
        }
        if (done)
          return;
        for (const registration of value.rawStreams)
          pendingRawStreams.add(registration.stream);
        const frameAdmission = admitFrame(FRAME_TYPE_JSON, 0, value.json);
        if (frameAdmission !== true && (frameAdmission === false || !await frameAdmission))
          return;
        for (const registration of value.rawStreams) {
          pendingRawStreams.delete(registration.stream);
          startPump(pumpRawStream.bind(undefined, registration.id, registration.stream));
        }
      }
    } catch (error) {
      if (!stopped)
        errorOutput(error);
    } finally {
      readers.delete(reader);
      reader.releaseLock();
    }
  }
  return new ReadableStream({
    start(ctrl) {
      controller = ctrl;
      if (options.signal?.aborted) {
        cancelStream(recordStream, options.signal.reason);
        errorOutput(options.signal.reason);
        return;
      }
      options.signal?.addEventListener("abort", abortOutput, { once: true });
      startPump(pumpRecords);
    },
    pull() {
      wakeAdmission();
    },
    cancel(reason) {
      if (stop(reason))
        options.onCancel?.(reason);
    }
  });
}

// examples/tanstack-start-solid/node_modules/@tanstack/start-server-core/dist/esm/server-functions-handler.js
init_esm5();
init_esm2();
init_dist();
var SERIALIZED_JSON_HEADERS = /* @__PURE__ */ new Map([
  ["content-type", "application/json"],
  [X_TSS_SERIALIZED, "true"],
  [X_TSS_RAW_RESPONSE, null],
  ["location", null]
]);
var SERIALIZED_JSON_HEADER_INIT = new Headers({
  "content-type": "application/json",
  [X_TSS_SERIALIZED]: "true"
});
var DeferredResponse = class {
  constructor(body) {
    this.body = body;
  }
  createResponse(event) {
    return createFinalizedResponse(this.body, SERIALIZED_JSON_HEADER_INIT, SERIALIZED_JSON_HEADERS, event);
  }
};
var SERIALIZED_FRAMED_HEADERS = /* @__PURE__ */ new Map([
  ["content-type", TSS_CONTENT_TYPE_FRAMED_VERSIONED],
  [X_TSS_SERIALIZED, "true"],
  [X_TSS_RAW_RESPONSE, null],
  ["location", null]
]);
var NOT_FOUND_HEADERS = /* @__PURE__ */ new Map([
  ["content-type", "application/json"],
  [X_TSS_SERIALIZED, null],
  [X_TSS_RAW_RESPONSE, null],
  ["location", null]
]);
var RAW_RESPONSE_HEADERS = /* @__PURE__ */ new Map([[X_TSS_RAW_RESPONSE, "true"]]);
var THROWN_RESPONSE_HEADERS = /* @__PURE__ */ new Map([[X_TSS_RAW_RESPONSE, "thrown"]]);
var MAX_PAYLOAD_SIZE = 1e6;
var MAX_PENDING_SERIALIZATION_RECORDS = 1024;
var MAX_PENDING_SERIALIZATION_BYTES = 33554432;
var textEncoder4 = new TextEncoder;
function encodeSerializationRecord(value) {
  return textEncoder4.encode(JSON.stringify(value));
}
function exceedsPendingSerializationLimit(record, recordCount, pendingBytes) {
  return recordCount >= MAX_PENDING_SERIALIZATION_RECORDS || pendingBytes + record.byteLength > MAX_PENDING_SERIALIZATION_BYTES;
}
function runSerializationCleanup(dispose) {
  try {
    dispose();
  } catch {}
}
function cancelRawStream(stream, reason) {
  stream.cancel(reason).catch(() => {});
}
function toThrownServerFnResponse(response) {
  return isRedirect(response) ? response : setProtectedResponseHeaders(response, THROWN_RESPONSE_HEADERS);
}
async function createServerFnErrorResponse(error, serovalPlugins) {
  if (isNotFound(error))
    return isNotFoundResponse(error);
  const headers = getErrorHeaders(error) ?? new Headers;
  const { status, statusText } = resolveErrorResponseStatus(error);
  headers.set("Content-Type", "application/json");
  headers.set(X_TSS_SERIALIZED, "true");
  headers.delete(X_TSS_RAW_RESPONSE);
  headers.delete("location");
  const plugins = serovalPlugins ?? getSerovalPlugins(defaultSerovalDeserializerPlugins);
  let serializedError;
  try {
    serializedError = JSON.stringify(await toCrossJSONAsync({ error }, {
      refs: /* @__PURE__ */ new Map,
      plugins
    }));
  } catch (serializationError) {
    serializedError = JSON.stringify(await toCrossJSONAsync({ error: serializationError }, {
      refs: /* @__PURE__ */ new Map,
      plugins
    }));
  }
  const errorResponse = new Response(serializedError, {
    status,
    statusText,
    headers
  });
  protectResponseHeaders(errorResponse, SERIALIZED_JSON_HEADERS);
  return errorResponse;
}
var handleServerAction = async ({ request, serverFnId }) => {
  const methodUpper = request.method.toUpperCase();
  const action = await getServerFnById(serverFnId, { origin: "client" });
  if (action.method && methodUpper !== action.method)
    return new Response(`expected ${action.method} method. Got ${methodUpper}`, {
      status: 405,
      headers: { Allow: action.method }
    });
  const headers = request.headers;
  const isServerFn = headers.get("x-tsr-serverfn") === "true";
  let serovalPlugins;
  const getRequestSerovalPlugins = () => {
    return serovalPlugins ??= getSerovalPlugins(defaultSerovalDeserializerPlugins);
  };
  const contentType = headers.get("content-type");
  try {
    let res;
    if (contentType && (contentType.includes("multipart/form-data") || contentType.includes("application/x-www-form-urlencoded"))) {
      if (methodUpper === "GET") {
        if (false)
          ;
        invariant();
      }
      const formData = await request.formData();
      const serializedContext = formData.get(TSS_FORMDATA_CONTEXT);
      formData.delete(TSS_FORMDATA_CONTEXT);
      const params = {
        data: formData,
        method: methodUpper
      };
      if (typeof serializedContext === "string")
        try {
          const parsedContext = JSON.parse(serializedContext);
          const deserializedContext = fromJSON(parsedContext, { plugins: getRequestSerovalPlugins() });
          if (typeof deserializedContext === "object" && deserializedContext)
            params.context = deserializedContext;
        } catch (e) {
          if (false)
            ;
        }
      res = await action(params);
    } else {
      let json;
      if (methodUpper === "GET") {
        const payloadParam = getParsedRequestUrl(request).searchParams.get("payload");
        if (payloadParam && payloadParam.length > MAX_PAYLOAD_SIZE)
          throw new Error("Payload too large");
        json = payloadParam ? JSON.parse(payloadParam) : undefined;
      } else if (contentType?.includes("application/json"))
        json = await request.json();
      const payload = json === undefined ? undefined : fromJSON(json, { plugins: getRequestSerovalPlugins() });
      res = await action({
        data: payload?.data,
        context: payload?.context,
        method: methodUpper
      });
    }
    const failed = "error" in res;
    const unwrapped = failed ? res.error : res.result;
    if (!isServerFn && (unwrapped instanceof Response || unwrapped === null || typeof unwrapped !== "object"))
      return unwrapped;
    if (unwrapped instanceof Response) {
      if (failed)
        return toThrownServerFnResponse(unwrapped);
      if (isRedirect(unwrapped))
        return unwrapped;
      return setProtectedResponseHeaders(unwrapped, RAW_RESPONSE_HEADERS);
    }
    return serializeResult(res, request, getRequestSerovalPlugins());
  } catch (error) {
    if (error instanceof Response)
      return error;
    return createServerFnErrorResponse(error, serovalPlugins);
  }
};
function serializeResult(res, request, plugins) {
  const initialRecords = [];
  let initialBytes = 0;
  const pendingRawStreams = [];
  let done = false;
  let initialParsed = false;
  let serializationFailure;
  let disposeSerialization;
  let onParse = (value, initial) => {
    if (serializationFailure)
      return;
    initialParsed ||= initial;
    const record = encodeSerializationRecord(value);
    if (exceedsPendingSerializationLimit(record, initialRecords.length, initialBytes)) {
      serializationFailure = [/* @__PURE__ */ new Error("Server function serialization exceeded its pending output limit")];
      return;
    }
    initialRecords.push(record);
    initialBytes += record.byteLength;
  };
  let onDone = () => {
    if (initialParsed)
      done = true;
  };
  let onError = (error) => {
    serializationFailure ??= [error];
  };
  const rawStreamPlugin = createRawStreamRPCPlugin((id, stream) => {
    if (serializationFailure) {
      cancelRawStream(stream, serializationFailure[0]);
      return;
    }
    if (id > MAX_FRAMED_STREAMS) {
      const error = /* @__PURE__ */ new Error(`Too many raw streams in framed response (max ${MAX_FRAMED_STREAMS})`);
      cancelRawStream(stream, error);
      onError(error);
      return;
    }
    pendingRawStreams.push({
      id,
      stream
    });
  });
  const dispose = toCrossJSONStream(res, {
    refs: /* @__PURE__ */ new Map,
    plugins: [rawStreamPlugin, ...plugins],
    onParse(value, initial) {
      onParse(value, initial);
    },
    onDone() {
      onDone();
    },
    onError: (error) => {
      onError(error);
    }
  });
  if (serializationFailure) {
    runSerializationCleanup(dispose);
    for (const registration of pendingRawStreams)
      cancelRawStream(registration.stream, serializationFailure[0]);
    throw serializationFailure[0];
  }
  if (!done)
    disposeSerialization = dispose;
  if (done && pendingRawStreams.length === 0 && initialRecords.length === 1)
    return new DeferredResponse(initialRecords[0]);
  if (done && initialRecords.length === 1) {
    const json = initialRecords[0];
    if (json.byteLength > MAX_FRAME_PAYLOAD_SIZE) {
      const error = /* @__PURE__ */ new Error("Server function serialization exceeded its pending output limit");
      for (const registration of pendingRawStreams)
        cancelRawStream(registration.stream, error);
      throw error;
    }
    const rawStreams = pendingRawStreams.splice(0);
    initialRecords.length = 0;
    return createFramedResponse(new ReadableStream({
      start(controller) {
        controller.enqueue({
          json,
          rawStreams
        });
        controller.close();
      },
      cancel(reason) {
        for (const registration of rawStreams)
          cancelRawStream(registration.stream, reason);
      }
    }), { signal: request.signal });
  }
  const { readable, writable } = new TransformStream;
  const writer = writable.getWriter();
  const recordAbortController = new AbortController;
  let pendingBytes = 0;
  const pendingRecords = /* @__PURE__ */ new Set;
  const abortRecordStream = (error) => {
    if (serializationFailure)
      return;
    serializationFailure = [error];
    const disposeCurrentSerialization = disposeSerialization;
    disposeSerialization = undefined;
    for (const registration of pendingRawStreams.splice(0))
      cancelRawStream(registration.stream, error);
    for (const record of pendingRecords)
      for (const registration of record.rawStreams)
        cancelRawStream(registration.stream, error);
    pendingRecords.clear();
    recordAbortController.abort(error);
    writer.abort(error).catch(() => {});
    if (disposeCurrentSerialization)
      runSerializationCleanup(disposeCurrentSerialization);
  };
  const writeRecord = (json, rawStreams) => {
    if (serializationFailure) {
      for (const registration of rawStreams)
        cancelRawStream(registration.stream, serializationFailure[0]);
      return false;
    }
    if (json.byteLength > MAX_FRAME_PAYLOAD_SIZE || exceedsPendingSerializationLimit(json, pendingRecords.size, pendingBytes)) {
      const error = /* @__PURE__ */ new Error("Server function serialization exceeded its pending output limit");
      for (const registration of rawStreams)
        cancelRawStream(registration.stream, error);
      onError(error);
      return false;
    }
    pendingBytes += json.byteLength;
    const record = {
      json,
      rawStreams
    };
    pendingRecords.add(record);
    writer.write(record).then(() => {
      pendingRecords.delete(record);
      pendingBytes -= json.byteLength;
    }, (error) => {
      const stillOwned = pendingRecords.delete(record);
      pendingBytes -= json.byteLength;
      if (stillOwned)
        for (const registration of rawStreams)
          cancelRawStream(registration.stream, error);
    });
    return true;
  };
  onParse = (value) => {
    if (serializationFailure)
      return;
    writeRecord(encodeSerializationRecord(value), pendingRawStreams.splice(0));
  };
  onDone = () => {
    if (serializationFailure)
      return;
    disposeSerialization = undefined;
    writer.close().catch(() => {});
  };
  onError = (error) => {
    abortRecordStream(error);
  };
  const initialRawStreams = pendingRawStreams.splice(0);
  for (let index = 0;index < initialRecords.length; index++) {
    const isLast = index === initialRecords.length - 1;
    if (!writeRecord(initialRecords[index], isLast ? initialRawStreams : [])) {
      if (!isLast)
        for (const registration of initialRawStreams)
          cancelRawStream(registration.stream, serializationFailure[0]);
      initialRecords.length = 0;
      throw serializationFailure[0];
    }
  }
  initialRecords.length = 0;
  if (done)
    onDone();
  writer.closed.catch((error) => {
    abortRecordStream(error);
  });
  return createFramedResponse(readable, {
    signal: AbortSignal.any([recordAbortController.signal, request.signal]),
    onCancel: abortRecordStream
  });
}
function createFramedResponse(records, options) {
  const multiplexedStream = createMultiplexedStream(records, options);
  const { status, statusText } = getSerializedResponseState();
  try {
    const response = new Response(multiplexedStream, {
      status,
      statusText,
      headers: {
        "Content-Type": TSS_CONTENT_TYPE_FRAMED_VERSIONED,
        [X_TSS_SERIALIZED]: "true"
      }
    });
    protectResponseHeaders(response, SERIALIZED_FRAMED_HEADERS);
    return response;
  } catch (error) {
    cancelRawStream(multiplexedStream, error);
    throw error;
  }
}
function isNotFoundResponse(error) {
  const { headers, ...rest } = error;
  let responseHeaders;
  if (headers) {
    const copiedHeaders = new Headers(headers);
    copiedHeaders.set("Content-Type", "application/json");
    copiedHeaders.delete(X_TSS_SERIALIZED);
    copiedHeaders.delete(X_TSS_RAW_RESPONSE);
    copiedHeaders.delete("location");
    responseHeaders = copiedHeaders;
  } else
    responseHeaders = { "Content-Type": "application/json" };
  const response = new Response(JSON.stringify(rest), {
    status: 404,
    headers: responseHeaders
  });
  protectResponseHeaders(response, NOT_FOUND_HEADERS);
  return response;
}

// examples/tanstack-start-solid/node_modules/@tanstack/start-server-core/dist/esm/early-hints.js
init_esm2();
var LINK_PARAM_TOKEN_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
var PRELOAD_AS_VALUES = /* @__PURE__ */ new Set([
  "fetch",
  "font",
  "image",
  "script",
  "style",
  "track"
]);
function buildLinkParam(name, value) {
  if (value === undefined)
    return name;
  if (LINK_PARAM_TOKEN_RE.test(value))
    return `${name}=${value}`;
  return `${name}=${JSON.stringify(value)}`;
}
function serializeEarlyHint(hint) {
  const parts = [`<${hint.href}>`, buildLinkParam("rel", hint.rel)];
  if (hint.as)
    parts.push(buildLinkParam("as", hint.as));
  if (hint.crossOrigin !== undefined)
    parts.push(buildLinkParam("crossorigin", hint.crossOrigin || undefined));
  if (hint.type)
    parts.push(buildLinkParam("type", hint.type));
  if (hint.integrity)
    parts.push(buildLinkParam("integrity", hint.integrity));
  if (hint.referrerPolicy)
    parts.push(buildLinkParam("referrerpolicy", hint.referrerPolicy));
  if (hint.fetchPriority)
    parts.push(buildLinkParam("fetchpriority", hint.fetchPriority));
  return parts.join("; ");
}
function getStringAttr(attrs, name, fallbackName) {
  const value = attrs?.[name] ?? (fallbackName ? attrs?.[fallbackName] : undefined);
  return typeof value === "string" ? value : undefined;
}
function getPreloadAs(attrs) {
  const as = getStringAttr(attrs, "as");
  return as && PRELOAD_AS_VALUES.has(as) ? as : undefined;
}
function addEarlyHintFetchAttrs(hint, attrs) {
  const crossOrigin = getStringAttr(attrs, "crossOrigin", "crossorigin");
  const type = getStringAttr(attrs, "type");
  const integrity = getStringAttr(attrs, "integrity");
  const referrerPolicy = getStringAttr(attrs, "referrerPolicy", "referrerpolicy");
  const fetchPriority = getStringAttr(attrs, "fetchPriority", "fetchpriority");
  if (crossOrigin !== undefined)
    hint.crossOrigin = crossOrigin;
  if (type)
    hint.type = type;
  if (integrity)
    hint.integrity = integrity;
  if (referrerPolicy)
    hint.referrerPolicy = referrerPolicy;
  if (fetchPriority)
    hint.fetchPriority = fetchPriority;
}
function linkAttrsToEarlyHint(attrs) {
  const href = getStringAttr(attrs, "href");
  const rel = getStringAttr(attrs, "rel");
  if (!href || !rel)
    return;
  const relTokens = rel.split(/\s+/);
  let hintRel;
  let hintAs;
  if (relTokens.includes("modulepreload")) {
    hintRel = "modulepreload";
    hintAs = "script";
  } else if (relTokens.includes("stylesheet")) {
    hintRel = "preload";
    hintAs = "style";
  } else if (relTokens.includes("preload")) {
    hintAs = getPreloadAs(attrs);
    if (!hintAs)
      return;
    hintRel = "preload";
  } else if (relTokens.includes("preconnect")) {
    hintRel = "preconnect";
    hintAs = undefined;
  } else if (relTokens.includes("dns-prefetch")) {
    hintRel = "dns-prefetch";
    hintAs = undefined;
  }
  if (!hintRel)
    return;
  const hint = {
    href,
    rel: hintRel
  };
  if (hintAs)
    hint.as = hintAs;
  addEarlyHintFetchAttrs(hint, attrs);
  return hint;
}
function collectStaticHintsFromManifest(manifest, matchedRoutes) {
  const hints = [];
  for (const route of matchedRoutes) {
    const routeManifest = manifest.routes[route.id];
    if (!routeManifest)
      continue;
    for (const link of routeManifest.preloads ?? []) {
      const attrs = getScriptPreloadAttrs(manifest, link);
      const hint = {
        href: attrs.href,
        rel: attrs.rel,
        as: "script"
      };
      addEarlyHintFetchAttrs(hint, attrs);
      hints.push(hint);
    }
    for (const link of routeManifest.css ?? []) {
      const stylesheetHref = getStylesheetHref(link);
      if (manifest.inlineCss?.styles[stylesheetHref] !== undefined)
        continue;
      const resolvedLink = resolveManifestCssLink(link);
      const hint = {
        href: stylesheetHref,
        rel: "preload",
        as: "style"
      };
      if (resolvedLink.crossOrigin !== undefined)
        hint.crossOrigin = resolvedLink.crossOrigin;
      hints.push(hint);
    }
  }
  return hints;
}
function collectDynamicHintsFromMatches(matches) {
  const hints = [];
  for (const match of matches) {
    const links = match.links;
    if (!Array.isArray(links))
      continue;
    for (const link of links) {
      const hint = linkAttrsToEarlyHint(link);
      if (hint)
        hints.push(hint);
    }
  }
  return hints;
}
function createEarlyHintsEvent(opts) {
  const nextHints = [];
  const nextLinks = [];
  for (const hint of opts.hints) {
    const link = serializeEarlyHint(hint);
    if (opts.sentLinks.has(link))
      continue;
    opts.sentLinks.add(link);
    opts.sentHints.push(hint);
    nextHints.push(hint);
    nextLinks.push(link);
  }
  if (!nextHints.length && opts.phase !== "dynamic")
    return;
  return {
    phase: opts.phase,
    hints: nextHints,
    links: nextLinks,
    allHints: opts.sentHints.slice(),
    allLinks: Array.from(opts.sentLinks)
  };
}
function createResponseLinkHeaderEntries(opts) {
  for (const hint of opts.hints) {
    const link = serializeEarlyHint(hint);
    if (opts.sentLinks.has(link))
      continue;
    opts.sentLinks.add(link);
    opts.entries.push({
      phase: opts.phase,
      hint,
      link
    });
  }
}
function getResponseLinkHeaderEntries(opts) {
  if (!opts.filter)
    return opts.entries.map((entry) => entry.link);
  try {
    const links = [];
    for (const entry of opts.entries)
      if (opts.filter(entry))
        links.push(entry.link);
    return links;
  } catch (err) {
    console.error("Error filtering response Link headers:", err);
    return [];
  }
}
function notifyEarlyHints(phase, event, onEarlyHints) {
  try {
    const result = onEarlyHints(event);
    if (result)
      Promise.resolve(result).catch((err) => {
        console.error(`Error sending ${phase} early hints:`, err);
      });
  } catch (err) {
    console.error(`Error sending ${phase} early hints:`, err);
  }
}
function getResponseLinkHeaderFilter(responseLinkHeader) {
  if (typeof responseLinkHeader !== "object")
    return;
  return responseLinkHeader.filter;
}
function appendResponseLinkHeaders(opts) {
  for (const link of getResponseLinkHeaderEntries(opts))
    opts.responseHeaders.append("Link", link);
}
function collectResponseLinkHeaderEntries(opts) {
  for (let index = 0;index < opts.event.hints.length; index++)
    opts.entries.push({
      phase: opts.phase,
      hint: opts.event.hints[index],
      link: opts.event.links[index]
    });
}
function collectEarlyHintsPhase(opts) {
  const event = opts.onEarlyHints ? createEarlyHintsEvent({
    phase: opts.phase,
    hints: opts.hints,
    sentLinks: opts.sentLinks,
    sentHints: opts.sentHints
  }) : undefined;
  if (event)
    notifyEarlyHints(opts.phase, event, opts.onEarlyHints);
  if (!opts.responseLinkHeaderEntries)
    return;
  if (event) {
    collectResponseLinkHeaderEntries({
      phase: opts.phase,
      event,
      entries: opts.responseLinkHeaderEntries
    });
    return;
  }
  createResponseLinkHeaderEntries({
    phase: opts.phase,
    hints: opts.hints,
    sentLinks: opts.sentLinks,
    entries: opts.responseLinkHeaderEntries
  });
}
function createEarlyHintsCollector(opts) {
  if (false === "true" || !opts?.onEarlyHints && !opts?.responseLinkHeader)
    return;
  const sentLinks = /* @__PURE__ */ new Set;
  const sentHints = opts.onEarlyHints ? new Array : undefined;
  const responseLinkHeaderEntries = opts.responseLinkHeader ? new Array : undefined;
  const responseLinkHeaderFilter = getResponseLinkHeaderFilter(opts.responseLinkHeader);
  return {
    collectStatic: ({ manifest, matchedRoutes }) => {
      if (!matchedRoutes?.length)
        return;
      collectEarlyHintsPhase({
        phase: "static",
        hints: collectStaticHintsFromManifest(manifest, matchedRoutes),
        sentLinks,
        sentHints,
        onEarlyHints: opts.onEarlyHints,
        responseLinkHeaderEntries
      });
    },
    collectDynamic: (matches) => {
      collectEarlyHintsPhase({
        phase: "dynamic",
        hints: collectDynamicHintsFromMatches(matches),
        sentLinks,
        sentHints,
        onEarlyHints: opts.onEarlyHints,
        responseLinkHeaderEntries
      });
    },
    appendResponseHeaders: (headers) => {
      if (!responseLinkHeaderEntries?.length)
        return;
      appendResponseLinkHeaders({
        responseHeaders: headers,
        entries: responseLinkHeaderEntries,
        filter: responseLinkHeaderFilter
      });
    }
  };
}

// examples/tanstack-start-solid/node_modules/@tanstack/start-server-core/dist/esm/transformAssetUrls.js
init_esm2();
function normalizeTransformAssetResult(result) {
  if (typeof result === "string")
    return { href: result };
  return result;
}
function escapeCssString(value) {
  return value.replace(/\\/g, "\\\\").replace(/"/g, "\\\"").replace(/\n/g, "\\a ").replace(/\r/g, "\\d ").replace(/\f/g, "\\c ");
}
async function transformInlineCssTemplate(options) {
  const { strings, urls } = options.template;
  if (strings.length !== urls.length + 1)
    throw new Error(`TanStack Start inlineCss template for ${options.stylesheetHref} is invalid`);
  let css = strings[0];
  for (let index = 0;index < urls.length; index++) {
    const transformed = normalizeTransformAssetResult(await options.transformFn({
      kind: "css-url",
      url: urls[index],
      stylesheetHref: options.stylesheetHref
    }));
    css += escapeCssString(transformed.href) + strings[index + 1];
  }
  return css;
}
async function transformInlineCssStyles(inlineCss, transformFn) {
  const transformedStyles = {};
  const transformedEntries = await Promise.all(Object.entries(inlineCss.styles).map(async ([stylesheetHref, css]) => {
    const template = inlineCss.templates?.[stylesheetHref];
    return [stylesheetHref, template ? await transformInlineCssTemplate({
      stylesheetHref,
      template,
      transformFn
    }) : css];
  }));
  for (const [stylesheetHref, css] of transformedEntries)
    transformedStyles[stylesheetHref] = css;
  return {
    styles: transformedStyles,
    ...inlineCss.templates ? { templates: inlineCss.templates } : {}
  };
}
function resolveTransformAssetsCrossOrigin(config, kind) {
  if (!config)
    return;
  if (typeof config === "string")
    return config;
  return config[kind];
}
function isObjectShorthand(transform) {
  return "prefix" in transform;
}
function resolveTransformAssetsConfig(transform) {
  if (typeof transform === "string") {
    const prefix = transform;
    return {
      type: "transform",
      transformFn: ({ url }) => ({ href: `${prefix}${url}` }),
      cache: true
    };
  }
  if (typeof transform === "function")
    return {
      type: "transform",
      transformFn: transform,
      cache: true
    };
  if (isObjectShorthand(transform)) {
    const { prefix, crossOrigin } = transform;
    return {
      type: "transform",
      transformFn: ({ url, kind }) => {
        const href = `${prefix}${url}`;
        if (kind === "css-url")
          return { href };
        const co = resolveTransformAssetsCrossOrigin(crossOrigin, kind);
        return co ? {
          href,
          crossOrigin: co
        } : { href };
      },
      cache: true
    };
  }
  if ("createTransform" in transform && transform.createTransform)
    return {
      type: "createTransform",
      createTransform: transform.createTransform,
      cache: transform.cache !== false
    };
  return {
    type: "transform",
    transformFn: typeof transform.transform === "string" ? ({ url }) => ({ href: `${transform.transform}${url}` }) : transform.transform,
    cache: transform.cache !== false
  };
}
function assignManifestLink(link, next) {
  if (typeof link === "string")
    return next.crossOrigin ? next : next.href;
  const nextLink = {
    ...link,
    href: next.href
  };
  if (next.crossOrigin)
    nextLink.crossOrigin = next.crossOrigin;
  else
    delete nextLink.crossOrigin;
  return nextLink;
}
async function transformManifestAssets(source, transformFn, _opts) {
  const manifest = structuredClone(source);
  const inlineCssEnabled = _opts?.inlineCss !== false;
  const scriptTransforms = /* @__PURE__ */ new Map;
  const transformScript = (url) => {
    const cached = scriptTransforms.get(url);
    if (cached)
      return cached;
    const transformed = Promise.resolve(transformFn({
      url,
      kind: "script"
    })).then(normalizeTransformAssetResult);
    scriptTransforms.set(url, transformed);
    return transformed;
  };
  if (!inlineCssEnabled)
    delete manifest.inlineCss;
  else if (manifest.inlineCss)
    manifest.inlineCss = await transformInlineCssStyles(manifest.inlineCss, transformFn);
  for (const route of Object.values(manifest.routes)) {
    if (route.preloads?.length)
      route.preloads = await Promise.all(route.preloads.map(async (link) => {
        const resolved = resolveManifestAssetLink(link);
        const result = await transformScript(resolved.href);
        return assignManifestLink(link, {
          href: result.href,
          crossOrigin: result.crossOrigin
        });
      }));
    if (route.css?.length && !manifest.inlineCss)
      route.css = await Promise.all(route.css.map(async (link) => {
        const result = normalizeTransformAssetResult(await transformFn({
          url: resolveManifestCssLink(link).href,
          kind: "stylesheet"
        }));
        return assignManifestLink(link, {
          href: result.href,
          crossOrigin: result.crossOrigin
        });
      }));
    if (route.scripts?.length)
      for (const script of route.scripts) {
        const src = script.attrs?.src;
        if (typeof src !== "string")
          continue;
        const result = await transformScript(src);
        script.attrs = {
          ...script.attrs,
          src: result.href
        };
        if (result.crossOrigin)
          script.attrs.crossOrigin = result.crossOrigin;
        else
          delete script.attrs.crossOrigin;
      }
  }
  return manifest;
}
function buildManifest(source, opts) {
  return {
    ...source.scriptFormat ? { scriptFormat: source.scriptFormat } : {},
    ...opts?.inlineCss !== false && source.inlineCss ? { inlineCss: structuredClone(source.inlineCss) } : {},
    routes: { ...source.routes }
  };
}

// examples/tanstack-start-solid/node_modules/@tanstack/start-server-core/dist/esm/inlineCss.js
function getStaticInlineCss(requestInlineCss, handlerInlineCss) {
  if (requestInlineCss !== undefined)
    return requestInlineCss;
  if (typeof handlerInlineCss === "function")
    return;
  return handlerInlineCss ?? true;
}
async function resolveInlineCssForRequest(opts) {
  const inlineCss = getStaticInlineCss(opts.requestInlineCss, opts.handlerInlineCss);
  if (inlineCss !== undefined)
    return inlineCss;
  return await opts.handlerInlineCss({ request: opts.request });
}

// examples/tanstack-start-solid/node_modules/@tanstack/start-server-core/dist/esm/finalManifest.js
function createCachedBaseManifestLoader(loadBaseManifest) {
  let baseManifestPromise;
  return () => {
    if (!baseManifestPromise)
      baseManifestPromise = loadBaseManifest().catch((error) => {
        baseManifestPromise = undefined;
        throw error;
      });
    return baseManifestPromise;
  };
}
function createFinalManifestTransformResolver(transformAssets, opts) {
  const transformConfig = transformAssets !== undefined ? resolveTransformAssetsConfig(transformAssets) : undefined;
  const cache = transformConfig ? transformConfig.cache : true;
  const warmup = !!transformAssets && typeof transformAssets === "object" && "warmup" in transformAssets && transformAssets.warmup === true;
  let cachedCreateTransformPromise;
  const clearCachedCreateTransform = () => {
    cachedCreateTransformPromise = undefined;
  };
  return {
    cache,
    warmup,
    clearCachedCreateTransform,
    getTransformFn: async (ctx) => {
      if (!transformConfig)
        return;
      if (transformConfig.type !== "createTransform")
        return transformConfig.transformFn;
      if (!cache || !opts.cacheCreateTransform)
        return transformConfig.createTransform(ctx);
      if (!cachedCreateTransformPromise)
        cachedCreateTransformPromise = Promise.resolve(transformConfig.createTransform(ctx)).catch((error) => {
          clearCachedCreateTransform();
          throw error;
        });
      return cachedCreateTransformPromise;
    }
  };
}
function createFinalManifestResolver(opts) {
  const finalManifestCache = /* @__PURE__ */ new Map;
  const transformResolver = createFinalManifestTransformResolver(opts.transformAssets, { cacheCreateTransform: opts.cacheCreateTransform });
  const handlerDefaultInlineCss = getStaticInlineCss(undefined, opts.inlineCss);
  const getRequestManifestOptions = async (requestOpts) => {
    const transformFn = await transformResolver.getTransformFn({
      warmup: false,
      request: requestOpts.request
    });
    const inlineCss = await resolveInlineCssForRequest({
      request: requestOpts.request,
      handlerInlineCss: opts.inlineCss,
      requestInlineCss: requestOpts.requestInlineCss
    });
    return {
      getBaseManifest: requestOpts.getBaseManifest,
      transformFn,
      cache: transformResolver.cache,
      inlineCss
    };
  };
  const resolveRequest = async (requestOpts, cache) => {
    return resolveFinalManifest({
      ...await getRequestManifestOptions(requestOpts),
      finalManifestCache: cache
    });
  };
  return {
    warmup: ({ getBaseManifest }) => warmupFinalManifest({
      enabled: transformResolver.warmup,
      handlerDefaultInlineCss,
      cache: transformResolver.cache,
      finalManifestCache,
      getBaseManifest,
      getTransformFn: () => transformResolver.getTransformFn({ warmup: true }),
      onError: transformResolver.clearCachedCreateTransform
    }),
    resolveCached: (requestOpts) => {
      const inlineCss = getStaticInlineCss(requestOpts.requestInlineCss, opts.inlineCss);
      if (transformResolver.cache && inlineCss !== undefined) {
        const cached = finalManifestCache.get(getFinalManifestCacheKey(inlineCss));
        if (cached)
          return cached;
      }
      return resolveRequest(requestOpts, finalManifestCache);
    },
    resolveUncached: (requestOpts) => resolveRequest(requestOpts, undefined)
  };
}
function getFinalManifestCacheKey(inlineCss) {
  return inlineCss ? "inline-css" : "linked-css";
}
function cacheFinalManifestPromise(finalManifestCache, cacheKey, promise) {
  const cachedPromise = promise.then((manifest) => {
    if (finalManifestCache.get(cacheKey) === cachedPromise)
      finalManifestCache.set(cacheKey, manifest);
    return manifest;
  }, (error) => {
    if (finalManifestCache.get(cacheKey) === cachedPromise)
      finalManifestCache.delete(cacheKey);
    throw error;
  });
  finalManifestCache.set(cacheKey, cachedPromise);
  return cachedPromise;
}
function getOrCreateCachedFinalManifest(finalManifestCache, cacheKey, computeFinalManifest) {
  const cached = finalManifestCache.get(cacheKey);
  if (cached)
    return cached;
  return cacheFinalManifestPromise(finalManifestCache, cacheKey, Promise.resolve().then(computeFinalManifest));
}
async function buildFinalManifest(opts) {
  return opts.transformFn ? await transformManifestAssets(opts.base, opts.transformFn, { inlineCss: opts.inlineCss }) : buildManifest(opts.base, { inlineCss: opts.inlineCss });
}
async function resolveFinalManifest(opts) {
  const computeFinalManifest = async () => {
    return buildFinalManifest({
      base: await opts.getBaseManifest(),
      transformFn: opts.transformFn,
      inlineCss: opts.inlineCss
    });
  };
  if (opts.finalManifestCache && (!opts.transformFn || opts.cache))
    return getOrCreateCachedFinalManifest(opts.finalManifestCache, getFinalManifestCacheKey(opts.inlineCss), computeFinalManifest);
  return computeFinalManifest();
}
function warmupFinalManifest(opts) {
  if (!opts.enabled || opts.handlerDefaultInlineCss === undefined || !opts.cache)
    return;
  const inlineCss = opts.handlerDefaultInlineCss;
  const warmupPromise = cacheFinalManifestPromise(opts.finalManifestCache, getFinalManifestCacheKey(inlineCss), Promise.resolve().then(async () => {
    const [base, transformFn] = await Promise.all([opts.getBaseManifest(), opts.getTransformFn()]);
    return buildFinalManifest({
      base,
      transformFn,
      inlineCss
    });
  }));
  if (opts.onError)
    warmupPromise.catch(opts.onError);
  return warmupPromise;
}

// examples/tanstack-start-solid/node_modules/@tanstack/start-server-core/dist/esm/constants.js
var HEADERS = { TSS_SHELL: "X-TSS_SHELL" };

// examples/tanstack-start-solid/node_modules/@tanstack/start-server-core/dist/esm/serializer/ServerFunctionSerializationAdapter.js
init_getServerFnById();
init_esm5();
init_esm2();
var ServerFunctionSerializationAdapter = createSerializationAdapter({
  key: "$TSS/serverfn",
  test: (v) => {
    if (typeof v !== "function")
      return false;
    if (!(TSS_SERVER_FUNCTION in v))
      return false;
    return !!v[TSS_SERVER_FUNCTION];
  },
  toSerializable: ({ serverFnMeta }) => ({ functionId: serverFnMeta.id }),
  fromSerializable: ({ functionId }) => {
    const fn = async (opts, signal) => {
      const serverFn = await getServerFnById(functionId, { origin: "client" });
      const result = await serverFn({
        data: opts?.data,
        context: opts?.context,
        method: serverFn.method ?? "GET"
      }, signal);
      if ("error" in result)
        throw result.error;
      return result.result;
    };
    return fn;
  }
});

// examples/tanstack-start-solid/node_modules/@tanstack/start-server-core/dist/esm/createStartHandler.js
init_esm();
init_esm5();
init_esm2();
init_esm3();
function getStartResponseHeaders(router) {
  const headers = new Headers({ "content-type": "text/html; charset=utf-8" });
  const matches = _getRenderedMatches(router.stores.matches.get());
  return matches.some((match) => match.headers) ? mergeHeaders(headers, ...matches.map((match) => match.headers)) : headers;
}
var cachedEntries;
var defaultCsrfMiddleware = createCsrfMiddleware({ filter: (ctx) => ctx.handlerType === "serverFn" });
var getCachedBaseManifest = createCachedBaseManifestLoader(() => getStartManifest());
var getProdBaseManifest = () => getCachedBaseManifest();
var getBaseManifest = false === "true" ? getStartManifest : getProdBaseManifest;
var createEarlyHintsForRequest = false === "true" ? () => {
  return;
} : createEarlyHintsCollector;
async function loadEntries() {
  const [routerEntry, startEntry, pluginAdapters] = await Promise.all([
    Promise.resolve().then(() => (init_router3(), exports_router)),
    Promise.resolve().then(() => exports___tanstack_start_entry),
    Promise.resolve().then(() => (init___tanstack_start_plugin_adapters(), exports___tanstack_start_plugin_adapters))
  ]);
  return {
    routerEntry,
    startEntry,
    pluginAdapters
  };
}
function getEntries() {
  if (!cachedEntries)
    cachedEntries = loadEntries().then((entries) => {
      cachedEntries = entries;
      return entries;
    });
  return cachedEntries;
}
var ROUTER_BASEPATH = "/";
var SERVER_FN_BASE = "/_serverFn/";
var IS_PRERENDERING = process.env.TSS_PRERENDERING === "true";
var IS_SHELL_ENV = process.env.TSS_SHELL === "true";
var IS_DEV = false;
var ERR_NO_RESPONSE = IS_DEV ? `It looks like you forgot to return a response from your server route handler. If you want to defer to the app router, make sure to have a component set in this route.` : "Internal Server Error";
var ERR_NO_DEFER = IS_DEV ? `You cannot defer to the app router if there is no component defined on this route.` : "Internal Server Error";
function throwRouteHandlerError() {
  throw new Error(ERR_NO_RESPONSE);
}
function throwIfMayNotDefer() {
  throw new Error(ERR_NO_DEFER);
}
function getResponseFromResult(result) {
  return isSsrResponse(result) || result instanceof Response ? result : result?.response;
}
function disposeResponseResult(result, reason) {
  const response = getResponseFromResult(result);
  if (isSsrResponse(response) || response instanceof Response)
    disposeSsrResponse(response, reason);
}
function inheritsResponseOwnership(ownership, body) {
  const ownedBody = ownership.response.body;
  return body === ownedBody || ownedBody.locked;
}
function disposeResponseOwnership(ownership, reason) {
  const { response, sourceBody, streamResponse } = ownership;
  streamResponse?.dispose(reason);
  if (!streamResponse || response.body !== sourceBody)
    response.body.cancel(reason).catch(() => {});
}
function getOwnedResponse(ownership) {
  const { response, sourceBody, streamResponse } = ownership;
  if (!streamResponse)
    return response;
  if (streamResponse.response === response && response.body === sourceBody)
    return streamResponse;
  if (response.body === sourceBody)
    return {
      ...streamResponse,
      response
    };
  return {
    ...streamResponse,
    response,
    dispose(reason) {
      disposeResponseOwnership(ownership, reason);
    }
  };
}
function createLateResponseDisposer(signal) {
  return (result) => disposeResponseResult(result, signal.reason);
}
async function executeMiddleware2(middlewares, terminal, ctx, signal, event, terminalNext) {
  let index = -1;
  let responseOwnership;
  let returnedDepth = Infinity;
  const disposeAbandonedResult = createLateResponseDisposer(signal);
  const adoptResponse = (exposed, streamResponse) => {
    const current = responseOwnership;
    const body = exposed instanceof Response ? exposed.body : null;
    const response = exposed;
    if (streamResponse && !body && streamResponse !== current?.streamResponse)
      streamResponse.dispose("Response body dropped by Start reconciliation");
    if (current && current.response === exposed)
      current.streamResponse ??= streamResponse;
    else if (current && body && inheritsResponseOwnership(current, body)) {
      if (body === current.response.body)
        transferResponseProtocol(current.response, response);
      current.response = response;
      current.streamResponse ??= streamResponse;
    } else {
      if (current) {
        responseOwnership = undefined;
        disposeResponseOwnership(current, "middleware response replaced");
      }
      responseOwnership = body ? {
        response,
        sourceBody: body,
        streamResponse
      } : undefined;
    }
    ctx.response = exposed;
  };
  const disposeCurrentBody = (reason) => {
    const current = responseOwnership;
    responseOwnership = undefined;
    if (current)
      disposeResponseOwnership(current, reason);
  };
  const setResponse = (response, caller) => {
    const owned = response !== undefined && response === responseOwnership?.response;
    const ssrResponse = !owned && isSsrResponse(response) ? response : undefined;
    const exposed = ssrResponse ? ssrResponse.response : response;
    if (returnedDepth <= caller) {
      if (exposed !== ctx.response)
        disposeResponseResult(response, "late middleware response");
      return;
    }
    if (!owned)
      adoptResponse(exposed, ssrResponse?.serverSsrCleanup === "stream" ? ssrResponse : undefined);
    if (exposed instanceof Response) {
      const reconciled = reconcileResponse(exposed, event, disposeCurrentBody);
      if (reconciled !== exposed)
        adoptRebuilt(exposed, reconciled);
    }
  };
  const adoptRebuilt = (exposed, rebuilt) => {
    const current = responseOwnership;
    if (current?.response === exposed && rebuilt.body) {
      current.response = rebuilt;
      ctx.response = rebuilt;
    } else
      adoptResponse(rebuilt);
  };
  let nextPromise;
  function next(nextCtx) {
    const result = runNext(index, nextCtx);
    nextPromise = result;
    return result;
  }
  async function runNext(caller, nextCtx) {
    signal.throwIfAborted();
    if (nextCtx) {
      if (nextCtx.context)
        ctx.context = safeObjectMerge(ctx.context, nextCtx.context);
      const keys = Object.keys(nextCtx);
      for (let i = 0;i < keys.length; i++) {
        const key = keys[i];
        if (key === "response")
          setResponse(nextCtx.response, caller);
        else if (key !== "context")
          ctx[key] = nextCtx[key];
      }
    }
    const depth = ++index;
    const isTerminal = depth === middlewares.length;
    const middleware = depth < middlewares.length ? middlewares[depth] : isTerminal ? terminal : undefined;
    const middlewareNext = isTerminal && terminalNext ? terminalNext : next;
    if (!middleware)
      return ctx;
    let result;
    try {
      const pending = middleware({
        ...ctx,
        next: middlewareNext
      });
      if (nextPromise && pending === nextPromise) {
        nextPromise = undefined;
        result = await pending;
        signal.throwIfAborted();
      } else if (!isPromise(pending)) {
        result = pending;
        signal.throwIfAborted();
      } else
        result = await waitForReason(pending, signal, disposeAbandonedResult, disposeAbandonedResult);
    } catch (err) {
      if (depth < returnedDepth)
        returnedDepth = depth;
      if (returnedDepth > caller)
        adoptResponse(ctx.response);
      if (signal.aborted) {
        if (result !== undefined)
          disposeAbandonedResult(result);
        if (err !== signal.reason)
          disposeAbandonedResult(err);
        throw signal.reason;
      }
      if (err instanceof Response) {
        setResponse(ctx.handlerType === "serverFn" ? toThrownServerFnResponse(err) : err, caller);
        return ctx;
      }
      throw err;
    }
    if (depth < returnedDepth)
      returnedDepth = depth;
    if (isTerminal && terminalNext && !result)
      throwRouteHandlerError();
    if (isTerminal && !terminalNext && result instanceof DeferredResponse) {
      if (returnedDepth > caller) {
        adoptResponse(undefined);
        adoptResponse(result.createResponse(event));
      }
      return ctx;
    }
    if (result && result !== ctx) {
      const response = getResponseFromResult(result);
      if (response !== undefined) {
        if (ctx.response !== responseOwnership?.response && ctx.response !== response && returnedDepth > caller)
          adoptResponse(ctx.response);
        setResponse(response, caller);
      } else
        setResponse(ctx.response, caller);
      if (returnedDepth > caller && response !== result && result.context && result.context !== ctx.context)
        ctx.context = safeObjectMerge(ctx.context, result.context);
    } else
      setResponse(ctx.response, caller);
    return ctx;
  }
  try {
    await runNext(-1);
    let response = ctx.response;
    if (!response)
      throwRouteHandlerError();
    if (signal.aborted)
      throw signal.reason;
    returnedDepth = -1;
    if (middlewares.length && ctx.handlerType === "serverFn") {
      const restored = restoreResponseProtocol(response, event);
      if (restored !== response) {
        adoptRebuilt(response, restored);
        response = restored;
      }
    }
    return responseOwnership ? getOwnedResponse(responseOwnership) : response;
  } catch (err) {
    returnedDepth = -1;
    if (responseOwnership)
      disposeResponseOwnership(responseOwnership, signal.aborted ? signal.reason : err);
    throw err;
  }
}
function createStartHandler(cbOrOptions) {
  const handlerOptions = typeof cbOrOptions === "function" ? {} : cbOrOptions;
  const cb = typeof cbOrOptions === "function" ? cbOrOptions : cbOrOptions.handler;
  const finalManifestResolver = createFinalManifestResolver({
    ...handlerOptions,
    cacheCreateTransform: false !== "true"
  });
  const resolveManifestForRequest = false === "true" ? finalManifestResolver.resolveUncached : finalManifestResolver.resolveCached;
  if (false !== "true")
    finalManifestResolver.warmup({ getBaseManifest: () => getBaseManifest(undefined) });
  const startRequestResolver = async (request, requestOpts, event) => {
    const signal = request.signal;
    let router;
    let routerPromise;
    let responseOwnsCleanup = false;
    let response;
    try {
      signal.throwIfAborted();
      const requestUrl = event.requestUrl;
      let url = requestUrl;
      const pathname = url.pathname;
      if (!SERVER_FN_BASE || !pathname.startsWith(SERVER_FN_BASE) || pathname.includes("%") || pathname.startsWith("//")) {
        const normalized = getNormalizedURL(requestUrl);
        url = normalized.url;
        if (normalized.handledProtocolRelativeURL)
          return finalizeResponse(Response.redirect(url, 308), event);
      }
      const pendingEntries = getEntries();
      const entries = isPromise(pendingEntries) ? await waitForReason(pendingEntries, signal) : pendingEntries;
      const isServerFnRequest = !!SERVER_FN_BASE && url.pathname.startsWith(SERVER_FN_BASE);
      const startInstance = entries.startEntry.startInstance;
      let startOptions;
      if (startInstance) {
        const pendingStartOptions = startInstance.getOptions();
        startOptions = isPromise(pendingStartOptions) ? await waitForReason(pendingStartOptions, signal) : pendingStartOptions;
        signal.throwIfAborted();
      } else
        startOptions = {};
      const { hasPluginAdapters, pluginSerializationAdapters } = entries.pluginAdapters;
      const serializationAdapters = [
        ...startOptions.serializationAdapters || [],
        ...hasPluginAdapters ? pluginSerializationAdapters : [],
        ServerFunctionSerializationAdapter
      ];
      const requestStartOptions = {
        ...startOptions,
        requestMiddleware: startInstance ? startOptions.requestMiddleware : isServerFnRequest ? [defaultCsrfMiddleware] : undefined,
        serializationAdapters
      };
      const requestMiddleware = requestStartOptions.requestMiddleware;
      let executedRequestMiddlewares;
      let flattenedRequestMiddlewares = [];
      if (requestMiddleware?.length) {
        executedRequestMiddlewares = /* @__PURE__ */ new Set;
        flattenedRequestMiddlewares = flattenMiddlewares(requestMiddleware, undefined, executedRequestMiddlewares);
      }
      const getRouter = () => {
        routerPromise ??= (async () => {
          signal.throwIfAborted();
          const routerUrl = url === requestUrl ? getNormalizedURL(url).url : url;
          const pendingRouter = entries.routerEntry.getRouter();
          const requestRouter = isPromise(pendingRouter) ? await waitForReason(pendingRouter, signal) : pendingRouter;
          let isShell = IS_SHELL_ENV;
          if (IS_PRERENDERING && !isShell)
            isShell = request.headers.get(HEADERS.TSS_SHELL) === "true";
          const history2 = createServerHistory(routerUrl.pathname + routerUrl.search + routerUrl.hash);
          requestRouter.update({
            history: history2,
            isShell,
            isPrerendering: IS_PRERENDERING,
            origin: requestRouter.options.origin ?? routerUrl.origin,
            defaultSsr: requestStartOptions.defaultSsr,
            serializationAdapters: requestRouter.options.serializationAdapters?.length ? [...requestStartOptions.serializationAdapters, ...requestRouter.options.serializationAdapters] : requestStartOptions.serializationAdapters,
            basepath: ROUTER_BASEPATH
          });
          router = requestRouter;
          return requestRouter;
        })();
        return routerPromise;
      };
      const handlerType = isServerFnRequest ? "serverFn" : "router";
      const startContext = {
        getRouter,
        startOptions: requestStartOptions,
        request,
        executedRequestMiddlewares,
        handlerType
      };
      let terminal;
      if (isServerFnRequest) {
        if (false)
          ;
        const serverFnId = url.pathname.slice(SERVER_FN_BASE.length).split("/")[0];
        if (!serverFnId)
          throw new Error("Invalid server action param for serverFnId");
        terminal = ({ context }) => runWithStartContext({
          ...startContext,
          contextAfterGlobalMiddlewares: context
        }, () => handleServerAction({
          request,
          serverFnId
        }));
      } else {
        const executeRouter = async (serverContext, matchedRoutes, routerInstance) => {
          if (!/(^|,)\s*(\*\/\*|text\/html)/.test(request.headers.get("Accept") || "*/*"))
            return normalizeSsrResponse(Response.json({ error: "Only HTML requests are supported here" }, { status: 406 }));
          const pendingManifest = resolveManifestForRequest({
            request,
            requestInlineCss: requestOpts?.inlineCss,
            getBaseManifest: () => getBaseManifest(matchedRoutes)
          });
          const manifest = isPromise(pendingManifest) ? await waitForReason(pendingManifest, signal) : pendingManifest;
          const earlyHints = createEarlyHintsForRequest(requestOpts);
          earlyHints?.collectStatic({
            manifest,
            matchedRoutes
          });
          const storedStartContext = getStartContext({ throwIfNotFound: false });
          attachRouterServerSsrUtils({
            router: routerInstance,
            manifest,
            getRequestAssets: () => storedStartContext?.requestAssets
          });
          routerInstance.options.additionalContext = { serverContext };
          await routerInstance.load({
            _signal: signal,
            _skipLocationUpdate: true
          });
          signal.throwIfAborted();
          if (routerInstance._serverResult?.type === "redirect")
            return normalizeSsrResponse(routerInstance._serverResult.redirect);
          earlyHints?.collectDynamic(_getRenderedMatches(routerInstance.stores.matches.get()));
          await routerInstance.serverSsr.dehydrate({
            requestAssets: storedStartContext?.requestAssets,
            signal
          });
          signal.throwIfAborted();
          const responseHeaders = getStartResponseHeaders(routerInstance);
          earlyHints?.appendResponseHeaders(responseHeaders);
          signal.throwIfAborted();
          return normalizeSsrResponse(await cb({
            request,
            router: routerInstance,
            responseHeaders
          }));
        };
        terminal = ({ context }) => runWithStartContext({
          ...startContext,
          contextAfterGlobalMiddlewares: context
        }, () => handleServerRoutes({
          getRouter,
          request,
          executeRouter,
          context,
          executedRequestMiddlewares,
          signal,
          event
        }));
      }
      const middlewareCtx = {
        request,
        pathname: url.pathname,
        handlerType,
        context: createNullProtoObject(requestOpts?.context)
      };
      let middlewareResponse;
      try {
        if (!isServerFnRequest && flattenedRequestMiddlewares.length === 0)
          middlewareResponse = await terminal(middlewareCtx);
        else
          middlewareResponse = await executeMiddleware2(flattenedRequestMiddlewares.map((d) => d.options.server), terminal, middlewareCtx, signal, event);
      } catch (error) {
        if (signal.aborted)
          throw error;
        if (error instanceof Response)
          middlewareResponse = reconcileResponse(error, event);
        else if (!isServerFnRequest)
          throw error;
        else {
          const disposeLate = createLateResponseDisposer(signal);
          middlewareResponse = await waitForReason(runWithStartContext({
            ...startContext,
            contextAfterGlobalMiddlewares: middlewareCtx.context
          }, () => createServerFnErrorResponse(error)), signal, disposeLate, disposeLate);
          middlewareResponse = reconcileResponse(middlewareResponse, event);
        }
      }
      let result;
      try {
        result = normalizeSsrResponse(middlewareResponse);
        if (isRedirect(result.response))
          result = await handleRedirectResponse(result, getRouter, signal, isServerFnRequest && request.headers.get("x-tsr-serverFn") === "true", event);
        if (request.method === "HEAD" && result.response.body !== null) {
          const source = result.response;
          result = stripSsrResponseBody(result, "HEAD body stripped");
          transferResponseMetadata(source, result.response);
        }
      } catch (error) {
        disposeResponseResult(middlewareResponse, signal.aborted ? signal.reason : error);
        throw error;
      }
      bindSsrResponseToRequest(router, result, signal);
      signal.throwIfAborted();
      responseOwnsCleanup = result.serverSsrCleanup === "stream";
      response = result.response;
    } finally {
      if (router?.serverSsr && !responseOwnsCleanup) {
        router.serverSsr.cleanup();
        if (response)
          response = finalizeResponse(response, event);
      }
    }
    return response;
  };
  return withStartRequest(startRequestResolver);
}
var relativeRedirectProtocols = /* @__PURE__ */ new Set;
var SERIALIZED_REDIRECT_HEADERS = /* @__PURE__ */ new Map([
  ["content-type", "application/json"],
  ["location", null],
  [X_TSS_RAW_RESPONSE, null],
  [X_TSS_SERIALIZED, null]
]);
async function handleRedirectResponse(ssrResponse, getRouter, signal, serializeRedirect, event) {
  signal.throwIfAborted();
  const redirect = ssrResponse.response;
  if (!isRedirect(redirect))
    return ssrResponse;
  const opts = redirect.options;
  const href = redirect.headers.get("Location") || opts.href;
  if (!href && opts.to && typeof opts.to === "string" && !opts.to.startsWith("/"))
    throw new Error(`Server side redirects must use absolute paths via the 'href' or 'to' options. The redirect() method's "to" property accepts an internal path only. Use the "href" property to provide an external URL. Received: ${JSON.stringify(opts)}`);
  if (!href && [
    "params",
    "search",
    "hash"
  ].some((d) => typeof opts[d] === "function"))
    throw new Error(`Server side redirects must use static search, params, and hash values and do not support functional values. Received functional values for: ${Object.keys(opts).filter((d) => typeof opts[d] === "function").map((d) => `"${d}"`).join(", ")}`);
  signal.throwIfAborted();
  if (href && !isDangerousProtocol(href, relativeRedirectProtocols)) {
    opts.href = href;
    redirect.headers.set("Location", href);
  } else {
    const router = await getRouter();
    signal.throwIfAborted();
    router.resolveRedirect(redirect);
  }
  if (serializeRedirect) {
    const redirectOptions = { ...opts };
    delete redirectOptions.headers;
    redirectOptions.isSerializedRedirect = true;
    const responseHeaders = new Headers(redirect.headers);
    responseHeaders.set("content-type", "application/json");
    responseHeaders.delete("location");
    responseHeaders.delete(X_TSS_RAW_RESPONSE);
    responseHeaders.delete(X_TSS_SERIALIZED);
    const body = JSON.stringify(redirectOptions);
    if (body === undefined)
      throw new TypeError("Value is not JSON serializable");
    disposeSsrResponse(ssrResponse, "redirect response replaced");
    return {
      response: createFinalizedResponse(body, responseHeaders, SERIALIZED_REDIRECT_HEADERS, event),
      serverSsrCleanup: "none"
    };
  }
  ssrResponse.response = finalizeResponse(redirect, event);
  return ssrResponse;
}
function withParsedParams(handler, matchedRoutes) {
  if (!matchedRoutes.some((route) => route.options.params?.parse ?? route.options.parseParams))
    return handler;
  return (ctx) => {
    const params = Object.assign(Object.create(null), ctx.params);
    for (const route of matchedRoutes) {
      const parse = route.options.params?.parse ?? route.options.parseParams;
      if (parse)
        Object.assign(params, parse(params));
    }
    return handler({
      ...ctx,
      params
    });
  };
}
async function handleServerRoutes({ getRouter, request, executeRouter, context, executedRequestMiddlewares, signal, event }) {
  const router = await getRouter();
  const { pathname } = router.latestLocation;
  const [matchedRoutes, rawParams, foundRoute] = router.getMatchedRoutes(pathname);
  const isExactMatch = foundRoute && rawParams["**"] === undefined;
  const routeMiddlewares = [];
  let terminalHandler = (ctx) => executeRouter(ctx.context, matchedRoutes, router);
  let terminalNext;
  for (const route of matchedRoutes) {
    const serverMiddleware = route.options.server?.middleware;
    if (serverMiddleware) {
      const flattened = flattenMiddlewares(serverMiddleware);
      for (const m of flattened)
        if (!executedRequestMiddlewares?.has(m))
          routeMiddlewares.push(m.options.server);
    }
  }
  const server = foundRoute?.options.server;
  if (server?.handlers && isExactMatch) {
    const handlers = typeof server.handlers === "function" ? server.handlers({ createHandlers: (d) => d }) : server.handlers;
    const requestMethod = request.method.toUpperCase();
    const handler = requestMethod === "HEAD" ? handlers["HEAD"] ?? handlers["GET"] ?? handlers["ANY"] : handlers[requestMethod] ?? handlers["ANY"];
    if (handler) {
      const mayDefer = !!foundRoute.options.component;
      if (typeof handler !== "function") {
        if (handler.middleware?.length) {
          const handlerMiddlewares = flattenMiddlewares(handler.middleware);
          for (const m of handlerMiddlewares)
            routeMiddlewares.push(m.options.server);
        }
      }
      const routeHandler = typeof handler === "function" ? handler : handler.handler;
      if (routeHandler) {
        const parsedHandler = withParsedParams(routeHandler, matchedRoutes);
        if (!mayDefer) {
          terminalHandler = parsedHandler;
          terminalNext = throwIfMayNotDefer;
        } else
          routeMiddlewares.push(parsedHandler);
      }
    }
  }
  const response = await executeMiddleware2(routeMiddlewares, terminalHandler, {
    request,
    context,
    params: rawParams,
    pathname,
    handlerType: "router"
  }, signal, event, terminalNext);
  return normalizeSsrResponse(response);
}
// examples/tanstack-start-solid/node_modules/@tanstack/solid-start/dist/default-entry/esm/server.js
var fetch = createStartHandler(defaultStreamHandler2);
var createServerEntry2 = createServerEntry;
var server_default = createServerEntry2({ fetch });

// forge-start:forge-start:server
if (typeof server_default?.fetch !== "function")
  throw new Error("Forge TanStack Start: server entry must export a default fetch handler");
var assets = new Map([["/_forge/start/client-4sqp6jx2.js", "text/javascript; charset=utf-8"]]);
var forge_start_server_default = { fetch(request, ...options) {
  const path = new URL(request.url).pathname;
  const type = assets.get(path);
  if (type && (request.method === "GET" || request.method === "HEAD")) {
    const file = Bun.file(new URL("./public" + path, import.meta.url));
    return new Response(request.method === "HEAD" ? null : file, {
      headers: { "content-type": type, "cache-control": "public, max-age=31536000, immutable" }
    });
  }
  if (path.startsWith("/_forge/start/"))
    return new Response(null, { status: 404 });
  return server_default.fetch(request, ...options);
} };
export {
  forge_start_server_default as default
};
