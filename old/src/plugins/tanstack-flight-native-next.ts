type NativeFormState = readonly [
  string | number | boolean | null,
  string,
  string,
  number,
];

type NextOptions = {
  context?: Record<string, unknown>;
  request?: Request;
  response?: Response;
  [key: string]: unknown;
};

type NextResult = { response: Response; [key: string]: unknown };
type RouteContext = {
  request: Request;
  context?: Record<string, unknown>;
  next: (options?: NextOptions) => Promise<NextResult>;
  [key: string]: unknown;
};

type Delegate = (
  request: Request,
  next: (options: {
    context: { __forgeNativeFormState: NativeFormState };
  }) => Promise<NextResult>,
) => Promise<NextResult | Response>;

function mergeContext(
  previous: Record<string, unknown> | undefined,
  next: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const result: Record<string, unknown> = Object.create(null);
  for (const source of [previous, next]) {
    if (!source || typeof source !== "object") continue;
    for (const key of Object.keys(source)) {
      if (key !== "__proto__" && key !== "constructor" && key !== "prototype") {
        result[key] = source[key];
      }
    }
  }
  return result;
}

export function wrapNativeFormHandler(
  path: string,
  handler: (context: RouteContext) => unknown,
  delegate: Delegate,
): (context: RouteContext) => Promise<NextResult | Response> {
  return async (context) => {
    let called = false;
    return (await handler({
      ...context,
      next: async (options) => {
        if (called)
          throw new Error(
            "Forge Flight: route handler next() called more than once",
          );
        called = true;
        const request = context.request;
        if (
          options?.response !== undefined ||
          (options &&
            Object.hasOwn(options, "request") &&
            options.request !== request) ||
          request.method !== "POST" ||
          new URL(request.url).pathname !== path ||
          request.headers
            .get("content-type")
            ?.split(";", 1)[0]
            ?.trim()
            .toLowerCase() !== "multipart/form-data"
        ) {
          return context.next(options);
        }
        const result =
          request.bodyUsed || request.body?.locked
            ? new Response(null, {
                status: 400,
                headers: { "cache-control": "no-store" },
              })
            : await delegate(request, (formOptions) =>
                context.next({
                  ...options,
                  context: { ...options?.context, ...formOptions.context },
                }),
              );
        if (!(result instanceof Response)) return result;
        return {
          ...context,
          ...options,
          context: mergeContext(context.context, options?.context),
          response: result,
        };
      },
    })) as NextResult | Response;
  };
}
