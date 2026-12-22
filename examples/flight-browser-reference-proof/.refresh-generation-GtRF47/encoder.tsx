
        import { Writable } from "node:stream";
        import { createClientReference, renderToReadableStream } from "react-server-dom-parcel/server.node";
        const token = "forge:refresh-counter";
        const Counter = createClientReference(token, "Counter", [token]);
        const model = <Counter request={process.argv[2]} />;
        await renderToReadableStream(model).pipeTo(Writable.toWeb(process.stdout));
      