# Adapter Engine: Concept

## Purpose
Define the capability slots Forge has, and let an implementation fill each one.

## Problem
Without explicit contracts, framework support spreads into the core. The legacy CLI imports TanStack Start, React Refresh, and Flight modules directly.

## Principles
- Core asks for a capability, never for a product.
- A contract is minimal, versioned, and shipped with a conformance kit.
- Detection *suggests*; configuration *decides*. The choice is always printed.
- Adapters declare peers and tested version ranges, and fail clearly outside them.
- An adapter reports its capabilities so unsupported combinations fail before work starts.

## Scope
Contract definitions, registry, detection, selection, peer resolution from the consuming package, capability negotiation, conformance kits, adapter packaging.

## Non-goals
Pipeline hooks (plugin engine). The adapters themselves, each owned by the engine whose contract it implements.
