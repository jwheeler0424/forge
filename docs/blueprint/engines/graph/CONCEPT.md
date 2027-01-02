# Graph Engine: Concept

## Purpose
The single source of truth for what modules exist, how they are reached, and what a change affects.

## Problem
Separate graphs for dev, build, CSS, and task hashing drift. Environment mixed into one graph causes leaks and wrong resolutions.

## Principles
- One graph per environment, shared file facts.
- Resolution is explainable: every edge records why it resolved where it did.
- Boundaries are graph rules with full import chains in errors.
- Incremental by content hash, not timestamps.

## Scope
Resolution, crawling, edges, cycles, invalidation, reachability queries, server/client boundaries, duplicate detection, side-effect metadata, watch set, graph export, and package-level tag boundaries.

## Non-goals
Transforming (compiler), chunking (build), task scheduling (tasks).
