# Topology Engine: Overview

**Status:** design proposal; no topology support is verified by these documents.
**Proposed ownership:** topology plan and validation, release selection, composition revision and activation contract.
**Depends on:** [system contracts](../../CONTRACTS.md), [build products](../build/SPEC.md), [routing](../routing/SPEC.md), and explicitly selected adapter and deployment contracts.
**Commands:** none specified; CLI and deployment interface are unresolved.
**Adapters:** ingress/route partition, frontend composition, transport, artifact store and deployment activation; all capabilities and versions require qualification.
**Key decisions:** D-001, D-002, D-013, D-020 and D-023 in the [decision register](../../DECISIONS.md); this proposal does not add or amend a decision.
**Diagnostics:** expected failures use attributed shared `Diagnostic` and `Outcome`; exact codes are not yet chosen.

## Example

An application has `shop` and `admin` frontend releases, an `api` unit and an `orders` worker. Ingress owns `/admin` for the path-mounted admin document and delegates other declared navigation paths to shop. Shop loads a separately released inventory remote into a slot; it embeds an external reporting frame under a restricted policy. API and shop server can share a process using an explicit request/response contract; orders runs separately and consumes explicitly defined queue messages. An HTTP edge may connect another service. A new inventory release is published, a composition owner validates a revision selecting that release alongside unchanged releases, then activates it. Existing pages remain pinned to their old revision.

This example describes desired behavior, not functioning configuration or proven support. The [specification](./SPEC.md) defines requirements and the T8 proof; the [plan](./PLAN.md) makes it a later gate. [Research](../../research/TOPOLOGY.md) distinguishes source observations from assumptions.
