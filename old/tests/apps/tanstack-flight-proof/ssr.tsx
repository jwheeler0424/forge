import { buffer } from "node:stream/consumers";
import { Suspense } from "react";
import { renderToPipeableStream } from "react-dom/server.node";
import { hasPluginAdapters, pluginSerializationAdapters } from "#tanstack-start-plugin-adapters";

if ("bun" in process.versions) throw new Error("Expected Node SSR");
const [adapter] = pluginSerializationAdapters;
const ssr = globalThis.__RSC_SSR__;
if (!hasPluginAdapters || adapter?.key !== "$RSC" || !ssr)
  throw new Error("Missing TanStack SSR adapter");
const bytes = await buffer(process.stdin);
const replay = { createReplayStream: () => new Response(new Uint8Array(bytes)).body! };
const decoded = await ssr.decode(replay);
const [warm, concurrent] = await Promise.all([ssr.decode(replay), ssr.decode(replay)]);
for (const result of [decoded, warm, concurrent]) {
  if (result.jsPreloads?.size !== 1 || !result.jsPreloads.has("/assets/counter.mjs")) {
    throw new Error(
      `Unexpected TanStack SSR preload collection: ${[...(result.jsPreloads ?? [])]}`,
    );
  }
}
const model = ssr.createRenderableProxy(replay, decoded);
const serialized = adapter.toSerializable(model);
if (
  !adapter.test(model) ||
  serialized.kind !== "renderable" ||
  serialized.jsPreloads?.[0] !== "/assets/counter.mjs"
) {
  throw new Error("TanStack did not serialize the decoded renderable Flight proxy");
}
await serialized.stream.stream.cancel();
const result = renderToPipeableStream(
  <html lang="en">
    <head>
      <title>Forge TanStack Flight</title>
    </head>
    <body>
      <div id="root">
        <Suspense fallback={null}>{model}</Suspense>
      </div>
    </body>
  </html>,
  {
    bootstrapModules: ["/assets/browser.mjs"],
    onAllReady() {
      result.pipe(process.stdout);
    },
    onError(error) {
      console.error(error);
      process.exitCode = 1;
    },
  },
);
