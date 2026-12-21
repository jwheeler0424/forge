# React Server Components and Server Actions

Forge provides shared RSC primitives for Next.js, Waku, TanStack Start, and other framework plugins.

## Directives

```tsx
"use client";

import { useState } from "react";

export default function Counter() {
  const [count, setCount] = useState(0);
  return <button onClick={() => setCount((value) => value + 1)}>{count}</button>;
}
```

A client module may use browser APIs and stateful React hooks.

```ts
"use server";

export async function saveMessage(message: string) {
  return { saved: message };
}
```

A server module may run server-only code. Forge's RSC primitive inspects directive placement and extracts exported Server Actions.

## Next.js Example

Server Component:

```tsx
import Counter from "../components/counter";
import { getServerMessage } from "./server-actions";

export default async function Page() {
  const message = await getServerMessage();
  return (
    <main>
      <h1>Next.js RSC + Forge</h1>
      <p>{message}</p>
      <Counter />
    </main>
  );
}
```

Client Component:

```tsx
"use client";

import { useState } from "react";

export default function Counter() {
  const [count, setCount] = useState(0);
  return <button onClick={() => setCount((value) => value + 1)}>Count: {count}</button>;
}
```

Server Actions:

```ts
"use server";

export async function getServerMessage() {
  return "Server Component data";
}

export async function saveMessage(message: string) {
  return { saved: message };
}
```

API Route:

```ts
export async function GET() {
  return Response.json({ framework: "nextjs", runtime: "forge" });
}
```

## RSC Primitive

```ts
import { RscPrimitive } from "@designersimage/forge";

const rsc = new RscPrimitive();

rsc.verifyDirective("app/page.tsx", '"use client"');
rsc.verifyDirective("app/action.ts", '"use server"');
rsc.extractServerActions(sourceCode);
rsc.analyzeSource("app/page.tsx", sourceCode);
```

`analyzeSource()` returns:

```ts
{
  boundary: "client" | "server" | "shared";
  serverActions: string[];
  serverImports: string[];
  clientImports: string[];
}
```

## Streaming Flight Records

```ts
for await (const chunk of rsc.streamFlight({
  type: "component",
  id: "Page",
})) {
  process.stdout.write(chunk);
}
```

The current primitive splits serialized flight records into chunks. It is a foundation for framework-specific React 19 flight serialization rather than a complete React Flight runtime implementation.

## Boundary Rules

`use client` modules can use browser/client state, but should not import server-only modules.

`use server` modules may contain server actions and database/server access.

Filename conventions:

- `*.client.*` is client-only
- `*.server.*` is server-only
- Shared modules must not import exclusive server or client modules

## Framework Responsibilities

Framework plugins still own framework-specific routing and runtime behavior:

| Framework      | RSC responsibility                                          |
| -------------- | ----------------------------------------------------------- |
| Next.js        | App Router, RSC, Server Actions, route handlers, middleware |
| Waku           | RSC entries, client/server split, flight streaming          |
| TanStack Start | Server Functions and SSR streaming                          |
| SolidStart     | Server islands/functions; no React RSC compatibility        |
| React Router   | Framework server loaders/actions, not React RSC             |
| Waku           | RSC entries and directive boundaries                        |

## Current Boundary

Forge's RSC support includes directive analysis, action extraction, import classification, flight chunk primitives, and framework boundary declarations. A complete React Flight runtime, streaming renderer, and framework Server Action protocol are release work requiring framework-specific end-to-end fixtures and runtime adapters.
