const forgeRouteStyleOrder = ["/first.css","/route.css"];
const forgeRouteStyles = new Map();
function forgeActivateRouteStylesheet(record) {
  record.link.media = "";
  if (record.existing && record.existing !== record.link) record.existing.remove();
  record.existing = undefined;
}
function forgeLoadStylesheet(href) {
  return forgePrefetchStylesheet(href).then(() => forgeActivateRouteStylesheet(forgeRouteStyles.get(href)));
}
function forgePrefetchStylesheet(href) {
  const previous = forgeRouteStyles.get(href);
  if (previous?.link.isConnected) return previous.ready;
  const url = new URL(href, location.href).href;
  const existing = [...document.querySelectorAll('link[rel="stylesheet"]')].find(link => link.href === url && !link.disabled);
  const link = document.createElement("link");
  const record = { link, existing, count: 0, ready: undefined };
  const ready = new Promise((resolve, reject) => {
    link.addEventListener("load", resolve, { once: true });
    link.addEventListener("error", () => {
      if (forgeRouteStyles.get(href) === record) forgeRouteStyles.delete(href);
      link.remove();
      if (existing) existing.media = "not all";
      reject(new Error("Start stylesheet failed: " + href));
    }, { once: true });
  });
  record.ready = ready;
  forgeRouteStyles.set(href, record);
  link.rel = "stylesheet";
  link.media = "not all";
  if (existing?.nonce) link.nonce = existing.nonce;
  link.href = href;
  const index = forgeRouteStyleOrder.indexOf(href);
  const next = [...document.querySelectorAll('link[rel="stylesheet"]')].find(item => {
    const position = forgeRouteStyleOrder.findIndex(candidate => new URL(candidate, location.href).href === item.href);
    return position > index && index >= 0;
  });
  if (next) next.before(link); else document.head.append(link);
  return ready;
}
function forgeWrapRouteComponent(component, css, createElement, useInsertionEffect) {
  function RouteComponent(props) {
    useInsertionEffect(() => {
      const records = css.map(href => forgeRouteStyles.get(href)).filter(Boolean);
      for (const record of records) { record.count++; forgeActivateRouteStylesheet(record); }
      return () => { for (const record of records) { if (--record.count === 0) record.link.media = "not all"; } };
    }, []);
    return createElement(component, props);
  }
  RouteComponent.preload = () => component.preload?.();
  return RouteComponent;
}
export { forgeLoadStylesheet, forgePrefetchStylesheet, forgeWrapRouteComponent };