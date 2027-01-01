import { tanstackStartPlugin } from "../../../src/plugins/tanstack-start.ts";

export default {
  mode: "development",
  server: { port: 4103 },
  plugins: [tanstackStartPlugin],
};
