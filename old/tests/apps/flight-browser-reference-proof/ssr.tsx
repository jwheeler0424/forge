import { Readable } from "node:stream";
import { version } from "react";
import { renderToPipeableStream } from "react-dom/server.node";
import { createFlightBrowserReferences } from "../../../src/plugins/flight-browser-references";
import manifest from "virtual:forge-flight-manifest";
import { createFromReadableStream } from "virtual:tanstack-rsc-ssr-decode";

if ("bun" in process.versions) throw new Error("This SSR graph must run in Node");
Object.assign(globalThis, { parcelRequire: createFlightBrowserReferences(manifest) });
const model = await createFromReadableStream(Readable.toWeb(process.stdin));
const stream = renderToPipeableStream(
  <html lang="en">
    <head>
      <title>Forge Flight Reference Proof</title>
    </head>
    <body>
      <div id="root">{model}</div>
      <p>Node SSR {version}</p>
    </body>
  </html>,
  {
    bootstrapModules: ["/assets/browser.mjs"],
    onAllReady() {
      stream.pipe(process.stdout);
    },
    onError(error) {
      console.error(error);
      process.exitCode = 1;
    },
  },
);
