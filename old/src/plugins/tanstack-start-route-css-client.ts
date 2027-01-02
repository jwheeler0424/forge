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
      if (managed.has(href)) links.set(href, { link, media: link.media });
    }
    function load(href, order = [...routes.values()].find(hrefs => hrefs.includes(href)) ?? []) {
      const existing = links.get(href);
      if (existing?.ready) return existing.ready;
      const original = existing?.link;
      const link = original ? original.cloneNode(false) : document.createElement('link');
      const record = { link, original, media: existing?.media ?? '', loaded: false, ready: undefined };
      const ready = new Promise((resolve, reject) => {
        link.onload = () => { record.loaded = true; resolve(); };
        link.onerror = () => {
          link.remove();
          if (links.get(href) === record) {
            if (existing) links.set(href, existing); else links.delete(href);
          }
          reject(new Error('Start stylesheet failed: ' + href));
        };
      });
      record.ready = ready;
      links.set(href, record);
      link.rel = 'stylesheet';
      link.media = 'not all';
      const styleNonces = new Set([...document.querySelectorAll('style[nonce], link[rel="stylesheet"][nonce]')].map(style => style.nonce).filter(Boolean));
      const nonce = original ? original.nonce : (styleNonces.size === 1 ? [...styleNonces][0] : undefined);
      if (nonce) link.nonce = nonce;
      link.href = href;
      const later = order.slice(order.indexOf(href) + 1);
      const next = [...document.querySelectorAll('link[rel="stylesheet"]')].find(item =>
        later.some(candidate => new URL(candidate, location.href).href === item.href));
      if (original) original.after(link); else if (next) next.before(link); else document.head.append(link);
      return ready;
    }
    function MatchedStyles({ router }) {
      const matches = useRouterState({ router, select: state => state.matches });
      useLayoutEffect(() => {
        const active = new Set(matches.flatMap(match => routes.get(match.routeId) ?? []));
        for (const [href, record] of links) {
          const enabled = active.has(href);
          record.link.media = enabled ? record.media : 'not all';
          if (record.original) {
            if (enabled && record.loaded) { record.original.remove(); record.original = undefined; }
            else record.original.media = enabled ? record.media : 'not all';
          }
        }
      }, [matches]);
      return null;
    }
    hydrateStart().then(router => {
      const options = router.routesById.__root__.options;
      const beforeLoad = options.beforeLoad;
      options.beforeLoad = async context => {
        const hrefs = context.matches.flatMap(match => routes.get(match.routeId) ?? []);
        const [result] = await Promise.all([beforeLoad?.(context), ...hrefs.map(href => load(href, hrefs))]);
        return result;
      };
      hydrateRoot(document, <><MatchedStyles router={router} /><RouterProvider router={router} /></>);
    });
  `;
}
