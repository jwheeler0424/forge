---
name: gpui-adapter-boundary
description: Enforces pre-1.0 GPUI isolation boundaries and Taffy layout lowering rules across Rust crates. Use whenever writing or modifying code in crates/aetheria-codegen-rust or crates/aetheria-runtime.
---

# GPUI Pre-1.0 Isolation & Lowering Rules

## Architectural Boundary

1. **Strict Containment:** Direct `gpui::*` imports and API calls are strictly forbidden outside `crates/aetheria-runtime`.
2. **Codegen Target:** `crates/aetheria-codegen-rust` must emit code targeting internal adapter traits and wrapper types re-exported by `aetheria-runtime`, never raw upstream GPUI primitives.
3. **State & Invalidation:** Stateful TSX components lower to retained view entities (`Entity<T>`). Every state mutation (`useState` setter or RPC resolution) must explicitly trigger `cx.notify()`.
4. **Virtualization:** Collections with dynamic or large item counts must lower to `uniform_list` / virtualized list primitives rather than unbounded `.map()` element trees.

## Pre-Flight Check

- Search `crates/aetheria-codegen-rust` for any direct `use gpui` statements and refactor them into `crates/aetheria-runtime` adapters before completing the task.
