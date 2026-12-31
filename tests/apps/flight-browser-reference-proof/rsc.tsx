import { Writable } from "node:stream";
import { version } from "react";
import { createClientReference } from "react-server-dom-parcel/server.node";
import { renderToReadableStream } from "virtual:tanstack-rsc-runtime";
import Caption, { Counter } from "./counter.tsx";

async function Page() {
  const initial = await Promise.resolve(7);
  return (
    <main>
      <h1>Server Flight {version}</h1>
      <Counter initial={initial} />
      <Caption />
    </main>
  );
}

const Unknown = createClientReference("/not-allowed.js", "default", ["/not-allowed.js"]);
const model = process.argv[2] === "unknown" ? Unknown : <Page />;
await renderToReadableStream(model).pipeTo(Writable.toWeb(process.stdout));
