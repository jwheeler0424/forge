// @bun
// tests/apps/tanstack-start/node_modules/@tanstack/start-client-core/dist/esm/constants.js
var TSS_SERVER_FUNCTION = Symbol.for("TSS_SERVER_FUNCTION");
var TSS_SERVER_FUNCTION_FACTORY = Symbol.for("TSS_SERVER_FUNCTION_FACTORY");
var TSS_CONTENT_TYPE_FRAMED = "application/x-tss-framed";
var TSS_CONTENT_TYPE_FRAMED_VERSIONED = `${TSS_CONTENT_TYPE_FRAMED}; v=1`;

// tests/apps/tanstack-start/node_modules/@tanstack/start-fn-stubs/dist/esm/createIsomorphicFn.js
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

// tests/apps/tanstack-start/node_modules/@tanstack/start-fn-stubs/dist/esm/envOnly.js
var createServerOnlyFn = (fn) => fn;

// tests/apps/tanstack-start/node_modules/@tanstack/start-storage-context/dist/esm/async-local-storage.js
import { AsyncLocalStorage } from "async_hooks";
var GLOBAL_STORAGE_KEY = Symbol.for("tanstack-start:start-storage-context");
var globalObj = globalThis;
if (!globalObj[GLOBAL_STORAGE_KEY])
  globalObj[GLOBAL_STORAGE_KEY] = new AsyncLocalStorage;
var startStorage = globalObj[GLOBAL_STORAGE_KEY];
function getStartContext(opts) {
  const context = startStorage.getStore();
  if (!context && opts?.throwIfNotFound !== false)
    throw new Error(`No Start context found in AsyncLocalStorage. Make sure you are using the function within the server runtime.`);
  return context;
}
// tests/apps/tanstack-start/node_modules/@tanstack/start-client-core/dist/esm/getStartOptions.js
var getStartOptions = createIsomorphicFn().client(() => window.__TSS_START_OPTIONS__).server(() => getStartContext().startOptions);

// tests/apps/tanstack-start/node_modules/@tanstack/start-client-core/dist/esm/getStartContextServerOnly.js
var getStartContextServerOnly = createServerOnlyFn(getStartContext);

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

// tests/apps/tanstack-start/node_modules/@tanstack/router-core/dist/esm/isServer/server.js
var isServer = true;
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
  const flattenedMiddlewares = flattenMiddlewares((getStartOptions()?.functionMiddleware || []).concat(middlewares), undefined, env === "server" ? new Set(getStartContextServerOnly({ throwIfNotFound: false })?.executedRequestMiddlewares) : undefined);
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
export { TSS_SERVER_FUNCTION, createServerFn, createMiddleware };
