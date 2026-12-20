---
name: compile-time-honesty
description: Enforces structured compile-time diagnostics with exact source spans for unsupported CSS, Tailwind v4 rules, routes, or non-lowerable TSX. Use when working on packages/style-engine, packages/compiler-ts, or codegen error handling.
---

# Compile-Time Honesty & Diagnostics

## Diagnostic Requirements

1. **No Silent Fallbacks:** Never silently ignore unsupported CSS properties, unresolvable Tailwind v4 `@theme` tokens, invalid route params, or non-lowerable JS expressions.
2. **No Runtime JS VM:** Never emit fallback JS evaluation hooks for the native target. If an expression cannot be statically lowered to Rust, reject it at compile time.
3. **Structured Error Format:** Every compiler warning or error must include:
   - `file`: Relative source file path
   - `line` & `column`: Exact 1-based AST source span
   - `reason`: Clear explanation of why the construct cannot be lowered to GPUI/Taffy or native Rust
   - `suggested_fix`: Concrete actionable alternative (e.g., supported Flexbox/Tailwind utility or typed schema pattern)

## Verification

- Every new lowering rule in `packages/style-engine` or `packages/compiler-ts` must include at least one negative unit test asserting the exact error diagnostic and source span.
