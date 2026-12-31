
        import Refresh from "C:/Users/Jonathan/Projects/forge/examples/tanstack-start-react-refresh/node_modules/react-refresh/runtime.js";
        Refresh.injectIntoGlobalHook(globalThis);
        globalThis.$RefreshReg$ = (type, id) => Refresh.register(type, id);
        globalThis.$RefreshSig$ = Refresh.createSignatureFunctionForTransform;
        globalThis.refresh = async (url) => {
          const family = Refresh.getFamilyByID("counter");
          const previous = family.current;
          const { Counter } = await import(url);
          const result = Refresh.performReactRefresh();
          return Counter !== previous && family.current === Counter &&
            result?.updatedFamilies.has(family) && result.staleFamilies.size === 0;
        };
      