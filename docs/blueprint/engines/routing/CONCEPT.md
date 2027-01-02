# Routing Engine: Concept

## Purpose
One engine that understands routes for SPAs, APIs, and full-stack apps: discover, model, validate, match, type, split, and generate.

## Problem
Every router ships its own discovery, generator, and build plugin. The knowledge is valuable to the whole toolchain (splitting, preloading, SSR entries, CSS, types, API docs) but is locked inside each.

## Central insight
Routers agree on **structure** (a tree of patterns with attached behaviors) and disagree on **semantics** (syntax, precedence, execution). The core models structure; a **dialect** supplies semantics. Forge never makes Express behave like TanStack.

## Route sources

| Source                  | Examples                                          | Analysis                                            |
| ----------------------- | ------------------------------------------------- | --------------------------------------------------- |
| File conventions        | TanStack file routes, React Router `fs-routes`    | Directory scan                                      |
| Config modules          | React Router `routes.ts`, TanStack virtual routes | Evaluate in a child process                         |
| Code trees              | `createRoute`, `createBrowserRouter`              | Static analysis                                     |
| Imperative registration | Express, Hono                                     | Static analysis plus optional runtime introspection |

## Capabilities
Discovery, route IR, conflict and reachability validation, matching with explanation, middleware and loader chain composition, link and param types, code splitting plan, preload plan, server entry plan, route tables for deploy targets, OpenAPI-shaped export.

## Non-goals
Replacing router runtimes in the application. Inventing routing syntax. Claiming completeness for routes computed at runtime: these are reported as **opaque**, with location.
