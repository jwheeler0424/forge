
        import Refresh from "C:/Users/Jonathan/Projects/forge/examples/tanstack-start-react-refresh/node_modules/react-refresh/runtime.js";
        Refresh.injectIntoGlobalHook(globalThis);
        const registrations = [];
        globalThis.$RefreshReg$ = (type, id) => {
          registrations.push({ type, id });
          if (registrations.length === 1) Refresh.register(type, id);
        };
        globalThis.$RefreshSig$ = Refresh.createSignatureFunctionForTransform;
        globalThis.refresh = async (url) => {
          if (registrations.length !== 1) return false;
          const [original] = registrations;
          const family = Refresh.getFamilyByID(original.id);
          const namespace = await import(url);
          const { Counter } = namespace;
          globalThis.refreshTypes = { original: original.type, current: Counter };
          const updated = registrations[1];
          if (registrations.length !== 2 || updated.id !== original.id || updated.type !== Counter ||
              family.current === Counter || !Refresh.isLikelyComponentType(Counter)) return false;
          Refresh.register(Counter, original.id);
          const result = Refresh.performReactRefresh();
          const approved = family.current === Counter &&
            result?.updatedFamilies.has(family) && result.staleFamilies.size === 0;
          if (approved && location.pathname === "/counter") {
            parcelRequire.scratchReplace(probe.token, namespace);
          }
          return approved;
        };
      