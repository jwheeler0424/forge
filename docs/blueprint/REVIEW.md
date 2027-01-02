# Pre-Implementation Review

Status: review packet, not an implementation approval or a claim that parity has been achieved. Review [CONCEPT](./CONCEPT.md), [ARCHITECTURE](./ARCHITECTURE.md), [DECISIONS](./DECISIONS.md), [CONTRACTS](./CONTRACTS.md), and the [engine specifications](./README.md#engines) together.

## Direction To Confirm

Forge is not rebuilding Vite or Turborepo replicas. Review choices against Forge's integrated workflows, language/framework correctness and evidence, using upstream systems as inspirations and named comparison baselines. Intentional native differences need rationale and migration impact, not removal of selected required capabilities. [IMPLEMENTATION_PLAN.md](../../IMPLEMENTATION_PLAN.md) is the sole progress ledger.

1. Forge owns its Rust/Oxc compiler integration, linker, development/build engines and native extension contracts; Bun is the primary server runtime. Vite plugin compatibility is deferred until the initial framework milestone.
2. `old/` remains frozen, is used only as research and selective test evidence, and is not repaired or removed in this work.
3. Qualify TanStack Router and React Router independently first, then Hono and Express, then framework-specific SSR and RSC. A generic routing graph does not replace framework dispatch.
4. Forge owns the lossless CSS tree, graph and cascade. Lightning CSS `1.0.0-alpha.72` is the proposed semantic backend, subject to S3 qualification, license review and dependency approval; the application supplies Dart Sass. Do not equate its normalized AST with a lossless editor tree.
5. [Topology](./engines/topology/SPEC.md) explicitly models mixed placements, independently released frontend/backend units and activation; individual transports and composition mechanisms require their own qualification.

## Contract Review

| Area                  | Review question and evidence required                                                                                                                           |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared identities     | Are session-qualified generations, immutable snapshots, source-map states, diagnostics and capability versions sufficient for each consumer?                    |
| Plugins and adapters  | Can two independently authored adapters express their complete plans without private imports, hidden I/O or Vite-specific hooks?                                |
| Graph and linker      | Can captured script, CSS and asset inputs reproduce ESM/CJS behavior without live reads, and can output provenance and maps be validated?                       |
| Publication and dev   | Are pointer compare-and-publish, cancellation ordering, request leases, old-client asset retention and platform-specific failure behavior implementable?        |
| Routing and rendering | Are static candidates kept separate from runtime dispatch, and are streaming, reference manifests, middleware and authorization owned by the correct framework? |
| CSS                   | Are ordered import occurrences, layers, targets, custom at-rules, error recovery, CSS Modules and missing maps preserved or diagnosed?                          |
| Tasks and cache       | Are unknown inputs excluded from cache reads and writes, restore ownership and recovery explicit, and arbitrary task side effects acknowledged?                 |
| Quality               | Are test discovery, unsupported environments, affected-test uncertainty and skipped checks visible rather than reported as passing?                             |
| Topology              | Are release ownership, transport semantics, independent activation, rollback and client retention specified without implying interchangeable execution?         |
| Measurement           | Does the [benchmark protocol](./engines/quality/BENCHMARKS.md) compare correctness, end-to-end UX, build output and resource costs on documented fixtures?      |

## Evidence Still Required

- The [Vite](./research/VITE.md) and [Turborepo](./research/TURBOREPO.md) studies now cite pinned implementation paths and representative tests, but are targeted source reviews, not exhaustive readings of both repositories or their dependencies. Remaining inspection scope is listed in each study. No upstream conformance suite has been run for this packet.
- The TypeScript snippets in the shared and engine specs were syntax-parsed; cross-file type resolution, runtime behavior and native ABI compatibility have not been verified. Convert the reviewed contracts into a single typechecked contract suite before declaring interfaces stable.
- S1-S5 in the [program plan](./PLAN.md#phase-0-spikes) remain unperformed. In particular, demonstrate addon transport, Forge linker semantics, Lightning CSS maps/order/recovery, module-runner semantics and React Refresh using pinned fixtures.
- Review Lightning CSS's MPL-2.0 obligations and resolved transitive licenses, feature set, binary impact and supported platforms before adding it. A failed S3 blocks the backend choice; it does not authorize an automatic substitute.
- Pin and test actual React, React Router, TanStack, Bun and Flight version tuples. Record route-generator, browser, SSR, production and platform results separately.
- Validate handle-bound filesystem operations, output-lock recovery and generation-pointer publication on every supported OS. Review exact retention periods, readiness probe deadlines and unknown-coverage release policy before stabilizing their interfaces.
- Use the [research agenda](./research/RESEARCH-AGENDA.md) to prioritize unanswered source and implementation questions, and the [capability map](./CAPABILITY-MAP.md) to connect every required parity row and topology fixture to its owner and evidence status.

## Engineering Review, 2027-01-01

Independent lifecycle, performance and sequencing reviews found concrete integration gaps. The following design corrections are now documented; executable qualification is still pending. Progress remains solely in the root ledger.

| Risk addressed                                                          | Engineering requirement                                                                                                                    | Earliest proof / remaining decision                                                                       |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Source IDs and native reference provenance lacked a carrier             | System source registry; compiler serializable occurrence relocation with retained/duplicated/removed accounting                            | P01-03a and P02-08; finalize registry/handle encodings through actual transport vectors                   |
| Shared generation labels could conceal different captures               | Build source catalogue and bounded discovery rounds; one published snapshot set per generation; lazy clients name their source publication | P02-08 and G05; qualify consistency, SCC URLs and old-client transition behavior                          |
| Per-engine scheduling and retention could multiply resource use         | System item/byte admission, resident reservations, bounded backlogs, pin/GC coordination and copy/lifetime accounting                      | P01-05 and G05; qualify fairness, limits and platform cleanup without new unapproved config               |
| Phase-local exits depended on later production/SSR/topology work        | Separate phase-local and final engine gates; explicit task/build join; early minimal plugin bridge and application quality slices          | G02/G03/G05/G06/G08; no later acceptance obligation is dropped                                            |
| Performance problems could surface only at release                      | Stage work counts and correctness-qualified milestone measurements from G01 onward                                                         | Benchmark baseline/noise review; no peak-performance or numeric-threshold claim before evidence           |
| Flight and topology provider decisions could invalidate built contracts | Early binding/reference feasibility and mandatory scope/provider review before dependent manifests/activation                              | P00-07 and TP-01; exact peer tuples, storage/CAS/ingress primitive and initial release scope remain gated |

Read the [cross-engine engineering contract](./ARCHITECTURE.md#13-cross-engine-engineering-contract) and [milestone evidence obligations](./engines/quality/BENCHMARKS.md#milestone-evidence-obligations) with the ledger's pre-split foundational children. Freeze only boundaries proven by the early vertical fixture. Further prose cannot establish ABI safety, browser identity, filesystem atomicity or performance; those are explicit experiments with recorded failures and unsupported cases.

## Review Outcome

The reviewer may approve the architecture for Phase 0 experiments, request specific revisions, or defer individual capabilities. Implementation begins only after the relevant specification and its acceptance gates have been reviewed; successful research or a syntax check is not a substitute for an executable conformance result.