import { useEffect, type ReactNode } from "react";
import { hydrateRoot } from "react-dom/client";
import { createFlightBrowserReferences } from "../../../src/plugins/flight-browser-references";
import manifest from "virtual:forge-flight-manifest";
import { createFromFetch } from "virtual:tanstack-rsc-browser-decode";

Object.assign(globalThis, { parcelRequire: createFlightBrowserReferences(manifest) });

export function decodeFlight(url: string) {
  return createFromFetch(fetch(url));
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing SSR root");

function Hydrated({ children, container }: { children: ReactNode; container: HTMLElement }) {
  useEffect(() => {
    container.dataset.hydrated = "true";
  }, [container]);
  return children;
}

hydrateRoot(root, <Hydrated container={root}>{await decodeFlight("/flight")}</Hydrated>);
