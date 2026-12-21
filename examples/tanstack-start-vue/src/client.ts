import { createSSRApp } from "vue";
import {
  configureHydrationSuppressions,
  hydrateStart,
  StartClient,
} from "@tanstack/vue-start/client";
import "./style.css";

hydrateStart().then((router) => {
  const app = createSSRApp(StartClient, { router });
  configureHydrationSuppressions(app, router);
  app.mount("#__app");
});
