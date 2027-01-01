// tests/apps/tanstack-start/node_modules/@tanstack/start-client-core/dist/esm/constants.js
var TSS_FORMDATA_CONTEXT = "__TSS_CONTEXT";
var TSS_SERVER_FUNCTION = Symbol.for("TSS_SERVER_FUNCTION");
var TSS_SERVER_FUNCTION_FACTORY = Symbol.for("TSS_SERVER_FUNCTION_FACTORY");
var X_TSS_RAW_RESPONSE = "x-tss-raw";
var TSS_CONTENT_TYPE_FRAMED = "application/x-tss-framed";
var TSS_CONTENT_TYPE_FRAMED_VERSIONED = `${TSS_CONTENT_TYPE_FRAMED}; v=1`;

// inline-browser:../getStartOptions.js
var getStartOptions = () => window.__TSS_START_OPTIONS__;

// inline-browser:./getStartOptions.js
var getStartOptions2 = () => window.__TSS_START_OPTIONS__;

// tests/apps/tanstack-start/node_modules/cookie-es/dist/index.mjs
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

// tests/apps/tanstack-start/node_modules/@tanstack/router-core/dist/esm/ssr/headers.js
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

// tests/apps/tanstack-start/node_modules/@tanstack/router-core/dist/esm/not-found.js
function isNotFound(obj) {
  return obj?.isNotFound === true;
}

// tests/apps/tanstack-start/node_modules/@tanstack/router-core/dist/esm/redirect.js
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

// tests/apps/tanstack-start/node_modules/@tanstack/router-core/dist/esm/isServer/client.js
var isServer = false;

// tests/apps/tanstack-start/node_modules/@tanstack/router-core/dist/esm/invariant.js
function invariant() {
  throw new Error("Invariant failed");
}

// tests/apps/tanstack-start/node_modules/@tanstack/router-core/dist/esm/qss.js
function encode(obj, stringify = String) {
  let result;
  for (const key in obj) {
    const val = obj[key];
    if (val !== undefined)
      (result ||= new URLSearchParams).set(key, stringify(val));
  }
  return result ? result.toString() : "";
}

// tests/apps/tanstack-start/node_modules/seroval/dist/opaque-reference-LxgFb6Sy.js
var PROMISE_CONSTRUCTOR = () => {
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
};
var ITERATOR_CONSTRUCTOR = (symbol) => (sequence) => () => {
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
};
var ASYNC_ITERATOR_CONSTRUCTOR = (symbol, createPromise) => (stream) => () => {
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
        return Promise.reject(value);
      return {
        done: true,
        value
      };
    }
  };
  return instance;
};
var ARRAY_BUFFER_CONSTRUCTOR = (b64) => {
  const decoded = atob(b64);
  const length = decoded.length;
  const arr = new Uint8Array(length);
  for (let i = 0;i < length; i++)
    arr[i] = decoded.charCodeAt(i);
  return arr.buffer;
};
var MIN_JSON_STRINGIFY_LENGTH = 64;
var NEEDS_ESCAPE = /["\\\n\r\b\t\f<\u2028\u2029]/;
var JSON_ESCAPE_DIFFERENCES = /[\x00-\x07\x0b\x0e-\x1f\ud800-\udfff]/;
var LESS_THAN = /</g;
var LINE_SEPARATOR = /\u2028/g;
var PARAGRAPH_SEPARATOR = /\u2029/g;
function escapeCharCode(code) {
  switch (code) {
    case 34:
      return "\\\"";
    case 92:
      return "\\\\";
    case 10:
      return "\\n";
    case 13:
      return "\\r";
    case 8:
      return "\\b";
    case 9:
      return "\\t";
    case 12:
      return "\\f";
    case 60:
      return "\\x3C";
    case 8232:
      return "\\u2028";
    case 8233:
      return "\\u2029";
    default:
      return;
  }
}
function serializeString(input) {
  const str = "" + input;
  if (!NEEDS_ESCAPE.test(str))
    return str;
  if (str.length >= MIN_JSON_STRINGIFY_LENGTH && !JSON_ESCAPE_DIFFERENCES.test(str)) {
    let result = JSON.stringify(str).slice(1, -1);
    if (result.includes("<"))
      result = result.replace(LESS_THAN, "\\x3C");
    if (result.includes("\u2028"))
      result = result.replace(LINE_SEPARATOR, "\\u2028");
    if (result.includes("\u2029"))
      result = result.replace(PARAGRAPH_SEPARATOR, "\\u2029");
    return result;
  }
  let result = "";
  let lastPos = 0;
  let replacement;
  for (let i = 0, len = str.length;i < len; i++) {
    replacement = escapeCharCode(str.charCodeAt(i));
    if (replacement) {
      result += str.slice(lastPos, i) + replacement;
      lastPos = i + 1;
    }
  }
  return result + str.slice(lastPos);
}
var JSON_COMPATIBLE = /^(?:[^"\\\x00-\x1f]|\\["\\nrbtf])*$/;
var ESCAPE_SEQUENCE = /(\\\\|\\"|\\n|\\r|\\b|\\t|\\f|\\u2028|\\u2029|\\x3C)/g;
function deserializeString(str) {
  if (typeof str !== "string")
    return str.replace(ESCAPE_SEQUENCE, deserializeString);
  let index = str.indexOf("\\");
  if (index === -1)
    return str;
  if (JSON_COMPATIBLE.test(str))
    return JSON.parse('"' + str + '"');
  let result = "";
  let lastPos = 0;
  const last = str.length - 1;
  while (index !== -1 && index < last) {
    let replacement;
    let length = 2;
    switch (str.charCodeAt(index + 1)) {
      case 92:
        replacement = "\\";
        break;
      case 34:
        replacement = '"';
        break;
      case 110:
        replacement = `
`;
        break;
      case 114:
        replacement = "\r";
        break;
      case 98:
        replacement = "\b";
        break;
      case 116:
        replacement = "\t";
        break;
      case 102:
        replacement = "\f";
        break;
      case 120:
        if (str.startsWith("3C", index + 2)) {
          replacement = "<";
          length = 4;
        }
        break;
      case 117:
        if (str.startsWith("2028", index + 2)) {
          replacement = "\u2028";
          length = 6;
        } else if (str.startsWith("2029", index + 2)) {
          replacement = "\u2029";
          length = 6;
        }
    }
    if (replacement) {
      result += str.slice(lastPos, index) + replacement;
      lastPos = index + length;
      index = str.indexOf("\\", lastPos);
    } else
      index = str.indexOf("\\", index + 1);
  }
  return result + str.slice(lastPos);
}
function getProdMessage(code, step) {
  return "Seroval " + code + (step ? " (" + step + ")" : "") + ": https://seroval.pages.dev/docs/errors/" + code;
}
var STEPS = {
  parsing: "parse",
  serialization: "serialize",
  deserialization: "deserialize"
};
var STEP_CODES = {
  parse: "SRV014",
  serialize: "SRV015",
  deserialize: "SRV016"
};
function getMessage(init) {
  return getProdMessage(init.code, init.step);
}
function resolveStepInit(type, cause) {
  const step = STEPS[type];
  if (!step)
    return {
      code: STEP_CODES.parse,
      details: { cause },
      message: undefined
    };
  if (cause instanceof SerovalError)
    return {
      code: cause.code,
      step,
      details: { cause },
      message: undefined,
      path: Array.isArray(cause.path) ? cause.path.slice() : undefined,
      nodeType: cause.nodeType,
      nodeId: cause.nodeId,
      tag: cause.tag,
      limit: cause.limit,
      detail: cause.detail
    };
  return {
    code: STEP_CODES[step],
    step,
    details: { cause }
  };
}
function createInit(code, details, fields) {
  return {
    code,
    details,
    ...fields
  };
}
function isNode(value) {
  return typeof value === "object" && value !== null && typeof value.t === "number";
}
var SerovalError = class SerovalError extends Error {
  constructor(type, cause, init) {
    const resolved = init ?? resolveStepInit(type, cause);
    super(getMessage(resolved), { cause });
    this.name = "SerovalError";
    this.cause = cause;
    this.code = resolved.code;
    if (resolved.step)
      this.step = resolved.step;
    if (resolved.path)
      this.path = resolved.path;
    if (resolved.nodeType !== undefined)
      this.nodeType = resolved.nodeType;
    if (resolved.nodeId !== undefined)
      this.nodeId = resolved.nodeId;
    if (resolved.tag !== undefined)
      this.tag = resolved.tag;
    if (resolved.limit !== undefined)
      this.limit = resolved.limit;
    if (resolved.detail !== undefined)
      this.detail = resolved.detail;
    if (!init && cause instanceof SerovalError && cause.step === undefined && Object.isExtensible(cause))
      cause.step = resolved.step;
  }
};
var SerovalParserError = class extends SerovalError {
  constructor(cause) {
    super("parsing", cause);
    this.name = "SerovalParserError";
  }
};
var SerovalDeserializationError = class extends SerovalError {
  constructor(cause) {
    super("deserialization", cause);
    this.name = "SerovalDeserializationError";
  }
};
var SerovalUnsupportedTypeError = class extends SerovalError {
  constructor(value) {
    super("", undefined, createInit("SRV001", { value }));
    this.value = value;
    this.name = "SerovalUnsupportedTypeError";
  }
};
var SerovalUnsupportedNodeError = class extends SerovalError {
  constructor(node, detail) {
    const fields = {
      nodeType: node.t,
      detail
    };
    if (typeof node.i === "number")
      fields.nodeId = node.i;
    super("", undefined, createInit("SRV002", {
      nodeType: node.t,
      nodeId: fields.nodeId,
      detail
    }, fields));
    this.name = "SerovalUnsupportedNodeError";
  }
};
var SerovalMissingPluginError = class extends SerovalError {
  constructor(tag) {
    super("", undefined, createInit("SRV003", { tag }, { tag }));
    this.name = "SerovalMissingPluginError";
  }
};
var SerovalPluginValidationError = class extends SerovalError {
  constructor(tag, field) {
    super("", undefined, createInit("SRV013", {
      tag,
      field
    }, { tag }));
    this.field = field;
    this.name = "SerovalPluginValidationError";
  }
};
var SerovalMissingInstanceError = class extends SerovalError {
  constructor(tag) {
    super("", undefined, createInit("SRV004", { tag }, { tag }));
    this.name = "SerovalMissingInstanceError";
  }
};
var SerovalMissingReferenceForIdError = class extends SerovalError {
  constructor(id) {
    super("", undefined, createInit("SRV006", { id }));
    this.name = "SerovalMissingReferenceForIdError";
  }
};
var SerovalUnknownTypedArrayError = class extends SerovalError {
  constructor(name) {
    super("", undefined, createInit("SRV007", { name }));
    this.name = "SerovalUnknownTypedArrayError";
  }
};
var SerovalMalformedNodeError = class extends SerovalError {
  constructor(node, detail) {
    const fields = { detail };
    if (isNode(node)) {
      fields.nodeType = node.t;
      if (typeof node.i === "number")
        fields.nodeId = node.i;
    }
    super("", undefined, createInit("SRV008", {
      nodeType: fields.nodeType,
      nodeId: fields.nodeId,
      detail
    }, fields));
    this.name = "SerovalMalformedNodeError";
  }
};
var SerovalConflictedNodeIdError = class extends SerovalError {
  constructor(node) {
    const nodeId = node.i;
    super("", undefined, createInit("SRV009", { nodeId }, { nodeId }));
    this.name = "SerovalConflictedNodeIdError";
  }
};
var SerovalDepthLimitError = class extends SerovalError {
  constructor(limit) {
    super("", undefined, createInit("SRV010", { limit }, { limit }));
    this.name = "SerovalDepthLimitError";
  }
};
var SerovalStreamConsumedError = class extends SerovalError {
  constructor() {
    super("", undefined, createInit("SRV017", {}));
    this.name = "SerovalStreamConsumedError";
  }
};
var SerovalBase64LimitError = class extends SerovalError {
  constructor(limit) {
    super("", undefined, createInit("SRV020", { limit }, { limit }));
    this.name = "SerovalBase64LimitError";
  }
};
var SYM_ASYNC_ITERATOR = Symbol.asyncIterator;
var SYM_HAS_INSTANCE = Symbol.hasInstance;
var SYM_IS_CONCAT_SPREADABLE = Symbol.isConcatSpreadable;
var SYM_ITERATOR = Symbol.iterator;
var SYM_MATCH = Symbol.match;
var SYM_MATCH_ALL = Symbol.matchAll;
var SYM_REPLACE = Symbol.replace;
var SYM_SEARCH = Symbol.search;
var SYM_SPECIES = Symbol.species;
var SYM_SPLIT = Symbol.split;
var SYM_TO_PRIMITIVE = Symbol.toPrimitive;
var SYM_TO_STRING_TAG = Symbol.toStringTag;
var SYM_UNSCOPABLES = Symbol.unscopables;
var TEMPORAL_TYPE_NAME = {
  [0]: "Instant",
  [1]: "Duration",
  [2]: "PlainDate",
  [3]: "PlainDateTime",
  [4]: "PlainMonthDay",
  [5]: "PlainTime",
  [6]: "PlainYearMonth",
  [7]: "ZonedDateTime"
};
var SYMBOL_REF = {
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
function createInverseSymbolTable() {
  const result = {};
  for (let i = 0;i <= 12; i++)
    result[SYMBOL_REF[i]] = i;
  return result;
}
var INV_SYMBOL_REF = /* @__PURE__ */ createInverseSymbolTable();
var CONSTANT_VAL = {
  [2]: true,
  [3]: false,
  [1]: undefined,
  [0]: null,
  [4]: -0,
  [5]: Infinity,
  [6]: -Infinity,
  [7]: NaN
};
var ERROR_CONSTRUCTOR = {
  [0]: Error,
  [1]: EvalError,
  [2]: RangeError,
  [3]: ReferenceError,
  [4]: SyntaxError,
  [5]: TypeError,
  [6]: URIError
};
function createErrorConstructorStringTable() {
  const result = {};
  for (let i = 0;i <= 6; i++)
    result[i] = ERROR_CONSTRUCTOR[i].name;
  return result;
}
var ERROR_CONSTRUCTOR_STRING = /* @__PURE__ */ createErrorConstructorStringTable();
function isWellKnownSymbol(value) {
  return value in INV_SYMBOL_REF;
}
var TYPED_ARRAY_CONSTRUCTOR = {
  [8]: Float32Array,
  [9]: Float64Array,
  [2]: Int16Array,
  [3]: Int32Array,
  [1]: Int8Array,
  [5]: Uint16Array,
  [6]: Uint32Array,
  [4]: Uint8Array,
  [7]: Uint8ClampedArray
};
var BIG_INT_TYPED_ARRAY_CONSTRUCTOR = {
  [1]: BigInt64Array,
  [2]: BigUint64Array
};
function getTypedArrayTag(value) {
  if (value instanceof Int8Array)
    return 1;
  if (value instanceof Int16Array)
    return 2;
  if (value instanceof Int32Array)
    return 3;
  if (value instanceof Uint8Array)
    return 4;
  if (value instanceof Uint16Array)
    return 5;
  if (value instanceof Uint32Array)
    return 6;
  if (value instanceof Uint8ClampedArray)
    return 7;
  if (value instanceof Float32Array)
    return 8;
  if (value instanceof Float64Array)
    return 9;
  throw new SerovalUnknownTypedArrayError;
}
function getBigIntTypedArrayTag(value) {
  if (value instanceof BigInt64Array)
    return 1;
  if (value instanceof BigUint64Array)
    return 2;
  throw new SerovalUnknownTypedArrayError;
}
var REFERENCE = /* @__PURE__ */ new Map;
var INV_REFERENCE = /* @__PURE__ */ new Map;
function hasReference(id) {
  return INV_REFERENCE.has(id);
}
function getReferenceID(value) {
  return REFERENCE.get(value);
}
function getReference(id) {
  if (hasReference(id))
    return INV_REFERENCE.get(id);
  throw new SerovalMissingReferenceForIdError(id);
}
var Sequence = class {
  constructor(values, throwAt, doneAt) {
    this.v = values;
    this.t = throwAt;
    this.d = doneAt;
  }
};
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
  for (;; )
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
var createIterator = /* @__PURE__ */ ITERATOR_CONSTRUCTOR(SYM_ITERATOR);
function sequenceToIterator(sequence) {
  return createIterator(sequence);
}
var BRAND = /* @__PURE__ */ Symbol("LiveStream");
function isLiveStream(value) {
  return value != null && value[BRAND] === true;
}
function fireListener(listener, mode, value) {
  try {
    listener[mode](value);
  } catch (error) {
    return [error];
  }
}
var Stream = class {
  constructor(live) {
    this.buffer = [];
    this.listeners = [];
    this.queue = [];
    this.alive = true;
    this.success = false;
    this.busy = false;
    this.dead = 0;
    this.live = live;
  }
  pack() {
    let kept = 0;
    for (let x = 0;x < this.listeners.length; x++) {
      const entry = this.listeners[x];
      if (entry.listener)
        this.listeners[kept++] = entry;
    }
    this.listeners.length = kept;
    this.dead = 0;
  }
  emit(mode, value) {
    if (!(this.live > 1))
      this.buffer.push(value);
    let list = this.listeners;
    let size = list.length;
    if (mode !== "next") {
      this.alive = false;
      this.success = mode === "return";
      this.listeners = [];
      this.dead = 0;
    }
    if (this.busy) {
      this.queue.push([
        mode,
        value,
        list,
        size
      ]);
      return;
    }
    this.busy = true;
    let failure;
    for (;; ) {
      for (let x = 0;x < size; x++) {
        const listener = list[x].listener;
        if (listener) {
          const caught = fireListener(listener, mode, value);
          failure ?? (failure = caught);
        }
      }
      if (!this.queue.length)
        break;
      [mode, value, list, size] = this.queue.shift();
    }
    this.busy = false;
    if (this.dead)
      this.pack();
    if (failure)
      throw failure[0];
  }
  on(listener) {
    if (this.live > 1)
      throw new SerovalStreamConsumedError;
    let failure;
    for (let x = 0;x < this.buffer.length; x++) {
      let mode = "next";
      if (!this.alive && x === this.buffer.length - 1)
        mode = this.success ? "return" : "throw";
      const caught = fireListener(listener, mode, this.buffer[x]);
      failure ?? (failure = caught);
    }
    let entry;
    if (this.alive) {
      entry = { listener };
      this.listeners.push(entry);
    }
    if (this.live) {
      this.live = 2;
      this.buffer.length = 0;
    }
    if (failure)
      throw failure[0];
    return () => {
      if (this.alive && entry?.listener) {
        entry.listener = undefined;
        this.dead++;
        if (!this.busy)
          this.pack();
      }
    };
  }
  endedEvents() {
    if (this.alive || this.live > 1)
      return;
    return {
      values: this.buffer.slice(),
      success: this.success
    };
  }
  next(value) {
    if (this.alive)
      this.emit("next", value);
  }
  throw(value) {
    if (this.alive)
      this.emit("throw", value);
  }
  return(value) {
    if (this.alive)
      this.emit("return", value);
  }
};
function isStream(value) {
  return value instanceof Stream || isLiveStream(value);
}
function createStream() {
  return new Stream;
}
var createAsyncIterable = /* @__PURE__ */ ASYNC_ITERATOR_CONSTRUCTOR(SYM_ASYNC_ITERATOR, PROMISE_CONSTRUCTOR);
function streamToAsyncIterable(stream) {
  return createAsyncIterable(stream);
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
var RESOLVED_PLUGINS = /* @__PURE__ */ new WeakMap;
function matchResolved(resolved, plugins, added) {
  for (let i = 0, len = plugins.length;i < len; i++) {
    const current = plugins[i];
    if (current === resolved[added]) {
      added++;
      if (current.extends) {
        added = matchResolved(resolved, current.extends, added);
        if (added === -1)
          return -1;
      }
    } else {
      const index = resolved.indexOf(current);
      if (index === -1 || index >= added)
        return -1;
    }
  }
  return added;
}
function resolvePlugins(plugins) {
  if (plugins) {
    const cached = RESOLVED_PLUGINS.get(plugins);
    if (cached && matchResolved(cached, plugins, 0) === cached.length)
      return cached;
    const deduped = /* @__PURE__ */ new Set;
    dedupePlugins(deduped, plugins);
    const resolved = [...deduped];
    RESOLVED_PLUGINS.set(plugins, resolved);
    return resolved;
  }
}
function getPlainObjectPlugins(plugins) {
  if (plugins) {
    for (let i = 0, len = plugins.length;i < len; i++)
      if (plugins[i].skipPlainObjects) {
        const result = plugins.filter((plugin) => !plugin.skipPlainObjects);
        return result.length ? result : undefined;
      }
  }
  return plugins;
}
var OpaqueReference = class {
  constructor(value, replacement) {
    this.value = value;
    this.replacement = replacement;
  }
};

// tests/apps/tanstack-start/node_modules/seroval/dist/error-Crr8fWRP.js
function encodeArrayBuffer$1(current) {
  const bytes = new Uint8Array(current);
  if (typeof bytes.toBase64 === "function")
    return bytes.toBase64();
  let result = "";
  for (let i = 0, len = bytes.length;i < len; i++)
    result += String.fromCharCode(bytes[i]);
  return btoa(result);
}
var MIN_NATIVE_BASE64_LENGTH = 512;
function encodeArrayBuffer(current) {
  if (typeof Buffer !== "undefined")
    return Buffer.from(current).toString("base64");
  return encodeArrayBuffer$1(current);
}
function decodeArrayBuffer(source) {
  if (source.length < MIN_NATIVE_BASE64_LENGTH || typeof Buffer === "undefined")
    return ARRAY_BUFFER_CONSTRUCTOR(source);
  const decoded = atob(source);
  const buffer = new ArrayBuffer(decoded.length);
  Buffer.from(buffer).write(decoded, "latin1");
  return buffer;
}
function getErrorConstructor(error) {
  for (let i = 1;i <= 6; i++)
    if (error instanceof ERROR_CONSTRUCTOR[i])
      return i;
  return 0;
}
function getErrorOptions(error, features, aggregate) {
  const options = Object.create(null);
  const construct = aggregate ? "AggregateError" : ERROR_CONSTRUCTOR_STRING[getErrorConstructor(error)];
  if (error.name !== construct)
    options.name = error.name;
  else if (!Object.hasOwn(error, "name") && error.constructor.name !== construct)
    options.name = error.constructor.name;
  for (const name of Object.getOwnPropertyNames(error))
    if (name !== "name" && name !== "message" && (name !== "stack" || features & 4))
      options[name] = error[name];
  return options;
}
function constructError(create) {
  const limit = Error.stackTraceLimit;
  if (typeof limit !== "number")
    return create();
  Reflect.set(Error, "stackTraceLimit", 0);
  try {
    return create();
  } finally {
    Reflect.set(Error, "stackTraceLimit", limit);
  }
}

// tests/apps/tanstack-start/node_modules/seroval/dist/thenable-tCudd1Sl.js
function isThenable(value) {
  return !!value && (typeof value === "object" || typeof value === "function") && "then" in value && typeof value.then === "function";
}
function isNativePromise(value) {
  return value instanceof Promise && Object.getPrototypeOf(value) === Promise.prototype && !Object.hasOwn(value, "then");
}
function isForeignThenable(value) {
  return isThenable(value) && !isNativePromise(value);
}
function isThenMethod(key, value) {
  return key === "then" && typeof value === "function";
}

// tests/apps/tanstack-start/node_modules/seroval/dist/read-tl8VAfXl.js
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
var DEFAULT_MAX_BASE64_LENGTH = 1e6;
var MAX_BIGINT_LENGTH = 1e4;
var MAX_REGEXP_SOURCE_LENGTH = 20000;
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
var MAX_REGEXP_PROPERTY_ESCAPES = 32;
var REGEXP_PROPERTY_ESCAPE = /\\[pP]\{/g;
var REGEXP_EMOJI_ESCAPE = /\\p\{RGI_Emoji/g;
function createBaseDeserializerContext(options) {
  const maxBase64Length = options.maxBase64Length ?? DEFAULT_MAX_BASE64_LENGTH;
  if (!Number.isSafeInteger(maxBase64Length) || maxBase64Length < 0) {
    const error = new RangeError(getProdMessage("SRV019"));
    throw Object.assign(error, { code: "SRV019" });
  }
  const refs = options.refs ?? /* @__PURE__ */ new Map;
  if (!("types" in refs))
    Object.assign(refs, { types: /* @__PURE__ */ new Map });
  return {
    plugins: options.plugins,
    refs,
    features: options.features ?? 127 ^ (options.disabledFeatures ?? 0),
    depthLimit: options.depthLimit || 64,
    maxBase64Length,
    regexpPropertyEscapes: MAX_REGEXP_PROPERTY_ESCAPES,
    settlements: []
  };
}
function createCrossDeserializerContext(options) {
  return {
    base: createBaseDeserializerContext(options),
    marked: undefined
  };
}
function guardIndexedValue(ctx, id) {
  const node = {
    t: 4,
    i: id
  };
  if (id < 0 || !Number.isInteger(id))
    throw new SerovalMalformedNodeError(node, "id must be a non-negative integer");
  if (ctx.refs.has(id))
    throw new SerovalConflictedNodeIdError(node);
}
var ignoreRejection = () => {};
function assignIndexedValue(ctx, id, value) {
  guardIndexedValue(ctx.base, id);
  if (value instanceof Promise)
    value.catch(ignoreRejection);
  const marked = ctx.marked;
  if (!marked || marked.has(id))
    ctx.base.refs.set(id, value);
  return value;
}
function deserializeIndexedValue(ctx, node) {
  const refs = ctx.base.refs;
  if (!refs.has(node.i))
    throw new SerovalMalformedNodeError(node, "reference to an id that is not declared");
  return refs.get(node.i);
}
function deserializeKnownValue(node, record, key) {
  if (Object.hasOwn(record, key))
    return record[key];
  throw new SerovalMalformedNodeError(node, "value is not a known one");
}
function deserializeReference(ctx, node) {
  const value = getReference(deserializeString(node.s));
  if (isForeignThenable(value))
    throw new SerovalMalformedNodeError(node, "a reference cannot be a thenable");
  return assignIndexedValue(ctx, node.i, value);
}
function validateNodeList(node, list) {
  if (!Array.isArray(list))
    throw new SerovalMalformedNodeError(node, "expected a list");
}
function deserializeArray(ctx, depth, node) {
  const items = node.a;
  validateNodeList(node, items);
  const len = items.length;
  const result = assignIndexedValue(ctx, node.i, new Array(len));
  for (let i = 0, item;i < len; i++) {
    item = items[i];
    if (item)
      result[i] = deserialize$1(ctx, depth, item);
  }
  applyObjectFlag(result, node.o);
  return result;
}
function assignStringProperty(node, object, key, value) {
  if (isThenMethod(key, value))
    throw new SerovalMalformedNodeError(node, "an object cannot have a then method");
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
var SYM_NONE = /* @__PURE__ */ Symbol();
function validatePropertyValue(key, value) {
  if (value.t === 28 && key !== SYM_ITERATOR || value.t === 30 && key !== SYM_ASYNC_ITERATOR)
    throw new SerovalMalformedNodeError(value);
}
function assignProperty(ctx, depth, object, key, value) {
  if (typeof key === "string") {
    validatePropertyValue(SYM_NONE, value);
    assignStringProperty(value, object, deserializeString(key), deserialize$1(ctx, depth, value));
  } else {
    const actual = deserialize$1(ctx, depth, key);
    switch (typeof actual) {
      case "string":
        validatePropertyValue(SYM_NONE, value);
        assignStringProperty(value, object, actual, deserialize$1(ctx, depth, value));
        break;
      case "symbol":
        if (isValidSymbol(actual)) {
          validatePropertyValue(actual, value);
          object[actual] = deserialize$1(ctx, depth, value);
        }
        break;
      default:
        throw new SerovalMalformedNodeError(key, "property key must be a string or a symbol");
    }
  }
}
function assignNodeType(ctx, id, type) {
  ctx.base.refs.types.set(id, type);
}
function validateNodeType(ctx, node, id, type) {
  if (ctx.base.refs.types.get(id) !== type)
    throw new SerovalMalformedNodeError(node, "the node it refers to has a different type");
}
function deserializeProperties(ctx, depth, node, result) {
  const keys = node.k;
  validateNodeList(node, keys);
  validateNodeList(node, node.v);
  const len = keys.length;
  if (len > 0)
    for (let i = 0, vals = node.v;i < len; i++)
      assignProperty(ctx, depth, result, keys[i], vals[i]);
  return result;
}
function deserializeObject(ctx, depth, node) {
  const result = assignIndexedValue(ctx, node.i, node.t === 10 ? {} : Object.create(null));
  deserializeProperties(ctx, depth, node.p, result);
  applyObjectFlag(result, node.o);
  return result;
}
function deserializeDate(ctx, node) {
  return assignIndexedValue(ctx, node.i, new Date(node.s));
}
function deserializeTemporal(ctx, node) {
  if (!(ctx.base.features & 64))
    throw new SerovalUnsupportedNodeError(node, "Temporal is not enabled");
  const construct = Temporal[deserializeKnownValue(node, TEMPORAL_TYPE_NAME, node.c)];
  return assignIndexedValue(ctx, node.i, construct.from(node.s));
}
function deserializeRegExp(ctx, node) {
  if (ctx.base.features & 32) {
    const source = deserializeString(node.c);
    if (source.length > MAX_REGEXP_SOURCE_LENGTH)
      throw new SerovalMalformedNodeError(node, "regexp source is too long");
    if (/[uv]/.test(String(node.m))) {
      const escapes = source.match(REGEXP_PROPERTY_ESCAPE);
      if (escapes) {
        const emoji = source.match(REGEXP_EMOJI_ESCAPE);
        ctx.base.regexpPropertyEscapes -= escapes.length + (emoji ? emoji.length * 15 : 0);
        if (ctx.base.regexpPropertyEscapes < 0)
          throw new SerovalMalformedNodeError(node, "too many regexp property escapes");
      }
    }
    return assignIndexedValue(ctx, node.i, new RegExp(source, node.m));
  }
  throw new SerovalUnsupportedNodeError(node, "RegExp is not enabled");
}
function deserializeSet(ctx, depth, node) {
  const result = assignIndexedValue(ctx, node.i, /* @__PURE__ */ new Set);
  validateNodeList(node, node.a);
  for (let i = 0, items = node.a, len = items.length;i < len; i++)
    result.add(deserialize$1(ctx, depth, items[i]));
  applyObjectFlag(result, node.o);
  return result;
}
function deserializeMap(ctx, depth, node) {
  const result = assignIndexedValue(ctx, node.i, /* @__PURE__ */ new Map);
  validateNodeList(node, node.e.k);
  validateNodeList(node, node.e.v);
  for (let i = 0, keys = node.e.k, vals = node.e.v, len = keys.length;i < len; i++)
    result.set(deserialize$1(ctx, depth, keys[i]), deserialize$1(ctx, depth, vals[i]));
  applyObjectFlag(result, node.o);
  return result;
}
function deserializeArrayBuffer(ctx, node) {
  if (typeof node.s !== "string")
    throw new SerovalMalformedNodeError(node, "source must be a string");
  if (node.s.length > ctx.base.maxBase64Length)
    throw new SerovalBase64LimitError(ctx.base.maxBase64Length);
  const source = deserializeString(node.s);
  const buffer = decodeArrayBuffer(source);
  return assignIndexedValue(ctx, node.i, buffer);
}
function deserializeView(ctx, depth, node, construct) {
  const source = deserialize$1(ctx, depth, node.f);
  if (!(source instanceof ArrayBuffer))
    throw new SerovalMalformedNodeError(node, "buffer must be an ArrayBuffer");
  const offset = node.b ?? 0;
  if (offset < 0 || offset > source.byteLength)
    throw new SerovalMalformedNodeError(node, "byte offset is out of range");
  return assignIndexedValue(ctx, node.i, construct ? new construct(source, offset, node.l) : new DataView(source, offset, node.l));
}
function deserializeDictionary(ctx, depth, node, result) {
  if (node.p) {
    const fields = deserializeProperties(ctx, depth, node.p, {});
    Object.defineProperties(result, Object.getOwnPropertyDescriptors(fields));
  }
  return result;
}
function deserializeAggregateError(ctx, depth, node) {
  const message = deserializeString(node.m);
  return deserializeDictionary(ctx, depth, node, assignIndexedValue(ctx, node.i, constructError(() => new AggregateError([], message))));
}
function deserializeError(ctx, depth, node) {
  const construct = deserializeKnownValue(node, ERROR_CONSTRUCTOR, node.s);
  const message = deserializeString(node.m);
  return deserializeDictionary(ctx, depth, node, assignIndexedValue(ctx, node.i, constructError(() => new construct(message))));
}
function deserializePromise(ctx, depth, node) {
  const deferred = PROMISE_CONSTRUCTOR();
  const result = assignIndexedValue(ctx, node.i, deferred.p);
  ctx.base.settlements.push({
    resolver: deferred,
    success: !!node.s,
    value: deserialize$1(ctx, depth, node.f),
    node: node.f,
    id: undefined
  });
  return result;
}
function deserializeBoxed(ctx, depth, node) {
  const value = deserialize$1(ctx, depth, node.f);
  switch (typeof value) {
    case "boolean":
    case "number":
    case "string":
    case "bigint":
      return assignIndexedValue(ctx, node.i, Object(value));
    default:
      throw new SerovalMalformedNodeError(node.f, "a boxed value must wrap a boolean, number, string or bigint");
  }
}
function getPluginFieldChecks(node, validate) {
  const info = node.s;
  if (info == null || typeof info !== "object")
    throw new SerovalMalformedNodeError(node, "plugin payload must be an object");
  const checks = [];
  for (const field of Object.keys(validate)) {
    const check = validate[field];
    if (check)
      checks.push([
        Reflect.get(info, field),
        field,
        check
      ]);
  }
  return checks;
}
function deserializePlugin(ctx, depth, node) {
  const currentPlugins = ctx.base.plugins;
  if (currentPlugins) {
    const tag = deserializeString(node.c);
    for (let i = 0, len = currentPlugins.length;i < len; i++) {
      const plugin = currentPlugins[i];
      if (plugin.tag === tag) {
        const checks = plugin.validate ? getPluginFieldChecks(node, plugin.validate) : undefined;
        const result = plugin.deserialize(node.s, { deserialize: (current) => {
          const value = deserialize$1(ctx, depth, current);
          if (checks) {
            for (const [fieldNode, field, check] of checks)
              if (fieldNode === current && !check(value))
                throw new SerovalPluginValidationError(tag, field);
          }
          return value;
        } }, { id: node.i });
        if (isForeignThenable(result))
          throw new SerovalMalformedNodeError(node, "a plugin cannot return a thenable");
        return assignIndexedValue(ctx, node.i, result);
      }
    }
  }
  throw new SerovalMissingPluginError(node.c);
}
function deserializePromiseConstructor(ctx, node) {
  const value = assignIndexedValue(ctx, node.i, assignIndexedValue(ctx, node.s, PROMISE_CONSTRUCTOR()).p);
  assignNodeType(ctx, node.s, 22);
  ctx.base.pending?.add(node.s);
  return value;
}
function deserializePromiseFulfill(ctx, depth, node) {
  const deferred = ctx.base.refs.get(node.i);
  if (deferred) {
    validateNodeType(ctx, node, node.i, 22);
    ctx.base.settlements.push({
      resolver: deferred,
      success: node.t === 23,
      value: deserialize$1(ctx, depth, node.a[1]),
      node: node.a[1],
      id: node.i
    });
    return;
  }
  throw new SerovalMissingInstanceError("Promise");
}
function deserializeIteratorFactoryInstance(ctx, depth, node) {
  deserialize$1(ctx, depth, node.a[0]);
  const source = deserialize$1(ctx, depth, node.a[1]);
  if (!isSequence(source))
    throw new SerovalMalformedNodeError(node.a[1], "source must be a sequence");
  return sequenceToIterator(source);
}
function deserializeAsyncIteratorFactoryInstance(ctx, depth, node) {
  deserialize$1(ctx, depth, node.a[0]);
  const source = deserialize$1(ctx, depth, node.a[1]);
  if (!isStream(source))
    throw new SerovalMalformedNodeError(node.a[1], "source must be a stream");
  return streamToAsyncIterable(source);
}
function deserializeStreamConstructor(ctx, depth, node) {
  const result = assignIndexedValue(ctx, node.i, new Stream(node.l === 1 ? 1 : undefined));
  assignNodeType(ctx, node.i, 31);
  ctx.base.pending?.add(node.i);
  const items = node.a;
  validateNodeList(node, items);
  const len = items.length;
  if (len)
    for (let i = 0;i < len; i++)
      deserialize$1(ctx, depth, items[i]);
  return result;
}
function deserializeStreamCall(ctx, depth, node, method) {
  const deferred = ctx.base.refs.get(node.i);
  if (deferred) {
    validateNodeType(ctx, node, node.i, 31);
    deferred[method](deserialize$1(ctx, depth, node.f));
    if (method !== "next")
      ctx.base.pending?.delete(node.i);
    return;
  }
  throw new SerovalMissingInstanceError("Stream");
}
function deserializeIteratorFactory(ctx, depth, node) {
  assignIndexedValue(ctx, node.i, undefined);
  deserialize$1(ctx, depth, node.f);
}
function deserializeAsyncIteratorFactory(ctx, depth, node) {
  assignIndexedValue(ctx, node.i, undefined);
  deserialize$1(ctx, depth, node.a[1]);
}
function isSequenceIndex(value, size) {
  return Number.isInteger(value) && value >= -1 && value < size;
}
function deserializeSequence(ctx, depth, node) {
  validateNodeList(node, node.a);
  const size = node.a.length;
  if (!(isSequenceIndex(node.s, size) && isSequenceIndex(node.l, size)))
    throw new SerovalMalformedNodeError(node, "start and end must be integers within the list");
  const result = assignIndexedValue(ctx, node.i, createSequence([], node.s, node.l));
  assignNodeType(ctx, node.i, 35);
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
        throw new SerovalMalformedNodeError(node, "value is too long");
      return BigInt(node.s);
    case 4:
      return deserializeIndexedValue(ctx, node);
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
      return deserializeView(ctx, depth, node, deserializeKnownValue(node, BIG_INT_TYPED_ARRAY_CONSTRUCTOR, node.s));
    case 15:
      return deserializeView(ctx, depth, node, deserializeKnownValue(node, TYPED_ARRAY_CONSTRUCTOR, node.s));
    case 20:
      return deserializeView(ctx, depth, node);
    case 14:
      return deserializeAggregateError(ctx, depth, node);
    case 13:
      return deserializeError(ctx, depth, node);
    case 12:
      return deserializePromise(ctx, depth, node);
    case 17:
      return assignIndexedValue(ctx, node.i, deserializeKnownValue(node, SYMBOL_REF, node.s));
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
      return deserializeStreamCall(ctx, depth, node, "next");
    case 33:
      return deserializeStreamCall(ctx, depth, node, "throw");
    case 34:
      return deserializeStreamCall(ctx, depth, node, "return");
    case 27:
      return deserializeIteratorFactory(ctx, depth, node);
    case 29:
      return deserializeAsyncIteratorFactory(ctx, depth, node);
    case 35:
      return deserializeSequence(ctx, depth, node);
    case 36:
      return deserializeTemporal(ctx, node);
    default:
      throw new SerovalUnsupportedNodeError(node, "unknown node type");
  }
}
function settlePromises(ctx) {
  const settlements = ctx.base.settlements;
  for (const settlement of settlements)
    if (isThenable(settlement.value))
      throw new SerovalMalformedNodeError(settlement.node, "a promise cannot resolve to a thenable");
  for (const settlement of settlements) {
    if (settlement.success)
      settlement.resolver.s(settlement.value);
    else
      settlement.resolver.f(settlement.value);
    if (settlement.id !== undefined)
      ctx.base.pending?.delete(settlement.id);
  }
}
function deserializeTop(ctx, node) {
  ctx.base.regexpPropertyEscapes = MAX_REGEXP_PROPERTY_ESCAPES;
  ctx.base.settlements = [];
  try {
    const result = deserialize$1(ctx, 0, node);
    settlePromises(ctx);
    return result;
  } catch (error) {
    throw new SerovalDeserializationError(error);
  } finally {
    ctx.base.settlements = [];
  }
}
function createFromCrossJSONContext(options) {
  return createCrossDeserializerContext({
    maxBase64Length: options.maxBase64Length,
    plugins: resolvePlugins(options.plugins),
    refs: options.refs,
    features: options.features,
    disabledFeatures: options.disabledFeatures,
    depthLimit: options.depthLimit
  });
}
function fromCrossJSON(source, options) {
  return deserializeTop(createFromCrossJSONContext(options), source);
}

// tests/apps/tanstack-start/node_modules/seroval/dist/parser-BERuxlTl.js
function createSerovalNode(t, i, s, c, m, p, e, a, f, b, o, l) {
  if (c === undefined && m === undefined && p === undefined && e === undefined && a === undefined && f === undefined && b === undefined && o === undefined && l === undefined)
    return {
      t,
      i,
      s
    };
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
  return createSerovalNode(2, undefined, value);
}
var TRUE_NODE = /* @__PURE__ */ createConstantNode(2);
var FALSE_NODE = /* @__PURE__ */ createConstantNode(3);
var UNDEFINED_NODE = /* @__PURE__ */ createConstantNode(1);
var NULL_NODE = /* @__PURE__ */ createConstantNode(0);
var NEG_ZERO_NODE = /* @__PURE__ */ createConstantNode(4);
var INFINITY_NODE = /* @__PURE__ */ createConstantNode(5);
var NEG_INFINITY_NODE = /* @__PURE__ */ createConstantNode(6);
var NAN_NODE = /* @__PURE__ */ createConstantNode(7);
function getObjectFlag(obj) {
  if (Object.isExtensible(obj))
    return 0;
  if (Object.isFrozen(obj))
    return 3;
  if (Object.isSealed(obj))
    return 2;
  return 1;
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
  return createSerovalNode(0, undefined, value);
}
function createStringNode(value) {
  return createSerovalNode(1, undefined, serializeString(value));
}
function createBigIntNode(current) {
  return createSerovalNode(3, undefined, "" + current);
}
function createIndexedValueNode(id) {
  return createSerovalNode(4, id);
}
var getDateTime = Date.prototype.getTime;
var getDateISOString = Date.prototype.toISOString;
function createDateNode(id, current) {
  const timestamp = getDateTime.call(current);
  return createSerovalNode(5, id, timestamp === timestamp ? getDateISOString.call(current) : "");
}
function createTemporalNode(id, type, temporalClass, current) {
  return createSerovalNode(36, id, temporalClass.prototype.toString.call(current), type);
}
var getRegExpSource = Object.getOwnPropertyDescriptor(RegExp.prototype, "source").get;
var getRegExpFlags = Object.getOwnPropertyDescriptor(RegExp.prototype, "flags").get;
function createRegExpNode(id, current) {
  return createSerovalNode(6, id, undefined, serializeString(getRegExpSource.call(current)), getRegExpFlags.call(current));
}
function createWKSymbolNode(id, current) {
  return createSerovalNode(17, id, INV_SYMBOL_REF[current]);
}
function createReferenceNode(id, referenceId) {
  return createSerovalNode(18, id, serializeString(referenceId));
}
function createPluginNode(id, tag, value) {
  return createSerovalNode(25, id, value, serializeString(tag));
}
function createArrayNode(id, current, parsedItems) {
  return createSerovalNode(9, id, undefined, undefined, undefined, undefined, undefined, parsedItems, undefined, undefined, getObjectFlag(current));
}
function createBoxedNode(id, boxed) {
  return createSerovalNode(21, id, undefined, undefined, undefined, undefined, undefined, undefined, boxed);
}
var MAX_TYPED_ARRAY_LENGTH = 1e6;
function assertArrayHoles(current) {
  const len = current.length;
  if (len > MAX_TYPED_ARRAY_LENGTH && len - Object.keys(current).length > MAX_TYPED_ARRAY_LENGTH)
    throw new SerovalUnsupportedTypeError(current);
}
function createViewNode(type, id, current, view, buffer) {
  const isDataView = type === 20;
  const size = view.length;
  if (size > MAX_TYPED_ARRAY_LENGTH)
    throw new SerovalUnsupportedTypeError(current);
  return createSerovalNode(type, id, isDataView ? undefined : type === 16 ? getBigIntTypedArrayTag(current) : getTypedArrayTag(current), undefined, undefined, undefined, undefined, undefined, buffer, view.byteOffset, undefined, size);
}
function createErrorNode(type, id, current, options) {
  return createSerovalNode(type, id, getErrorConstructor(current), undefined, serializeString(current.message), options);
}
function createSetNode(id, current, items) {
  return createSerovalNode(7, id, undefined, undefined, undefined, undefined, undefined, items, undefined, undefined, getObjectFlag(current));
}
function createIteratorFactoryInstanceNode(type, factory, items) {
  return createSerovalNode(type, undefined, undefined, undefined, undefined, undefined, undefined, [factory, items]);
}
function createStreamConstructorNode(id, factory, sequence, live) {
  return createSerovalNode(31, id, undefined, undefined, undefined, undefined, undefined, sequence, factory, undefined, undefined, live);
}
function createStreamEventNode(type, id, parsed) {
  return createSerovalNode(type, id, undefined, undefined, undefined, undefined, undefined, undefined, parsed);
}
function createSequenceNode(id, sequence, throwAt, doneAt) {
  return createSerovalNode(35, id, throwAt, undefined, undefined, undefined, undefined, sequence, undefined, undefined, undefined, doneAt);
}
var ITERATOR = {};
var ASYNC_ITERATOR = {};
var SPECIAL_REFS = {
  [0]: {},
  [1]: {},
  [2]: {},
  [3]: {},
  [4]: {},
  [5]: {}
};
var typedArrayGetters;
var dataViewGetters;
function getAccessor(proto, key) {
  return Object.getOwnPropertyDescriptor(proto, key).get;
}
function getViewGetters(proto, lengthKey) {
  return {
    buffer: getAccessor(proto, "buffer"),
    byteOffset: getAccessor(proto, "byteOffset"),
    byteLength: getAccessor(proto, "byteLength"),
    length: getAccessor(proto, lengthKey)
  };
}
function readArrayBufferView(value, isDataView) {
  let getters;
  if (isDataView)
    getters = dataViewGetters ?? (dataViewGetters = getViewGetters(DataView.prototype, "byteLength"));
  else
    getters = typedArrayGetters ?? (typedArrayGetters = getViewGetters(Object.getPrototypeOf(Int8Array.prototype), "length"));
  return {
    buffer: getters.buffer.call(value),
    byteOffset: getters.byteOffset.call(value),
    byteLength: getters.byteLength.call(value),
    length: getters.length.call(value)
  };
}
function isViewSubclass(value, isDataView) {
  const proto = Object.getPrototypeOf(value);
  if (isDataView)
    return proto !== DataView.prototype;
  return proto == null || Object.getPrototypeOf(proto) !== Object.getPrototypeOf(Int8Array.prototype);
}
function createBaseParserContext(options) {
  return {
    plugins: options.plugins,
    plainObjectPlugins: getPlainObjectPlugins(options.plugins),
    marked: /* @__PURE__ */ new Set,
    sharedRefs: 0,
    features: 127 ^ (options.disabledFeatures ?? 0),
    refs: options.refs ?? /* @__PURE__ */ new Map,
    depthLimit: options.depthLimit || 64,
    compactArrayBufferViews: options.compactArrayBufferViews ?? false
  };
}
function getObjectPlugins(ctx, current, currentClass) {
  return currentClass === Object && Object.getPrototypeOf(current) === Object.prototype ? ctx.plainObjectPlugins : ctx.plugins;
}
function markParserRef(ctx, id) {
  ctx.sharedRefs++;
  ctx.marked.add(id);
}
function createIndexForValue(ctx, current) {
  const id = ctx.refs.size;
  ctx.refs.set(current, id);
  return id;
}
function rollbackRefs(refs, size) {
  if (refs.size > size) {
    for (const [value, id] of refs)
      if (id >= size)
        refs.delete(value);
  }
}
var PATH_WRAPPERS = /* @__PURE__ */ new WeakSet;
function canAddPath(error) {
  if (!Object.isExtensible(error))
    return false;
  const path = error.path;
  return path === undefined || Array.isArray(path) && Object.isExtensible(path);
}
function addErrorPath(error, first, second) {
  let target;
  if (error instanceof SerovalError && canAddPath(error))
    target = error;
  else {
    target = new SerovalParserError(error);
    if (!(error instanceof SerovalError))
      PATH_WRAPPERS.add(target);
  }
  if (second === undefined) {
    if (target.path)
      target.path.unshift(first);
    else
      target.path = [first];
  } else if (target.path)
    target.path.unshift(first, second);
  else
    target.path = [first, second];
  return target;
}
function getNodeForIndexedValue(ctx, current) {
  const registeredId = ctx.refs.get(current);
  if (registeredId != null) {
    markParserRef(ctx, registeredId);
    return createIndexedValueNode(registeredId);
  }
  return createIndexForValue(ctx, current);
}
function getReferenceNode(ctx, current) {
  const indexed = getNodeForIndexedValue(ctx, current);
  if (typeof indexed !== "number")
    return indexed;
  const referenceId = getReferenceID(current);
  return referenceId === undefined ? indexed : createReferenceNode(indexed, referenceId);
}
function parseWellKnownSymbol(ctx, current) {
  const ref = getReferenceNode(ctx, current);
  if (typeof ref !== "number")
    return ref;
  if (isWellKnownSymbol(current))
    return createWKSymbolNode(ref, current);
  throw new SerovalUnsupportedTypeError(current);
}
function parseSpecialReference(ctx, ref) {
  const result = getNodeForIndexedValue(ctx, SPECIAL_REFS[ref]);
  if (typeof result !== "number")
    return result;
  return createSerovalNode(26, result, ref);
}
function parseIteratorFactory(ctx) {
  const result = getNodeForIndexedValue(ctx, ITERATOR);
  if (typeof result !== "number")
    return result;
  return createSerovalNode(27, result, undefined, undefined, undefined, undefined, undefined, undefined, parseWellKnownSymbol(ctx, SYM_ITERATOR));
}
function parseAsyncIteratorFactory(ctx) {
  const result = getNodeForIndexedValue(ctx, ASYNC_ITERATOR);
  if (typeof result !== "number")
    return result;
  return createSerovalNode(29, result, undefined, undefined, undefined, undefined, undefined, [parseSpecialReference(ctx, 1), parseWellKnownSymbol(ctx, SYM_ASYNC_ITERATOR)]);
}
function getTemporalType(currentClass) {
  switch (currentClass) {
    case Temporal.Instant:
      return 0;
    case Temporal.Duration:
      return 1;
    case Temporal.PlainDate:
      return 2;
    case Temporal.PlainDateTime:
      return 3;
    case Temporal.PlainMonthDay:
      return 4;
    case Temporal.PlainTime:
      return 5;
    case Temporal.PlainYearMonth:
      return 6;
    case Temporal.ZonedDateTime:
      return 7;
    default:
      return;
  }
}
function getObjectClass(current) {
  const proto = Object.getPrototypeOf(current);
  if (proto === null)
    return;
  if (proto === Object.prototype)
    return Object;
  const currentClass = proto.constructor;
  if (typeof currentClass !== "function" || currentClass === Object || currentClass.prototype === proto)
    return currentClass;
  return proto;
}
function getObjectKind(current, currentClass, features) {
  switch (currentClass) {
    case Object:
      return 1;
    case undefined:
      return 2;
    case Date:
      return 3;
    case Error:
    case EvalError:
    case RangeError:
    case ReferenceError:
    case SyntaxError:
    case TypeError:
    case URIError:
      return 4;
    case Number:
    case Boolean:
    case String:
    case BigInt:
      return 6;
    case ArrayBuffer:
      return 7;
    case Int8Array:
    case Int16Array:
    case Int32Array:
    case Uint8Array:
    case Uint16Array:
    case Uint32Array:
    case Uint8ClampedArray:
    case Float32Array:
    case Float64Array:
      return 8;
    case DataView:
      return 10;
    case Map:
      return 11;
    case Set:
      return 12;
  }
  if (currentClass === Promise || current instanceof Promise)
    return 13;
  if (features & 32 && currentClass === RegExp)
    return 14;
  if (features & 16 && (currentClass === BigInt64Array || currentClass === BigUint64Array))
    return 9;
  if (features & 1 && typeof AggregateError !== "undefined" && (currentClass === AggregateError || current instanceof AggregateError))
    return 5;
  if (features & 64 && typeof Temporal !== "undefined" && getTemporalType(currentClass) != null)
    return 15;
  if (ArrayBuffer.isView(current)) {
    if (current instanceof DataView)
      return 10;
    if (!(current instanceof BigInt64Array || current instanceof BigUint64Array))
      return 8;
    if (features & 16)
      return 9;
  }
  if (current instanceof Error)
    return 4;
  if (SYM_ITERATOR in current || SYM_ASYNC_ITERATOR in current)
    return 16;
  return 0;
}
function createObjectNode(id, current, empty, record) {
  return createSerovalNode(empty ? 11 : 10, id, undefined, undefined, undefined, record, undefined, undefined, undefined, undefined, getObjectFlag(current));
}
function parseMapSentinel(ctx) {
  return parseSpecialReference(ctx, 0);
}
function createMapNode(id, current, sentinel, k, v) {
  return createSerovalNode(8, id, undefined, undefined, undefined, undefined, {
    k,
    v
  }, undefined, sentinel, undefined, getObjectFlag(current));
}
function getArrayBufferView(ctx, current, isDataView) {
  const view = readArrayBufferView(current, isDataView);
  if (!ctx.compactArrayBufferViews && !isViewSubclass(current, isDataView))
    return view;
  return {
    buffer: new Uint8Array(view.buffer, view.byteOffset, view.byteLength).slice().buffer,
    byteOffset: 0,
    byteLength: view.byteLength,
    length: view.length
  };
}
function createArrayBufferNode(ctx, id, current) {
  return createSerovalNode(19, id, encodeArrayBuffer(current), undefined, undefined, undefined, undefined, undefined, parseSpecialReference(ctx, 5));
}

// tests/apps/tanstack-start/node_modules/seroval/dist/write-BdWPcTbp.js
async function promiseToResult(current) {
  try {
    return [1, await current];
  } catch (e) {
    return [0, e];
  }
}
function isNode2(value) {
  return typeof value === "object" && value !== null && "t" in value && typeof value.t === "number";
}
function isDefinition(node) {
  return node.t !== 4 && node.t !== 32 && node.t !== 33 && node.t !== 34 && typeof node.i === "number";
}
function asHolder(value) {
  return value;
}
function visitList(state, list, depth) {
  const holder = asHolder(list);
  for (let i = 0;i < list.length; i++)
    visitSlot(state, holder, i, depth);
}
function visitRecord(state, record, depth) {
  const keys = record.k;
  const values = asHolder(record.v);
  const keyHolder = asHolder(keys);
  for (let i = 0;i < keys.length; i++) {
    if (typeof keys[i] !== "string")
      visitSlot(state, keyHolder, i, depth);
    visitSlot(state, values, i, depth);
  }
}
function visitMapEntries(state, entries, depth) {
  const keys = asHolder(entries.k);
  const values = asHolder(entries.v);
  for (let i = 0;i < entries.k.length; i++) {
    visitSlot(state, keys, i, depth);
    visitSlot(state, values, i, depth);
  }
}
function isPlainContainer(value) {
  if (typeof value !== "object" || value === null)
    return false;
  if (Array.isArray(value))
    return true;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
function visitPayload(state, container, depth, guard) {
  guard.add(container);
  const holder = asHolder(container);
  for (const key of Object.keys(container)) {
    const descriptor = Object.getOwnPropertyDescriptor(container, key);
    if (!descriptor || !("value" in descriptor))
      continue;
    const value = descriptor.value;
    if (typeof value !== "object" || value === null)
      continue;
    if (state.pluginNodes.has(value))
      visitSlot(state, holder, key, depth);
    else if (isPlainContainer(value) && !guard.has(value))
      visitPayload(state, value, depth, guard);
  }
}
function visitPlugin(state, node, depth) {
  const info = node.s;
  if (typeof info !== "object" || info === null)
    return;
  if (state.pluginNodes.has(info))
    visitSlot(state, asHolder(node), "s", depth);
  else if (isPlainContainer(info))
    visitPayload(state, info, depth, /* @__PURE__ */ new Set);
}
function visitChildren(state, node, depth) {
  const next = depth + 1;
  switch (node.t) {
    case 9:
    case 7:
    case 35:
    case 28:
    case 30:
    case 29:
      visitList(state, node.a, next);
      break;
    case 10:
    case 11:
      visitRecord(state, node.p, next);
      break;
    case 13:
    case 14:
      if (node.p)
        visitRecord(state, node.p, next);
      break;
    case 8:
      visitSlot(state, asHolder(node), "f", depth);
      visitMapEntries(state, node.e, next);
      break;
    case 31:
      visitSlot(state, asHolder(node), "f", depth);
      visitList(state, node.a, next);
      break;
    case 19:
      visitSlot(state, asHolder(node), "f", depth);
      break;
    case 25:
      visitPlugin(state, node, next);
      break;
    case 12:
    case 21:
    case 15:
    case 16:
    case 20:
    case 32:
    case 33:
    case 34:
    case 27:
      visitSlot(state, asHolder(node), "f", next);
  }
}
function visitSlot(state, holder, key, depth) {
  const current = holder[key];
  if (!isNode2(current))
    return;
  let node = current;
  let moved = false;
  if (node.t === 4) {
    if (state.indexing || state.seen.has(node.i))
      return;
    const slot = state.defs.get(node.i);
    if (!slot)
      return;
    state.defs.delete(node.i);
    const definition = slot.holder[slot.key];
    slot.holder[slot.key] = node;
    holder[key] = definition;
    if (!isNode2(definition))
      return;
    node = definition;
    moved = true;
  }
  if (isDefinition(node)) {
    if (state.indexing) {
      if (!state.defs.has(node.i))
        state.defs.set(node.i, {
          holder,
          key
        });
    } else
      state.seen.add(node.i);
  }
  if (moved)
    state.moving++;
  if (state.moving > 0 && depth > state.depthLimit)
    throw new SerovalDepthLimitError(state.depthLimit);
  visitChildren(state, node, depth);
  if (moved)
    state.moving--;
}
function orderNodes(root, pluginNodes, depthLimit) {
  const state = {
    indexing: true,
    seen: /* @__PURE__ */ new Set,
    defs: /* @__PURE__ */ new Map,
    pluginNodes,
    depthLimit,
    moving: 0
  };
  const holder = { root };
  visitSlot(state, holder, "root", 0);
  state.indexing = false;
  visitSlot(state, holder, "root", 0);
}
function createAsyncParserContext(options) {
  return {
    base: createBaseParserContext(options),
    overlapped: false,
    pluginNodes: /* @__PURE__ */ new WeakSet
  };
}
function ignoreRejection2() {}
function handleChildPromises(values) {
  for (const value of values)
    if (value instanceof Promise)
      Promise.prototype.then.call(value, undefined, ignoreRejection2);
}
async function parseItems(ctx, depth, current) {
  assertArrayHoles(current);
  const len = current.length;
  const nodes = new Array(len);
  const values = new Array(len);
  const present = new Array(len);
  let i = 0;
  try {
    for (;i < len; i++) {
      present[i] = i in current;
      if (present[i])
        values[i] = current[i];
    }
    handleChildPromises(values);
    for (i = 0;i < len; i++) {
      let node;
      if (present[i]) {
        node = parseValueAsync(ctx, depth, values[i]);
        nodes[i] = node instanceof Promise ? await node : node;
      } else
        nodes[i] = 0;
    }
  } catch (error) {
    throw addErrorPath(error, i);
  }
  return nodes;
}
async function parseArray$1(ctx, depth, id, current) {
  return createArrayNode(id, current, await parseItems(ctx, depth, current));
}
async function parseIteratorEntry$1(ctx, depth, properties) {
  try {
    return await parseAsync(ctx, depth, createSequenceFromIterable(properties));
  } catch (error) {
    throw addErrorPath(error, "Symbol.iterator");
  }
}
async function parseAsyncIteratorEntry$1(ctx, depth, properties) {
  try {
    return await parseAsyncIterable$1(ctx, depth, properties);
  } catch (error) {
    throw addErrorPath(error, "Symbol.asyncIterator");
  }
}
async function parseProperties$1(ctx, depth, properties) {
  const keys = Object.keys(properties);
  const len = keys.length;
  const keyNodes = new Array(len);
  const valueNodes = new Array(len);
  const values = new Array(len);
  let i = 0;
  try {
    for (;i < len; i++)
      values[i] = properties[keys[i]];
    handleChildPromises(values);
    for (i = 0;i < len; i++) {
      keyNodes[i] = serializeString(keys[i]);
      const node = parseValueAsync(ctx, depth, values[i]);
      valueNodes[i] = node instanceof Promise ? await node : node;
    }
  } catch (error) {
    throw addErrorPath(error, keys[i]);
  }
  if (SYM_ITERATOR in properties) {
    keyNodes.push(parseWellKnownSymbol(ctx.base, SYM_ITERATOR));
    valueNodes.push(createIteratorFactoryInstanceNode(28, parseIteratorFactory(ctx.base), await parseIteratorEntry$1(ctx, depth, properties)));
  }
  if (SYM_ASYNC_ITERATOR in properties) {
    keyNodes.push(parseWellKnownSymbol(ctx.base, SYM_ASYNC_ITERATOR));
    valueNodes.push(createIteratorFactoryInstanceNode(30, parseAsyncIteratorFactory(ctx.base), await parseAsyncIteratorEntry$1(ctx, depth, properties)));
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
  try {
    const node = parseValueAsync(ctx, depth, current.valueOf());
    return createBoxedNode(id, node instanceof Promise ? await node : node);
  } catch (error) {
    throw addErrorPath(error, "valueOf");
  }
}
async function parseView$1(ctx, depth, type, id, current) {
  const view = getArrayBufferView(ctx.base, current, type === 20);
  try {
    return createViewNode(type, id, current, view, await parseAsync(ctx, depth, view.buffer));
  } catch (error) {
    throw addErrorPath(error, "buffer");
  }
}
async function parseError$1(ctx, depth, type, id, current) {
  const options = getErrorOptions(current, ctx.base.features, type === 14);
  return createErrorNode(type, id, current, options ? await parseProperties$1(ctx, depth, options) : undefined);
}
async function parseMap$1(ctx, depth, id, current) {
  const sentinel = parseMapSentinel(ctx.base);
  const entries = [...current.entries()];
  const keyNodes = new Array(entries.length);
  const valueNodes = new Array(entries.length);
  const keys = new Array(entries.length);
  const values = new Array(entries.length);
  for (let i = 0;i < entries.length; i++) {
    keys[i] = entries[i][0];
    values[i] = entries[i][1];
  }
  handleChildPromises(keys);
  handleChildPromises(values);
  let i = 0;
  try {
    for (let node;i < entries.length; i++) {
      node = parseValueAsync(ctx, depth, keys[i]);
      keyNodes[i] = node instanceof Promise ? await node : node;
      node = parseValueAsync(ctx, depth, values[i]);
      valueNodes[i] = node instanceof Promise ? await node : node;
    }
  } catch (error) {
    throw addErrorPath(error, i, i in keyNodes ? "value" : "key");
  }
  return createMapNode(id, current, sentinel, keyNodes, valueNodes);
}
async function parseSet$1(ctx, depth, id, current) {
  const values = [...current.keys()];
  const items = new Array(values.length);
  handleChildPromises(values);
  let i = 0;
  try {
    for (let node;i < values.length; i++) {
      node = parseValueAsync(ctx, depth, values[i]);
      items[i] = node instanceof Promise ? await node : node;
    }
  } catch (error) {
    throw addErrorPath(error, i);
  }
  return createSetNode(id, current, items);
}
function recordParsedNode(nodes, result) {
  result.then((node) => {
    nodes.add(node);
  }, ignoreRejection2);
  return result;
}
async function parsePlugin$1(ctx, depth, id, current, currentPlugins) {
  if (currentPlugins)
    for (let i = 0, len = currentPlugins.length;i < len; i++) {
      const plugin = currentPlugins[i];
      if (plugin.parse.async && plugin.test(current)) {
        const info = await plugin.parse.async(current, {
          parse: (value) => recordParsedNode(ctx.pluginNodes, parseAsync(ctx, depth, value)),
          parseStreamSource(source) {
            if (depth >= ctx.base.depthLimit)
              throw new SerovalDepthLimitError(ctx.base.depthLimit);
            return recordParsedNode(ctx.pluginNodes, parseAsyncIterable$1(ctx, depth + 1, source));
          }
        }, { id });
        return createPluginNode(id, plugin.tag, info);
      }
    }
}
async function parsePromise$1(ctx, depth, id, current) {
  const [status, result] = await promiseToResult(current);
  return createSerovalNode(12, id, status, undefined, undefined, undefined, undefined, undefined, await parseAsync(ctx, depth, result));
}
function parseStreamHandle(depth, id, current, resolve, reject) {
  const sequence = [];
  let unparsed = 0;
  let ended = false;
  let settled = false;
  const fail = (error) => {
    if (!settled) {
      settled = true;
      try {
        cleanup(error);
      } catch {}
      reject(error);
    }
  };
  const handle = (type) => (value, accept) => {
    if (settled)
      return;
    this.base.marked.add(id);
    if (unparsed > 0)
      this.overlapped = true;
    const slot = sequence.push(undefined) - 1;
    unparsed++;
    if (type !== 32)
      ended = true;
    parseAsync(this, depth, value).then((data) => {
      if (!settled) {
        sequence[slot] = createStreamEventNode(type, id, data);
        unparsed--;
        accept?.();
        if (ended && unparsed === 0) {
          settled = true;
          try {
            cleanup();
          } catch (error) {
            reject(error);
            return;
          }
          resolve(sequence);
        }
      }
    }, fail);
  };
  const listener = {
    next: handle(32),
    throw: handle(33),
    return: handle(34)
  };
  const cleanup = isLiveStream(current) ? current.pump(listener) : current.on(listener);
}
async function parseStream$1(ctx, depth, id, current) {
  return createStreamConstructorNode(id, parseSpecialReference(ctx.base, 4), await new Promise(parseStreamHandle.bind(ctx, depth, id, current)));
}
async function parseAsyncIterable$1(ctx, depth, current) {
  const id = createIndexForValue(ctx.base, {});
  const reference = parseSpecialReference(ctx.base, 4);
  const iterator = current[SYM_ASYNC_ITERATOR]();
  const sequence = [];
  for (;; ) {
    let result;
    ctx.base.marked.add(id);
    try {
      result = await iterator.next();
    } catch (error) {
      sequence.push(createStreamEventNode(33, id, await parseAsync(ctx, depth, error)));
      break;
    }
    let parsed;
    try {
      parsed = await parseAsync(ctx, depth, result.value);
    } catch (error) {
      Promise.resolve().then(() => iterator.return?.()).catch(() => {});
      throw error;
    }
    sequence.push(createStreamEventNode(result.done ? 34 : 32, id, parsed));
    if (result.done)
      break;
  }
  return createStreamConstructorNode(id, reference, sequence);
}
async function parseSequence$1(ctx, depth, id, current) {
  const len = current.v.length;
  const nodes = new Array(len);
  let i = 0;
  try {
    for (let node;i < len; i++) {
      node = parseValueAsync(ctx, depth, current.v[i]);
      nodes[i] = node instanceof Promise ? await node : node;
    }
  } catch (error) {
    throw addErrorPath(error, i);
  }
  return createSequenceNode(id, nodes, current.t, current.d);
}
async function parseObjectAsync(ctx, depth, id, current) {
  if (Array.isArray(current))
    return parseArray$1(ctx, depth, id, current);
  if (isStream(current))
    return parseStream$1(ctx, depth, id, current);
  if (isSequence(current))
    return parseSequence$1(ctx, depth, id, current);
  const currentClass = getObjectClass(current);
  if (currentClass === OpaqueReference)
    return parseAsync(ctx, depth, current.replacement);
  const parsed = await parsePlugin$1(ctx, depth, id, current, getObjectPlugins(ctx.base, current, currentClass));
  if (parsed)
    return parsed;
  if (currentClass === Object)
    return parsePlainObject$1(ctx, depth, id, current, false);
  switch (getObjectKind(current, currentClass, ctx.base.features)) {
    case 2:
      return parsePlainObject$1(ctx, depth, id, current, true);
    case 3:
      return createDateNode(id, current);
    case 4:
      return parseError$1(ctx, depth, 13, id, current);
    case 5:
      return parseError$1(ctx, depth, 14, id, current);
    case 6:
      return parseBoxed$1(ctx, depth, id, current);
    case 7:
      return createArrayBufferNode(ctx.base, id, current);
    case 8:
      return parseView$1(ctx, depth, 15, id, current);
    case 9:
      return parseView$1(ctx, depth, 16, id, current);
    case 10:
      return parseView$1(ctx, depth, 20, id, current);
    case 11:
      return parseMap$1(ctx, depth, id, current);
    case 12:
      return parseSet$1(ctx, depth, id, current);
    case 13:
      return parsePromise$1(ctx, depth, id, current);
    case 14:
      return createRegExpNode(id, current);
    case 15:
      return createTemporalNode(id, getTemporalType(currentClass), currentClass, current);
    case 16:
      return parsePlainObject$1(ctx, depth, id, current, !!currentClass);
    default:
      throw new SerovalUnsupportedTypeError(current);
  }
}
async function parseFunctionAsync(ctx, depth, current) {
  const ref = getReferenceNode(ctx.base, current);
  if (typeof ref !== "number")
    return ref;
  const plugin = await parsePlugin$1(ctx, depth, ref, current, ctx.base.plugins);
  if (plugin)
    return plugin;
  throw new SerovalUnsupportedTypeError(current);
}
function parseValueAsync(ctx, depth, current) {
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
        return typeof ref === "number" ? parseObjectAsync(ctx, depth + 1, ref, current) : ref;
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
async function parseAsync(ctx, depth, current) {
  return await parseValueAsync(ctx, depth, current);
}
async function parseTopAsync(ctx, current) {
  const refs = ctx.base.refs;
  const size = refs.size;
  try {
    const node = await parseAsync(ctx, 0, current);
    if (ctx.overlapped && ctx.base.sharedRefs > 0)
      orderNodes(node, ctx.pluginNodes, ctx.base.depthLimit);
    return node;
  } catch (error) {
    rollbackRefs(refs, size);
    throw error instanceof SerovalParserError ? error : new SerovalParserError(error);
  }
}
async function toJSONAsync(source, options = {}) {
  const plugins = resolvePlugins(options.plugins);
  const ctx = createAsyncParserContext({
    compactArrayBufferViews: options.compactArrayBufferViews,
    depthLimit: options.depthLimit,
    plugins,
    disabledFeatures: options.disabledFeatures
  });
  return {
    t: await parseTopAsync(ctx, source),
    f: ctx.base.features,
    m: Array.from(ctx.base.marked)
  };
}

// tests/apps/tanstack-start/node_modules/@tanstack/router-core/dist/esm/ssr/serializer/ShallowErrorPlugin.js
var ShallowErrorPlugin = /* @__PURE__ */ createPlugin({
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

// tests/apps/tanstack-start/node_modules/@tanstack/router-core/dist/esm/ssr/serializer/RawStream.js
var RawStream = class {
  constructor(stream, options) {
    this.stream = stream;
    this.hint = options?.hint ?? "binary";
  }
};

// tests/apps/tanstack-start/node_modules/@tanstack/router-core/dist/esm/ssr/serializer/rawStreamCodec.js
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
var textDecoder = /* @__PURE__ */ new TextDecoder("utf-8", {
  fatal: true,
  ignoreBOM: true
});
function encodeText(value) {
  try {
    return "t" + textDecoder.decode(value);
  } catch {
    return "b" + toBase64(value);
  }
}
var textEncoder = /* @__PURE__ */ new TextEncoder;
function decodeText(value) {
  const data = value.slice(1);
  return value[0] === "t" ? textEncoder.encode(data) : fromBase64(data);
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

// tests/apps/tanstack-start/node_modules/@tanstack/router-core/dist/esm/ssr/serializer/RawStreamJSONPlugin.js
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
var RawStreamJSONPlugin = /* @__PURE__ */ createRawStreamJSONPlugin();
var RawStreamJSONDeserializePlugin = /* @__PURE__ */ createPlugin({
  tag: "tss/RawStream",
  test: () => false,
  parse: {},
  serialize: undefined,
  deserialize(node, ctx) {
    return fromEncodedStream(ctx.deserialize(node.stream), ctx.deserialize(node.text) ? decodeText : fromBase64);
  }
});
// tests/apps/tanstack-start/node_modules/seroval-plugins/dist/web.js
var CLAIMED = /* @__PURE__ */ new WeakSet;
function claim(value, tag, field) {
  if (typeof value === "object" && value !== null) {
    if (CLAIMED.has(value))
      throw new SerovalPluginValidationError(tag, field);
    CLAIMED.add(value);
  }
  return value;
}
var READABLE_STREAM_FACTORY = {};
var READABLE_STREAM_FACTORY_CONSTRUCTOR = (stream) => new ReadableStream({ start(controller) {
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
} });
var ReadableStreamFactoryPlugin = /* @__PURE__ */ createPlugin({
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
  },
  binary: {
    serialize() {
      return READABLE_STREAM_FACTORY;
    },
    deserialize() {
      return READABLE_STREAM_FACTORY;
    }
  }
});
function toAsyncIterable(value) {
  return { [Symbol.asyncIterator]() {
    const reader = value.getReader();
    let active = true;
    let reading = false;
    const release = () => {
      try {
        reader.releaseLock();
      } catch {}
    };
    return {
      async next() {
        if (!active)
          return {
            done: true,
            value: undefined
          };
        reading = true;
        let result;
        try {
          result = await reader.read();
        } catch (error) {
          reading = false;
          release();
          if (!active)
            return {
              done: true,
              value: undefined
            };
          active = false;
          throw error;
        }
        reading = false;
        if (!active || result.done) {
          active = false;
          release();
          return {
            done: true,
            value: undefined
          };
        }
        return result;
      },
      return(reason) {
        if (active) {
          active = false;
          try {
            reader.cancel(reason).catch(() => {});
          } catch {}
          if (!reading)
            release();
        }
        return Promise.resolve({
          done: true,
          value: undefined
        });
      }
    };
  } };
}
var ReadableStreamPlugin = /* @__PURE__ */ createPlugin({
  tag: "seroval/plugins/web/ReadableStream",
  extends: [ReadableStreamFactoryPlugin],
  skipPlainObjects: true,
  test(value) {
    if (typeof ReadableStream === "undefined")
      return false;
    return value instanceof ReadableStream;
  },
  parse: {
    async async(value, ctx) {
      return {
        factory: await ctx.parse(READABLE_STREAM_FACTORY),
        stream: await ctx.parseStreamSource(toAsyncIterable(value))
      };
    },
    stream(value, ctx) {
      return {
        factory: ctx.parse(READABLE_STREAM_FACTORY),
        stream: ctx.parseStreamSource(toAsyncIterable(value))
      };
    }
  },
  serialize(node, ctx) {
    return "(" + ctx.serialize(node.factory) + ")(" + ctx.serialize(node.stream) + ")";
  },
  validate: { stream: isStream },
  deserialize(node, ctx) {
    const stream = ctx.deserialize(node.stream);
    return READABLE_STREAM_FACTORY_CONSTRUCTOR(claim(stream, "seroval/plugins/web/ReadableStream", "stream"));
  },
  binary: {
    serialize(value, ctx) {
      return { stream: ctx.streamSource(toAsyncIterable(value)) };
    },
    validate: { stream: isStream },
    deserialize(data) {
      return READABLE_STREAM_FACTORY_CONSTRUCTOR(claim(claim(data, "seroval/plugins/web/ReadableStream", "stream").stream, "seroval/plugins/web/ReadableStream", "stream"));
    }
  }
});

// tests/apps/tanstack-start/node_modules/@tanstack/router-core/dist/esm/ssr/serializer/seroval-plugins.js
// @__NO_SIDE_EFFECTS__
function createDefaultSerovalPlugins(signal) {
  return [
    ShallowErrorPlugin,
    signal ? /* @__PURE__ */ createRawStreamJSONPlugin(signal) : RawStreamJSONPlugin,
    ReadableStreamPlugin
  ];
}
var defaultSerovalPlugins = /* @__PURE__ */ createDefaultSerovalPlugins();
var defaultSerovalDeserializerPlugins = [RawStreamJSONDeserializePlugin, ...defaultSerovalPlugins];

// tests/apps/tanstack-start/node_modules/@tanstack/router-core/dist/esm/ssr/serializer/makeSerovalPlugin.js
// @__NO_SIDE_EFFECTS__
function makeSerovalPlugin(serializationAdapter) {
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

// tests/apps/tanstack-start/node_modules/@tanstack/router-core/dist/esm/ssr/serializer/RawStreamRPCPlugin.js
// @__NO_SIDE_EFFECTS__
function createRawStreamDeserializePlugin(getStream) {
  return /* @__PURE__ */ createPlugin({
    tag: "tss/RawStream",
    test: () => false,
    parse: {},
    serialize: undefined,
    deserialize(node, ctx) {
      return getStream(ctx.deserialize(node.streamId));
    }
  });
}

// tests/apps/tanstack-start/node_modules/@tanstack/start-client-core/dist/esm/getDefaultSerovalPlugins.js
function getSerovalPlugins(routerPlugins) {
  return [...getStartOptions2()?.serializationAdapters?.map(makeSerovalPlugin) ?? [], ...routerPlugins];
}
function getDefaultSerovalPlugins(signal) {
  return getSerovalPlugins(createDefaultSerovalPlugins(signal));
}

// tests/apps/tanstack-start/node_modules/@tanstack/start-client-core/dist/esm/client-rpc/frame-decoder.js
var decoder = new TextDecoder;
var empty = /* @__PURE__ */ new Uint8Array;
var rawStreamQueue = new ByteLengthQueuingStrategy({ highWaterMark: 0 });
function createFrameDecoder(input) {
  const reader = input.getReader();
  const rawStreams = /* @__PURE__ */ new Map;
  let state = 0;
  let resume;
  let jsonController;
  const wake = () => {
    resume?.();
    resume = undefined;
  };
  const settleRaw = (entry, terminal) => {
    const controller = entry[1];
    entry[1] = false;
    if (controller) {
      if (terminal === 1)
        controller.close();
      else
        controller.error(terminal[0]);
    }
  };
  const chunks = new ReadableStream({
    start(controller) {
      jsonController = controller;
    },
    pull: wake,
    cancel(reason) {
      const failed = [reason === undefined ? /* @__PURE__ */ new Error("Framed response cancelled") : reason];
      state = failed;
      wake();
      reader.cancel(reason).catch(() => {});
      for (const entry of rawStreams.values())
        settleRaw(entry, failed);
    }
  });
  function getRaw(id) {
    const existing = rawStreams.get(id);
    if (existing)
      return existing;
    if (rawStreams.size >= 1024)
      throw new Error("Too many raw streams");
    let controller;
    const entry = [new ReadableStream({
      start(value) {
        controller = value;
      },
      cancel() {
        if (entry[1] !== false)
          entry[1] = null;
      }
    }, rawStreamQueue), controller];
    rawStreams.set(id, entry);
    if (state !== 0)
      settleRaw(entry, state);
    return entry;
  }
  function getStream(id) {
    if (id === 0 || id >>> 0 !== id)
      throw new RangeError("Invalid raw stream ID");
    return getRaw(id)[0];
  }
  (async () => {
    let inputChunk = empty;
    let inputOffset = 0;
    async function more() {
      while (inputOffset === inputChunk.byteLength) {
        inputChunk = empty;
        inputOffset = 0;
        const next = await reader.read();
        if (state !== 0 || next.done)
          return false;
        inputChunk = next.value;
      }
      return true;
    }
    async function read(length, cleanEof) {
      if (length === 0)
        return empty;
      if (!await more()) {
        if (cleanEof)
          return;
        throw new Error("Incomplete frame");
      }
      if (inputChunk.byteLength - inputOffset >= length) {
        const result = inputChunk.subarray(inputOffset, inputOffset + length);
        inputOffset += length;
        if (inputOffset === inputChunk.byteLength) {
          inputChunk = empty;
          inputOffset = 0;
        }
        return result;
      }
      const result = new Uint8Array(length);
      let offset = 0;
      while (offset < length) {
        if (!await more())
          throw new Error("Incomplete frame");
        const size = Math.min(length - offset, inputChunk.byteLength - inputOffset);
        result.set(inputChunk.subarray(inputOffset, inputOffset + size), offset);
        inputOffset += size;
        offset += size;
      }
      if (inputOffset === inputChunk.byteLength) {
        inputChunk = empty;
        inputOffset = 0;
      }
      return result;
    }
    try {
      while (state === 0) {
        let header = await read(9, true);
        if (state !== 0)
          return;
        if (!header) {
          for (const entry of rawStreams.values())
            if (entry[1])
              throw new Error("Incomplete raw stream");
          state = 1;
          jsonController.close();
          return;
        }
        const type = header[0];
        const streamId = (header[1] << 24 | header[2] << 16 | header[3] << 8 | header[4]) >>> 0;
        const length = (header[5] << 24 | header[6] << 16 | header[7] << 8 | header[8]) >>> 0;
        header = empty;
        if (type > 3 || type === 0 !== (streamId === 0) || length > 16777216 || type === 2 && length !== 0)
          throw new Error("Invalid frame");
        const entry = type === 0 ? undefined : getRaw(streamId);
        if (entry?.[1] === false)
          throw new Error("Raw stream already ended");
        let payload = await read(length);
        if (state !== 0)
          return;
        if (!entry) {
          const value = decoder.decode(payload);
          payload = empty;
          jsonController.enqueue(value);
          while (state === 0 && jsonController.desiredSize <= 0)
            await new Promise((resolve) => {
              resume = resolve;
            });
          continue;
        }
        if (type === 1) {
          const controller = entry[1];
          if (controller) {
            if (-controller.desiredSize > 134217728) {
              controller.error(/* @__PURE__ */ new Error(`Raw stream ${streamId} has too many unread bytes`));
              entry[1] = null;
              payload = empty;
              continue;
            }
            const chunk = payload.byteLength * 4 < payload.buffer.byteLength ? payload.slice() : payload;
            payload = empty;
            controller.enqueue(chunk);
          }
        } else
          settleRaw(entry, type === 2 ? 1 : [new Error(decoder.decode(payload))]);
      }
    } catch (error) {
      if (state === 0) {
        const failed = [error];
        state = failed;
        reader.cancel(error).catch(() => {});
        jsonController.error(error);
        for (const entry of rawStreams.values())
          settleRaw(entry, failed);
      }
    } finally {
      inputChunk = empty;
      reader.releaseLock();
    }
  })();
  return [chunks, getStream];
}
// tests/apps/tanstack-start/node_modules/@tanstack/start-client-core/dist/esm/client-rpc/serverFnFetcher.js
var serovalPlugins;
var currentPostProcessContext = null;
function deserialize2(value, options, promises) {
  currentPostProcessContext = promises;
  try {
    return fromCrossJSON(value, options);
  } catch (error) {
    observePostProcessPromises(promises);
    throw error;
  } finally {
    currentPostProcessContext = null;
  }
}
async function awaitPostProcessPromises(promises) {
  if (promises.length > 0) {
    await Promise.allSettled(promises);
    promises.length = 0;
  }
}
function observePostProcessPromises(promises) {
  for (const promise of promises)
    promise.catch(() => {});
  promises.length = 0;
}
var hop = Object.prototype.hasOwnProperty;
function hasOwnProperties(obj) {
  for (const _ in obj)
    if (hop.call(obj, _))
      return true;
  return false;
}
async function serverFnFetcher(url, args, handler) {
  if (!serovalPlugins)
    serovalPlugins = getDefaultSerovalPlugins();
  const first = args[0];
  const fetchImpl = first.fetch ?? handler;
  const isFormData = first.data instanceof FormData;
  const headers = new Headers(first.headers);
  headers.set("x-tsr-serverFn", "true");
  if (!isFormData)
    headers.set("accept", `${TSS_CONTENT_TYPE_FRAMED}, application/x-ndjson, application/json`);
  if (first.method === "GET") {
    if (isFormData)
      throw new Error("FormData is not supported with GET requests");
    const serializedPayload = await serializePayload(first);
    if (serializedPayload !== undefined) {
      const encodedPayload = encode({ payload: serializedPayload });
      if (url.includes("?"))
        url += `&${encodedPayload}`;
      else
        url += `?${encodedPayload}`;
    }
  }
  let body = undefined;
  if (first.method === "POST") {
    body = await getFetchBody(first);
    if (typeof body === "string")
      headers.set("content-type", "application/json");
  }
  return getResponse(() => fetchImpl(url, {
    method: first.method,
    headers,
    signal: first.signal,
    body
  }));
}
async function serializePayload(opts) {
  let payload;
  if (opts.data !== undefined)
    payload = { data: opts.data };
  if (opts.context && hasOwnProperties(opts.context))
    (payload ??= {}).context = opts.context;
  return payload ? serialize2(payload, opts.signal) : undefined;
}
async function serialize2(data, signal) {
  signal?.throwIfAborted();
  let value;
  try {
    value = await toJSONAsync(data, { plugins: signal ? getDefaultSerovalPlugins(signal) : serovalPlugins });
  } finally {
    signal?.throwIfAborted();
  }
  return JSON.stringify(value);
}
async function getFetchBody(opts) {
  if (opts.data instanceof FormData) {
    let serializedContext = undefined;
    if (opts.context && hasOwnProperties(opts.context))
      serializedContext = await serialize2(opts.context, opts.signal);
    if (serializedContext !== undefined)
      opts.data.set(TSS_FORMDATA_CONTEXT, serializedContext);
    return opts.data;
  }
  return serializePayload(opts);
}
async function getResponse(fn) {
  let response;
  try {
    response = await fn();
  } catch (error) {
    if (error instanceof Response)
      response = error;
    else
      throw error;
  }
  const raw = response.headers.get(X_TSS_RAW_RESPONSE);
  if (raw === "true")
    return response;
  if (raw === "thrown")
    throw response;
  const contentType = response.headers.get("content-type");
  if (!contentType) {
    if (false)
      ;
    invariant();
  }
  if (!!response.headers.get("x-tss-serialized")) {
    let result;
    if (contentType.includes("application/x-tss-framed")) {
      const version = /;\s*v=(\d+)/.exec(contentType)?.[1];
      if (version && +version !== 1)
        throw new Error(`Unsupported framed protocol version ${version}`);
      if (!response.body)
        throw new Error("No response body for framed response");
      const [chunks, getStream] = createFrameDecoder(response.body);
      result = await processFramedResponse(chunks, [createRawStreamDeserializePlugin(getStream), ...serovalPlugins]);
    } else if (contentType.includes("application/json")) {
      const jsonPayload = await response.json();
      const postProcessPromises = [];
      result = deserialize2(jsonPayload, { plugins: serovalPlugins }, postProcessPromises);
      await awaitPostProcessPromises(postProcessPromises);
    }
    if (!result) {
      if (false)
        ;
      invariant();
    }
    return result;
  }
  if (contentType.includes("application/json")) {
    const jsonPayload = await response.json();
    const redirect = parseRedirect(jsonPayload);
    if (redirect)
      throw redirect;
    if (isNotFound(jsonPayload))
      throw jsonPayload;
    return jsonPayload;
  }
  if (!response.ok)
    throw new Error(await response.text());
  return response;
}
async function processFramedResponse(jsonStream, plugins) {
  const reader = jsonStream.getReader();
  const options = {
    refs: /* @__PURE__ */ new Map,
    plugins
  };
  const fail = (error) => {
    reader.cancel(error).catch(() => {});
  };
  let result;
  const initialPostProcessPromises = [];
  try {
    const first = await reader.read();
    if (first.done)
      throw new Error("Stream ended before first object");
    result = deserialize2(JSON.parse(first.value), options, initialPostProcessPromises);
  } catch (error) {
    fail(error);
    reader.releaseLock();
    throw error;
  }
  (async () => {
    const postProcessPromises = [];
    try {
      for (;; ) {
        const next = await reader.read();
        if (next.done)
          return;
        deserialize2(JSON.parse(next.value), options, postProcessPromises);
        observePostProcessPromises(postProcessPromises);
      }
    } catch (error) {
      fail(error);
      console.error("Stream processing error:", error);
    } finally {
      reader.releaseLock();
    }
  })();
  await awaitPostProcessPromises(initialPostProcessPromises);
  return result;
}

// tests/apps/tanstack-start/node_modules/@tanstack/start-client-core/dist/esm/client-rpc/createClientRpc.js
function createClientRpc(functionId) {
  const url = "/_serverFn/" + functionId;
  const serverFnMeta = { id: functionId };
  const clientFn = (...args) => {
    const startFetch = getStartOptions()?.serverFns?.fetch;
    return serverFnFetcher(url, args, startFetch ?? fetch);
  };
  return Object.assign(clientFn, {
    url,
    serverFnMeta,
    [TSS_SERVER_FUNCTION]: true
  });
}
// inline-browser:./getStartContextServerOnly.js
function getStartContextServerOnly() {
  throw new Error("TanStack Start context is server-only");
}

// tests/apps/tanstack-start/node_modules/@tanstack/start-client-core/dist/esm/safeObjectMerge.js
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

// tests/apps/tanstack-start/node_modules/@tanstack/start-client-core/dist/esm/createServerFn.js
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
          const startContext = getStartContextServerOnly();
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
function mergeOptionalSendContext(target, source) {
  return target === undefined && source === undefined ? undefined : safeObjectMerge(target, source);
}
function mergeOptionalHeaders(target, source) {
  return target || source ? mergeHeaders(target, source) : undefined;
}
async function executeMiddleware(middlewares, env, opts) {
  const flattenedMiddlewares = flattenMiddlewares((getStartOptions2()?.functionMiddleware || []).concat(middlewares), undefined, env === "server" ? new Set(getStartContextServerOnly({ throwIfNotFound: false })?.executedRequestMiddlewares) : undefined);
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
      client: async ({ next, sendContext, fetch: fetch2, ...ctx }) => {
        const payload = {
          ...ctx,
          context: sendContext,
          fetch: fetch2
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

// tests/apps/tanstack-start/node_modules/@tanstack/start-client-core/dist/esm/createMiddleware.js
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
// tests/apps/tanstack-start/.native-inline-upstream-bXlcer/src/upstream-client.mjs
var client = createMiddleware({
  type: "function"
}).client((args) => {
  globalThis.__forgeInlineEvents.push("client:" + args.middleware.includes(client));
  return args.next();
});
var alternate = createMiddleware({
  type: "function"
}).client((args) => {
  globalThis.__forgeInlineEvents.push("alternate:" + args.middleware.includes(alternate));
  return args.next();
});
var server = createMiddleware({
  type: "function"
});
var flag = globalThis.__forgeInlineFalse;
var selected = flag && globalThis.__forgeInlineSkipped || (globalThis.__forgeInlineNull ?? globalThis.__forgeInlineChoice);
var first = createServerFn().middleware(selected ? [globalThis.__forgeInlineSlot ? client : alternate, server] : [server]).handler(createClientRpc("b71dd0450df082ae1df5144adfae77390722455a208c4a44e9f8cb2eeb25bbee"));
var second = createServerFn().middleware(selected ? [client, server] : [server]).handler(createClientRpc("426ec0c63ff6dae1d700ceaec6e90bea4bd5ce31a85b759195ba9c97033fe9e3"));
server.options.server = /* @__PURE__ */ ((original) => (args) => {
  globalThis.__forgeInlineEvents.push("server:identity");
  return original(args);
})(server.options.server);
globalThis.__forgeInlineEvents.push("configured");

// tests/apps/tanstack-start/.native-inline-upstream-bXlcer/src/upstream-browser.mjs
for (const [name, action] of [["first", first], ["second", second]])
  document.getElementById(name).onclick = async () => {
    try {
      document.querySelector("output").textContent = await action();
    } catch {
      document.querySelector("output").textContent = "denied:" + name;
    }
  };
document.body.dataset.ready = "true";
