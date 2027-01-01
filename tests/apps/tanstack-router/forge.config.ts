import { tanstackRouterPlugin } from "../../../src/plugins/tanstack-router.ts";

export default {
  mode: "development",
  server: { html: "index.html", port: 4102 },
  plugins: [tanstackRouterPlugin],
};
