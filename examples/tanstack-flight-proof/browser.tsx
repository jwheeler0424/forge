import { Suspense } from "react";
import { hydrateRoot } from "react-dom/client";
import { hasPluginAdapters, pluginSerializationAdapters } from "virtual:tanstack-start-plugin-adapters/client";
import { createFromFetch } from "virtual:tanstack-rsc-browser-decode";

export function decodeFlight(url: string) {
  return createFromFetch(fetch(url));
}

const root = document.getElementById("root");
const [adapter] = pluginSerializationAdapters;
if (!root || !hasPluginAdapters || adapter?.key !== "$RSC") throw new Error("Missing TanStack browser adapter or root");
const response = await fetch("/flight");
if (!response.ok || !response.body) throw new Error("Missing Flight response");
const model = adapter.fromSerializable({ kind: "renderable", stream: response.body });

hydrateRoot(root, <Suspense fallback={null}>{model}</Suspense>);