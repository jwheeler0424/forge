# Forge Plugin Authoring

A Forge plugin can expose native `on*` hooks or Vite-compatible hooks. Mixed plugins are supported.

## Native plugin

```ts
export default {
  name: "example",
  enforce: "pre",
  onResolve(args) {
    if (args.id === "virtual:example") {
      return { id: "\0virtual:example" };
    }
    return null;
  },
  boundaries() {
    return {
      clientOnly: ["use client", "*.client.*"],
      serverOnly: ["use server", "*.server.*"],
    };
  },
};
```

## Vite-compatible plugin

```ts
export default {
  name: "vite-example",
  resolveId(id) {
    return id === "virtual:example" ? "\0virtual:example" : null;
  },
  transform(code, id) {
    return id.endsWith(".tsx") ? code : null;
  },
};
```

The plugin host detects hooks by own property keys and orders plugins `pre`, `normal`, then `post`.
