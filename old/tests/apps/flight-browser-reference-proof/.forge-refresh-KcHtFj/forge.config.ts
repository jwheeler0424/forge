
        import { tanstackStartPlugin } from "file:///C:/Users/Jonathan/Projects/forge/src/plugins/tanstack-start.ts";
        export default { plugins: [tanstackStartPlugin], server: { port: 0 },
          tanstackStart: { flight: { entry: "src/provider.tsx",
            nativeForms: { "/form": "src/native-form.ts#increment" } } } };