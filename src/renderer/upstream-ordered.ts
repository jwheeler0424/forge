export interface OrderedRendererCapabilities {
  orderedSegments: true;
  documentOrder: true;
  hydration: true;
  resources: true;
  flight: true;
  abort: true;
  backpressure: true;
}

export interface OrderedHtmlSegment {
  index: number;
  bytes: Uint8Array;
  final: boolean;
}

export interface UpstreamReadableStream extends ReadableStream<Uint8Array> {
  allReady: Promise<void>;
}

export interface StaticPrerenderResult {
  prelude: ReadableStream<Uint8Array>;
  postponed?: unknown;
}

export interface UpstreamOrderedRendererOptions {
  signal?: AbortSignal;
  nonce?: string;
  progressiveChunkSize?: number;
  timeoutMs?: number;
  waitUntil?: Promise<unknown>;
  maxResponseBytes?: number;
  formState?: unknown;
  bootstrapScriptContent?: string;
  onError?: (error: unknown, info?: unknown) => void;
  renderToReadableStream?: (
    element: unknown,
    options: Record<string, unknown>,
  ) => Promise<UpstreamReadableStream>;
  prerender?: (
    element: unknown,
    options: Record<string, unknown>,
  ) => Promise<StaticPrerenderResult>;
  resumeAndPrerender?: (
    element: unknown,
    postponed: unknown,
    options: Record<string, unknown>,
  ) => Promise<StaticPrerenderResult>;
}

export interface UpstreamOrderedRenderer {
  readonly capabilities: OrderedRendererCapabilities;
  readonly ready: Promise<void>;
  readonly stream: ReadableStream<Uint8Array>;
  abort(reason?: unknown): void;
  cleanup(): void;
  segments(): AsyncGenerator<OrderedHtmlSegment>;
}

export async function createUpstreamOrderedRenderer(
  element: unknown,
  options: UpstreamOrderedRendererOptions = {},
): Promise<UpstreamOrderedRenderer> {
  let renderToReadableStream = options.renderToReadableStream;
  let prerender = options.prerender;
  if (!prerender && !renderToReadableStream) {
    const staticSpecifier = "react-dom/static";
    const staticServer = (await import(staticSpecifier)) as {
      prerender: (
        element: unknown,
        options: Record<string, unknown>,
      ) => Promise<StaticPrerenderResult>;
      resumeAndPrerender: (
        element: unknown,
        postponed: unknown,
        options: Record<string, unknown>,
      ) => Promise<StaticPrerenderResult>;
    };
    prerender = staticServer.prerender;
    options.resumeAndPrerender = staticServer.resumeAndPrerender;
  }
  if (!renderToReadableStream && !prerender) {
    const serverSpecifier = "react-dom/server";
    const server = (await import(serverSpecifier)) as {
      renderToReadableStream: (
        element: unknown,
        options: Record<string, unknown>,
      ) => Promise<UpstreamReadableStream>;
    };
    renderToReadableStream = server.renderToReadableStream;
  }
  const render = renderToReadableStream;

  const abortController = new AbortController();
  const forwardAbort = () => abortController.abort(options.signal?.reason);
  if (options.signal?.aborted) forwardAbort();
  else options.signal?.addEventListener("abort", forwardAbort, { once: true });

  const timeoutController = new AbortController();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  if (typeof options.timeoutMs === "number") {
    timeout = setTimeout(
      () =>
        timeoutController.abort(
          new Error(`Ordered renderer timed out after ${options.timeoutMs}ms`),
        ),
      options.timeoutMs,
    );
  }

  const signal = AbortSignal.any([abortController.signal, timeoutController.signal]);
  let upstream: UpstreamReadableStream;
  let ready: Promise<void>;

  if (prerender) {
    if (options.waitUntil)
      await Promise.race([
        options.waitUntil,
        new Promise<never>((_, reject) => {
          if (timeoutController.signal.aborted) reject(timeoutController.signal.reason);
          timeoutController.signal.addEventListener(
            "abort",
            () => reject(timeoutController.signal.reason),
            { once: true },
          );
        }),
      ]);
    const prerenderResult = prerender(element, {
      signal,
      nonce: options.nonce,
      progressiveChunkSize: options.progressiveChunkSize ?? Infinity,
      formState: options.formState,
      onError: options.onError,
    });
    const prerenderPrelude = prerenderResult.then(async (result) => {
      if (
        result.postponed !== null &&
        result.postponed !== undefined &&
        options.resumeAndPrerender
      ) {
        const resumed = await options.resumeAndPrerender(element, result.postponed, {
          signal,
          nonce: options.nonce,
          progressiveChunkSize: options.progressiveChunkSize ?? Infinity,
          formState: options.formState,
          onError: options.onError,
        });
        return resumed.prelude;
      }
      return result.prelude;
    });
    upstream = Object.assign(
      await Promise.race([
        prerenderPrelude,
        new Promise<never>((_, reject) => {
          if (options.signal?.aborted) reject(options.signal.reason);
          else
            options.signal?.addEventListener("abort", () => reject(options.signal?.reason), {
              once: true,
            });
          if (timeoutController.signal.aborted) reject(timeoutController.signal.reason);
          timeoutController.signal.addEventListener(
            "abort",
            () => reject(timeoutController.signal.reason),
            { once: true },
          );
        }),
      ]),
      { allReady: Promise.resolve() },
    );
    ready = Promise.resolve();
  } else {
    if (!render) throw new Error("Ordered renderer requires prerender or renderToReadableStream");
    upstream = await render(element, {
      signal,
      nonce: options.nonce,
      progressiveChunkSize: options.progressiveChunkSize ?? Infinity,
      formState: options.formState,
      bootstrapScriptContent: options.bootstrapScriptContent,
      onError: options.onError,
    });
    ready = Promise.race([
      upstream.allReady,
      new Promise<void>((_, reject) => {
        if (options.signal?.aborted) reject(options.signal.reason);
        else
          options.signal?.addEventListener("abort", () => reject(options.signal?.reason), {
            once: true,
          });
        if (timeoutController.signal.aborted) reject(timeoutController.signal.reason);
        timeoutController.signal.addEventListener(
          "abort",
          () => reject(timeoutController.signal.reason),
          { once: true },
        );
      }),
    ]);
  }

  ready = ready.finally(() => {
    if (timeout) clearTimeout(timeout);
  });

  const [streamSource, segmentSource] = upstream.tee();
  let bytesRead = 0;
  let sourceReader: ReadableStreamDefaultReader<Uint8Array> | undefined;

  const account = (bytes: Uint8Array) => {
    bytesRead += bytes.byteLength;
    if (typeof options.maxResponseBytes === "number" && bytesRead > options.maxResponseBytes) {
      throw new Error(`Ordered renderer response exceeded ${options.maxResponseBytes} bytes`);
    }
  };

  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        await ready;
        sourceReader ??= streamSource.getReader();
        const result = await sourceReader.read();
        if (result.done) {
          controller.close();
          return;
        }
        account(result.value);
        controller.enqueue(result.value);
      } catch (error) {
        controller.error(error);
      }
    },
    async cancel(reason) {
      await sourceReader?.cancel(reason);
      abortController.abort(reason);
    },
  });

  async function* segments(): AsyncGenerator<OrderedHtmlSegment> {
    await ready;
    const reader = segmentSource.getReader();
    let index = 0;
    try {
      while (true) {
        const result = await reader.read();
        if (result.done) {
          yield { index, bytes: new Uint8Array(), final: true };
          return;
        }
        account(result.value);
        yield { index: index++, bytes: result.value, final: false };
      }
    } finally {
      reader.releaseLock();
    }
  }

  const cleanup = () => {
    if (timeout) clearTimeout(timeout);
    options.signal?.removeEventListener("abort", forwardAbort);
  };

  return {
    capabilities: {
      orderedSegments: true,
      documentOrder: true,
      hydration: true,
      resources: true,
      flight: true,
      abort: true,
      backpressure: true,
    },
    ready,
    stream,
    abort(reason) {
      abortController.abort(reason);
    },
    cleanup,
    segments,
  };
}
