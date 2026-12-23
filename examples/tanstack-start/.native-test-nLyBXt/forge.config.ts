import { tanstackStartPlugin } from "../../../src/plugins/tanstack-start.ts";
      export default {
        plugins: [tanstackStartPlugin],
        server: { port: 0 },
        tanstackStart: { prerenderPaths: ["/", "/posts/first"] },
      };