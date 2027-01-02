# Solid Engine: Concept

## Purpose
Solid support as a UI adapter (`ui-solid`): its JSX compilation, refresh, and SSR.

## Problem
Solid's JSX compiles to fine-grained DOM operations, not element calls, and differs between DOM, hydratable, and SSR output. Oxc does not provide that transform.

## Principles
- Use the application's `babel-preset-solid` first (D-019); Babel is the app's peer, never Forge's dependency.
- A native Rust transform replaces it only on differential equality.
- Same UI contracts as React and Vue.

## Scope
Client, hydratable, and SSR output, `solid-refresh` HMR, streaming SSR, TanStack Router and Start Solid variants.

## Non-goals
SolidStart in 1.x.
