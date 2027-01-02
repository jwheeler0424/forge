# Render Engine: Concept

## Purpose
The framework-neutral model of server rendering: SSR, streaming, prerendering, server components, and server functions.

## Problem
Each full-stack framework re-solves the same build and serving problems: paired client and server outputs, asset injection, streaming with correct status and headers, server-only code isolation, and remote function wiring.

## Principles
- The server contract is the web standard: `(request: Request) => Promise<Response>`.
- UI frameworks render; Forge builds, wires, and serves.
- Client and server artifacts are published as one generation.
- Status and headers are decided before the first byte; the engine makes that point explicit.
- Server function identifiers address code; they never authorize.

## Modes

| Mode            | Output                                  |
| --------------- | --------------------------------------- |
| CSR             | Static files                            |
| SSG / prerender | HTML files from the server handler      |
| SSR buffered    | Complete HTML per request               |
| SSR streaming   | Shell first, boundaries later           |
| RSC             | Flight payload plus HTML                |
| Islands         | Server HTML with partial client entries |

## Non-goals
Writing a renderer or a Flight codec (D-022). Incremental static regeneration in 1.0.
