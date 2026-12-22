# Configuration Reference

## Precedence

Highest to lowest:

1. `--config <path>`
2. Root `forge.config.*`
3. `.config/forge.*`
4. Per-workspace config

Workspace overrides are merged onto the root configuration.

## Supported Formats

| Format        | Behavior                  |
| ------------- | ------------------------- |
| `.ts`, `.mts` | Bun dynamic import        |
| `.js`, `.mjs` | Bun dynamic import        |
| `.json`       | Native JSON               |
| `.jsonc`      | Comments, trailing commas |
| `.toml`       | Bun TOML parser           |

## `ForgeConfig`

```ts
interface ForgeConfig {
  root?: string;
  mode?: "development" | "production";
  envPrefix?: string[];
  plugins?: unknown[];
  hotSwap?: Partial<HotSwapPolicy>;
  topology?: TopologyConfig;
  frameworkScripts?: Partial<Record<"dev" | "build" | "start", string>>;
  tasks?: Record<string, WorkspaceTaskConfig>;
  server?: {
    html?: string;
    entry?: string;
    host?: string;
    port?: number;
    http2?: boolean;
    tls?: { cert: string; key: string };
  };
  cache?: {
    enabled?: boolean;
    dir?: string;
  };
}
```

Unknown extension keys are allowed, but known fields are validated.

## Server

```ts
server: {
  entry: "src/server.ts",
  host: "127.0.0.1",
  port: 3000,
  http2: false,
}
```

The current development server uses HTTP/1.1 and WebSocket HMR. Configure `http2` only for future/explicit topology-adapter integration, not as a current guarantee of HTTP/2 dev WebSockets.

`entry` resolves from the project directory and must default-export either a request handler or an object with a `fetch(request)` method. The module must not start its own server. This serves native Bun applications; it does not compile framework source or hot-reload the entry.

For a browser-only app, set `server.html` to its HTML entry instead of `server.entry`. `forge dev` serves plugin-built output from memory and emits rebuild results on `/_hmr`. `forge build` writes browser output to `dist/`. Automatic browser refresh and paired browser/server builds are not wired up yet.

## React Compiler

Set `reactCompiler: true` in your Forge config to opt into Oxc's [experimental React Compiler](https://oxc.rs/docs/guide/usage/transformer/react-compiler.html) for React 19. Install `oxc-transform-react` as a development dependency in the app. Forge does not install it or require it when the option is omitted or `false`.

```ts
export default {
  reactCompiler: true,
  server: { html: "index.html" },
};
```

Forge compiles application JS, JSX, TS, and TSX before JSX lowering in native browser and monolith builds, and in both browser and SSR bundles for native TanStack Start. It does not transform dependency source, generated server-function modules, or plugin-loaded virtual modules. Microservices builds, delegated framework scripts, and direct, unbundled `server.entry` development use their existing pipeline instead.

## TanStack Start Route Stylesheets

With `tanstackStartPlugin`, map a generated lazy route ID to a standalone stylesheet in `forge.config.ts`:

```ts
tanstackStart: {
  routeStylesheets: {
    "/reports": "src/routes/reports.css",
  },
},
```

Do not import that file from application code. Forge publishes one hashed CSS asset for it, includes it in the matched route's SSR manifest, and waits for it when loading the route in the browser. The browser keeps the stylesheet after loading it, so scope selectors to the route's markup.

This option accepts one distinct, dependency-free CSS file under `src/` per generated lazy route. Keep stylesheets with imports, emitted asset dependencies, or shared ownership on the ordinary CSS import path. Forge leaves those imports unchanged and rejects an owned file that's also in the browser graph.

For native React Start production builds, `tanstackStart: { lazyRouteCss: true }` opts ordinary CSS imports into matched-route delivery. Use the default Start entries and router `HeadContent`, one shell stylesheet imported by the root route, and at least two top-level lazy routes that each directly import the same shared stylesheet followed by their own distinct stylesheet. Route styles must be intended to apply only while that route is matched; do not rely on their global effects on other pages or on their ordering relative to manually injected stylesheets.

Forge publishes the original standalone Bun bytes only when it can prove the source ownership and stylesheet order against Bun's full output. Unsupported graphs, including CSS dependencies or URL assets, keep ordinary CSS. Flight and `routeStylesheets` take precedence over this opt-in. Use a clean build directory when changing an opted-in CSS graph; Forge leaves existing output alone and declines the split if it finds stale CSS files.

Ordinary native React Start also supports importing `.module.css` class maps in SSR and browser code. Use the same import for both; the [CSS Modules fixture](../examples/tanstack-start/native-css-modules.test.ts) checks matching scoped classes through hydration. CSS Modules stay on the ordinary import path rather than entering the `lazyRouteCss` split.

## TanStack Start Dev Updates

CSS HMR needs no separate option. In ordinary native Start (including explicitly owned `routeStylesheets`) and in Flight, a CSS-only edit can swap a single emitted stylesheet without reloading the document when Forge verifies that executable behavior and other assets are unchanged. Forge uses Bun's CSS parser, not a separate strict validator: Bun may recover some malformed CSS, while a parser error retains the last good generation. Multiple changed stylesheets, changed CSS Module class exports, and other successful rebuilds that do not qualify for an in-place update fall back to a document reload.

Ordinary native React Start dev can also use React Refresh when the app declares and has installed exactly `react-refresh@0.18.0`. There is no separate Forge flag. This requires the default client entry, with `reactCompiler` off and Flight disabled. The supported boundary is a loaded, isolated `.tsx` leaf under `src/` outside `src/routes/`, with one named component export and no imports other than static imports from `react`. An eligible edit with a compatible hook signature preserves state; incompatible or unverified edits reload on a successful build. Flight does not support React Fast Refresh.

## TanStack Start Flight Forms

With opt-in React Start Flight and the default Start entries, explicitly map a document path to an app-relative `"use server"` action export:

```ts
tanstackStart: {
  flight: {
    entry: "src/flight-provider.tsx",
    nativeForms: {
      "/native-form": "src/native-form-action.ts#increment",
    },
  },
},
```

`nativeForms` is optional and matches exact document paths, not route patterns. The supported React `useActionState` form submits to its mapped document path, including before hydration. The action receives the previous scalar state and `FormData` and returns scalar state (`null`, boolean, string, or finite number). The endpoint accepts same-origin multipart POSTs with text fields only and caps the body at 64 KiB. Forge dispatches the mapped action before the loader and delegates `formState` decoding, rendering, and hydration to React. This does not enable form-state restoration on unregistered paths or for ordinary Start RPC.

## Framework Scripts

```json
{
  "frameworkScripts": {
    "dev": "app:dev",
    "build": "app:build",
    "start": "app:start"
  }
}
```

Each value names an existing script in the app's `package.json`. With that mapping, Forge runs the script from the app directory, forwards command arguments, and returns its exit code. Keep the framework's compiler and configuration in place, and do not point the scripts back to Forge. Map `start` only if the framework provides a standalone start command. See the [framework compatibility matrix](./FRAMEWORK_PARITY.md).

## Hot Swap

```ts
hotSwap: {
  inferFromGraph: true,
  forceRestart: ["src/db/**", "forge.config.ts"],
  forceHotSwap: ["src/routes/**"],
  singletonPatterns: ["pool", "db", "client", "server"],
}
```

Restart is conservative. Config, package, environment, Bunfig, singleton reachability, and cross-service contract changes should restart rather than hot-swap.

## Tasks

```ts
tasks: {
  build: {
    dependsOn: ["^build"],
    inputs: ["src/**", "package.json"],
    outputs: ["dist/**"],
    cache: true,
    persistent: false,
  },
}
```

## Topology

```ts
topology: {
  mode: "monolith",
  artifact: "bundle",
  services: {
    api: {
      workspace: "apps/api",
      entry: "src/index.ts",
      port: 4000,
      transport: "in-process",
      artifact: "bundle",
    },
  },
}
```

## Cache

```ts
cache: {
  enabled: true,
  dir: ".forge/cache",
}
```

Cache keys include task name, sorted input content hashes, environment values, and Bun version.

## Schema Errors

Errors include file and key context:

```text
forge.config.json: server.port: expected a non-negative integer
```
