import { StartClient } from "@tanstack/react-start/client";
import { hydrateRoot } from "react-dom/client";
import { createServerReference } from "react-server-dom-parcel/client.browser";
import { RenderContext, type RenderData } from "./router";

const data = (JSON.parse(document.getElementById("form-data")!.textContent!) ?? undefined) as
  | RenderData
  | undefined;
const action = createServerReference("increment#run", () => {
  throw new Error("Unexpected client action during hydration");
});
hydrateRoot(
  document,
  <RenderContext.Provider value={{ action, data }}>
    <StartClient />
  </RenderContext.Provider>,
  { formState: data?.formState },
);
