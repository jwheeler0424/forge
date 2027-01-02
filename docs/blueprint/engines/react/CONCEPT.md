# React Engine: Concept

## Purpose
First-class React 19 support as a UI adapter (`ui-react`): compile, refresh, server render, and server components.

## Principles
- Use Oxc for all source transforms; no Babel.
- Use React's own server renderers and Flight bindings.
- One React instance per environment graph.
- Preserve component state on edit when React says it is safe; otherwise reload and say why.

## Scope
Automatic and classic JSX, Fast Refresh, optional React Compiler, SSR streaming via `react-dom/server`, prerender via `react-dom/static`, RSC with a framework-qualified Flight binding, directive handling, `preact/compat` as a later separate adapter.

## Non-goals
React Native. Maintaining a React or Fizz fork.
