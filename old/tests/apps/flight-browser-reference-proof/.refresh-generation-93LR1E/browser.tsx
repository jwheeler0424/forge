
        import { createRoot } from "react-dom/client";
        import { createFromFetch } from "react-server-dom-parcel/client.browser";
        import { createFlightBrowserReferences } from "C:/Users/Jonathan/Projects/forge/src/plugins/flight-browser-references.ts";
        import { initialCount } from "./shared";
        const generation = new URL("./", import.meta.url);
        const token = "forge:refresh-counter";
        const parcelRequire = globalThis.parcelRequire = createFlightBrowserReferences({
          [token]: new URL(globalThis.leafName, generation).href,
        });
        const root = createRoot(document.querySelector("#root"));
        const decode = async (label) => root.render(await createFromFetch(fetch(new URL("flight?" + label, generation))));
        globalThis.probe = { decode, parcelRequire, token, initialCount };
        await decode("initial");
      