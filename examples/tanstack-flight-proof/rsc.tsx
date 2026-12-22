import { Writable } from "node:stream";
import * as React from "react";
import { createClientReference } from "react-server-dom-parcel/server.node";
import { renderToReadableStream } from "virtual:tanstack-rsc-runtime";
import Caption, { Counter } from "./counter";

if ("bun" in process.versions || typeof React.useState === "function")
  throw new Error("Expected Node with react-server React");

async function Page() {
  return (
    <main>
      <h1>Server Flight {React.version}</h1>
      <Counter initial={await Promise.resolve(7)} />
      <Caption />
    </main>
  );
}

const path = process.argv[2];
const Invalid =
  path === "/unknown"
    ? createClientReference("/not-allowed.js", "default", ["/not-allowed.js"])
    : createClientReference("forge:counter", "default", ["forge:counter"], {
        "/not-allowed.js": "./counter.mjs",
      });
await renderToReadableStream(
  path === "/unknown" || path === "/import-map" ? Invalid : <Page />,
).pipeTo(Writable.toWeb(process.stdout));
