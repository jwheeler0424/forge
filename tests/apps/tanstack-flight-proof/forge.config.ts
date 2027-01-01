import type { ForgeConfig } from "../../../src/config/types";
import { tanstackStartPlugin } from "../../../src/plugins/tanstack-start";

export default {
  plugins: [tanstackStartPlugin],
  tanstackStart: {
    flight: {
      entry: "src/flight-provider.tsx",
      clientBoundary: "counter.tsx",
      nativeForms: { "/native-form": "src/native-form-action.ts#increment" },
    },
  },
} satisfies ForgeConfig;
