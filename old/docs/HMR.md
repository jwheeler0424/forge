# HMR and Restarts

## Pipeline

```text
File change
  -> watcher batch
  -> module graph invalidation
  -> boundary verification
  -> plugin hot update override
  -> singleton reachability classification
  -> hot-swap or restart
```

## WebSocket HMR

The dev server exposes `/_hmr`.

```ts
interface HmrPayload {
  type: "update" | "restart" | "error";
  paths?: string[];
  message?: string;
}
```

## Watch Coalescing

File events are collected for 25 milliseconds before broadcasting one batch.

## Restart Conditions

Restart conservatively for:

- Config/environment/package/bunfig changes
- `forceRestart` matches
- Singleton reachability
- `*.server.*` or server-only boundary changes
- Cross-service wire contract changes

## Hot-Swap Conditions

Hot-swap route/UI/RSC changes only when graph and boundary checks find no singleton reachability.

## Hot-Swap Registry

```ts
const registry = new HotSwapRegistry<Handler>();
registry.activate("route:/", { handler });
const old = registry.acquire("route:/");
registry.release("route:/", old);
```

Old generations remain until every acquired handler is released.

## Boundary Guard

```ts
const guard = new BoundaryGuard({
  clientOnly: ["use client", "*.client.*"],
  serverOnly: ["use server", "*.server.*"],
});

guard.verifyImport("page.client.tsx", "db.server.ts", "use server");
```

Cross-boundary imports throw `BoundaryViolationError`.

## Current Transport Caveat

The dev server uses HTTP/1.1 with WebSockets. It does not claim HTTP/2 WebSocket support in the current implementation.
