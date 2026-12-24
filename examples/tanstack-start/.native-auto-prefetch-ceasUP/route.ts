import { createElement } from "react";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/reports")({ component: _forgeWrapRouteComponent(_forgeLazyRouteComponent(() => Promise.all([import("./.route.ts.forge-auto-route.ts"), _forgeLoadRouteStylesheet("/first.css", "/reports"), _forgeLoadRouteStylesheet("/route.css", "/reports")]).then(([module]) => module), "component"), ["/first.css","/route.css"], _forgeCreateElement, _forgeUseInsertionEffect) });
import { lazyRouteComponent as _forgeLazyRouteComponent } from "@tanstack/react-router";
import { forgePrefetchStylesheet as _forgeLoadRouteStylesheet, forgeWrapRouteComponent as _forgeWrapRouteComponent } from "./styles.ts";
import { createElement as _forgeCreateElement, useInsertionEffect as _forgeUseInsertionEffect } from "react";
export { createElement as _forgeShared_createElement };