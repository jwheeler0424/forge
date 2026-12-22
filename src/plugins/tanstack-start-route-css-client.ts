export function startRouteCssClient(routes: ReadonlyMap<string, readonly string[]>) {
  return `
    import { hydrateStart } from "@tanstack/react-start/client";
    import { RouterProvider, useRouterState } from "@tanstack/react-router";
    import { useLayoutEffect } from "react";
    import { hydrateRoot } from "react-dom/client";
    const routes = new Map(${JSON.stringify([...routes])});
    const managed = new Set([...routes.values()].flat());
    const links = new Map();
    for (const link of document.querySelectorAll('link[rel="stylesheet"]')) {
      const href = link.getAttribute('href');
      if (managed.has(href)) links.set(href, { link });
    }
    function load(href) {
      const existing = links.get(href);
      if (existing?.ready) return existing.ready;
      if (existing?.link.sheet) return;
      const link = existing?.link ?? document.createElement('link');
      const ready = new Promise((resolve, reject) => {
        link.onload = resolve;
        link.onerror = () => {
          link.remove();
          links.delete(href);
          reject(new Error('Start stylesheet failed: ' + href));
        };
      });
      links.set(href, { link, ready });
      if (!existing) {
        link.rel = 'stylesheet';
        link.media = 'not all';
        link.href = href;
        document.head.append(link);
      }
      return ready;
    }
    function MatchedStyles({ router }) {
      const matches = useRouterState({ router, select: state => state.matches });
      useLayoutEffect(() => {
        const active = new Set(matches.flatMap(match => routes.get(match.routeId) ?? []));
        for (const [href, { link }] of links) link.media = active.has(href) ? 'all' : 'not all';
      }, [matches]);
      return null;
    }
    hydrateStart().then(router => {
      const options = router.routesById.__root__.options;
      const beforeLoad = options.beforeLoad;
      options.beforeLoad = async context => {
        const hrefs = context.matches.flatMap(match => routes.get(match.routeId) ?? []);
        const [result] = await Promise.all([beforeLoad?.(context), ...hrefs.map(load)]);
        return result;
      };
      hydrateRoot(document, <><MatchedStyles router={router} /><RouterProvider router={router} /></>);
    });
  `;
}
