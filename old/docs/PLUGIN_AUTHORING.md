# Plugin Authoring

A plugin can expose native `on*` hooks, Vite-compatible hooks, or both.

## Native Plugin

```ts
import type { ForgePlugin } from "@designersimage/forge";

export default {
  name: "example",
  enforce: "pre",
  async detect({ root }) {
    return await Bun.file(`${root}/example.config.ts`).exists();
  },
  boundaries() {
    return {
      clientOnly: ["use client", "*.client.*"],
      serverOnly: ["use server", "*.server.*"],
      restartOnChange: ["*.server.*"],
      hotSwapSafe: ["src/routes/**", "*.tsx"],
    };
  },
  onResolve(args) {
    if (args.id === "virtual:example") {
      return { id: "\0virtual:example" };
    }
    return null;
  },
  onLoad(args) {
    if (args.id === "\0virtual:example") {
      return { code: "export const example = true" };
    }
    return null;
  },
} satisfies ForgePlugin;
```

Import the plugin in your Forge config and add it to `plugins`. For a native topology build, `forge build` runs `onResolve`, `onLoad`, and `onTransform` through Forge's plugin host. A resolved virtual module must have a loader; that loader currently returns JavaScript as a string or `{ code }`. On-disk transforms currently cover JavaScript and TypeScript files, including JSX and TSX. This bridge does not wire dev/HMR, config hooks, or bundle lifecycle hooks into the CLI.

## Vite-Compatible Plugin

```ts
export default {
  name: "vite-example",
  enforce: "normal",
  config(config, env) {
    return { ...config, mode: env.mode };
  },
  resolveId(id) {
    return id === "virtual:example" ? "\0virtual:example" : null;
  },
  load(id) {
    return id === "\0virtual:example" ? "export const example = true" : null;
  },
  transform(code, id) {
    return id.endsWith(".tsx") ? { code } : null;
  },
  handleHotUpdate(ctx) {
    return ctx.file.endsWith(".css") ? "hot-swap" : "restart";
  },
};
```

## Phase Ordering

Plugins execute in:

```text
pre -> normal -> post
```

Within a mixed plugin, native and Vite behavior is normalized in `ForgePluginHost`.

## Native and Vite Hook Mapping

| Vite                 | Forge                  |
| -------------------- | ---------------------- |
| `config`             | `onConfig`             |
| `configResolved`     | `onConfigResolved`     |
| `resolveId`          | `onResolve`            |
| `load`               | `onLoad`               |
| `transform`          | `onTransform`          |
| `configureServer`    | `onDevServer`          |
| `handleHotUpdate`    | `onHotUpdate`          |
| `buildStart`         | `onBuildStart`         |
| `generateBundle`     | `onGenerateBundle`     |
| `writeBundle`        | `onWriteBundle`        |
| `transformIndexHtml` | `onTransformIndexHtml` |

## Boundaries

```ts
boundaries() {
  return {
    clientOnly: ["use client", "*.client.*"],
    serverOnly: ["use server", "*.server.*"],
    restartOnChange: ["*.server.*", "next.config.*"],
    hotSwapSafe: ["src/routes/**"],
  };
}
```

## RSC Plugins

Use `RscPrimitive` for shared directive and Server Action analysis:

```ts
import { RscPrimitive } from "@designersimage/forge";

const rsc = new RscPrimitive();
const analysis = rsc.analyzeSource("app/page.tsx", sourceCode);

console.log(analysis.boundary);
console.log(analysis.serverActions);
console.log(analysis.serverImports);
console.log(analysis.clientImports);
```

## Plugin Validation

Test plugins for:

- Detection in a real project root
- Hook phase ordering
- Resolve/load/transform behavior
- Mixed native/Vite behavior
- Boundary violations
- HMR update/restart action
- Build hooks
- Virtual module output
