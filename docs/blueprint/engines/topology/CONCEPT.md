# Topology Engine: Concept

## Purpose

Describe where application units run, how they interact and how their independently built releases are assembled into a coherent application. A modular monolith, services, path-mounted applications, in-page remotes and sandboxed frames are combinations of the same explicit building blocks, not one global mode switch.

## Vocabulary

- **Unit:** an owned frontend or backend capability with declared endpoints and a release contract. A unit is not necessarily a process or package.
- **Placement:** the process, deployment or static origin hosting one or more units. A shared binary is a joint deployment boundary even when its logical units have separate owners.
- **Release:** a published, immutable manifest and artifacts for one independently published unit or deployable group.
- **Topology graph:** units and placements connected by explicit protocol and composition edges, plus ingress ownership. Module imports and task dependencies are separate graphs.
- **Composition revision:** an immutable selection of releases, routing and browser composition for an application. Publishing a unit does not activate it.

## Principles

- Use explicit capability negotiation, ownership and protocol contracts; reject uncertainty that could change dispatch or authorization.
- Choose frontend composition per boundary: path navigation, trusted in-page remote, or sandboxed frame. They differ in lifecycle, isolation, privileges and failure modes.
- Preserve declared observable behavior where a particular contract is proven across placements; do not claim identical timing, failure domains or side effects.
- Publish units independently, then validate and activate an immutable composition. Pin in-flight and browser work to its revision, retain older releases and make rollback a new validated activation.
- Treat executable remotes as trusted page code; defend external boundaries, propagate trace context and describe partial failures.

## Scope and limits

The [specification](./SPEC.md) is a proposed contract and acceptance matrix, not an implementation. Topology does not own the linker, router dialects, task scheduler, hosting service, broker or application authorization rules. It does not automatically convert transports or infer distributed transaction semantics. Module Federation is an option for later qualification, not an adoption decision; the [build concept](../build/CONCEPT.md) excludes it from 1.0. Existing build ownership and the new proposed engine boundary need cross-engine review.

Read [overview](./OVERVIEW.md), [architecture](./ARCHITECTURE.md), [plan](./PLAN.md), and [research](../../research/TOPOLOGY.md).
