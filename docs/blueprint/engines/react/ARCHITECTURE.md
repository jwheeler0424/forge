# React Engine: Architecture

## Adapter
`kind: "ui"`, peers `react` and `react-dom` (^19), `react-refresh` (dev), `react-server-dom-parcel` (only for RSC, same version as `react`).

## Compile options per environment

| Environment    | JSX           | Refresh | Conditions     |
| -------------- | ------------- | ------- | -------------- |
| client (dev)   | dev runtime   | on      | `browser`      |
| client (build) | production    | off     | `browser`      |
| ssr            | matching mode | off     | server         |
| rsc            | matching mode | off     | `react-server` |

## Fast Refresh
Oxc inserts registrations; a Forge runtime virtual module connects them to the HMR client. A module is a refresh boundary only if all its runtime exports are components. Route modules use the dialect's allowed export list; non-component changes (loader, action) invalidate data instead of component state. Incompatible hook signatures remount.

## Dependency handling
`react`, `react-dom`, and the JSX runtime are pre-bundled once and deduplicated. A duplicate React in the graph is an error with both chains.

## React Compiler
Opt-in (`react({ compiler: true })`), runs first on original source, application code only, via Oxc.

## Rendering
Implements `UiRenderer`: `renderToReadableStream` for SSR with `bootstrapModules`, nonce, and abort; `prerender` for static output. HTML is never rewritten by marker scanning.

## RSC
Registers client and server references through compiler passes; manifests come from the link step; the adapter configures the Parcel Flight client and server entry points. Server actions are validated by the application; the adapter enforces registry lookup, origin checks, and body limits.
