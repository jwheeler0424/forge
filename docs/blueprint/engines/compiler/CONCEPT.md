# Compiler Engine: Concept

## Purpose
Turn authored JavaScript and TypeScript into target code, and extract the facts other engines need.

## Problem
Parsing the same file repeatedly in different tools is slow and produces disagreeing answers. String and regex rewriting of code is unsafe.

## Principles
- Parse once per content and environment; analyze from that AST.
- Use resolved symbols, never identifier text.
- Emit a correct source map or fail.
- Return owned facts; arenas do not escape.
- Never transform what cannot be proved safe.

## Scope
TypeScript stripping, JSX, decorators, lowering, define/inject, React Refresh and Compiler, import/export analysis, `import.meta.env` and `import.meta.glob`, HMR API detection, directive detection (`use client`, `use server`), export pruning per environment, server-reference rewriting primitives, module runner transform, minification, isolated declarations.

## Non-goals
Type checking (D-029). Module resolution (graph). Linking (build). Non-JavaScript component compilers (adapters).
