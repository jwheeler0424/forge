# Dev Engine: Concept

## Purpose
Fast, faithful development: serve any app, apply edits in place, run server code, and explain what happened.

## Principles
- Ready time does not grow with app size.
- The same pipeline as production.
- Never show a broken state silently: keep the last good generation and display the error.
- Prefer the smallest safe action: CSS swap, module update, data refresh, runner invalidation, reload, restart — in that order, with the reason logged.
- Secure by default, including on a local machine.

## Scope
HTTP and WebSocket server, on-demand transforms, dependency pre-bundling, HMR server and client, error overlay, log forwarding, module runner, watch, proxy, HTTPS, restarts, multi-app.

## Non-goals
Bundled dev mode in 1.0. Being a production server.
