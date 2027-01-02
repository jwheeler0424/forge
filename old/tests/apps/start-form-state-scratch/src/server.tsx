import { createStartHandler, StartServer } from "@tanstack/react-start/server";
import {
  createSsrStreamResponse,
  getSsrStatus,
  transformReadableStreamWithRouter,
} from "@tanstack/react-router/ssr/server";
import { renderToReadableStream } from "react-dom/server.edge";
import { createServerReference } from "react-server-dom-parcel/client.node";
import { page, RenderContext, type FormState, type RenderData } from "./router";

const action = createServerReference("increment", "run");

page.options.server = {
  handlers: {
    async POST({ request, next }) {
      const trace = ["dispatch"];
      const { scratchDecode } = globalThis as typeof globalThis & {
        scratchDecode: (data: FormData) => Promise<FormState>;
      };
      const formState = await scratchDecode(await request.formData());
      trace.push("decode");
      return next({ context: { formState, trace } });
    },
  },
};

export default {
  fetch: createStartHandler(async ({ request, router, responseHeaders }) => {
    const context = router.options.additionalContext?.serverContext as RenderData | undefined;
    const data = context?.formState
      ? { ...context, trace: [...context.trace, "render"] }
      : undefined;
    try {
      const stream = await renderToReadableStream(
        <RenderContext.Provider value={{ action, data }}>
          <StartServer router={router} />
        </RenderContext.Provider>,
        { signal: request.signal, nonce: router.options.ssr?.nonce, formState: data?.formState },
      );
      return createSsrStreamResponse(
        router,
        new Response(
          transformReadableStreamWithRouter(router, stream, {
            signal: request.signal,
            rendererSafePoint: "script-close",
          }),
          { status: getSsrStatus(router), headers: responseHeaders },
        ),
      );
    } catch (error) {
      router.serverSsr?.cleanup();
      throw error;
    }
  }),
};
