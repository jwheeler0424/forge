# Tasks Engine: Plan

Program phase 4.

Detailed work inventory only; [IMPLEMENTATION_PLAN.md](../../../../IMPLEMENTATION_PLAN.md) owns progress and sequencing, including Phase 11 migration. Forge owns task and selector semantics; Turborepo comparisons test explicitly adopted behavior and document intentional differences rather than requiring a replica.

| ID     | Work                                           | Acceptance                                                                                                     |
| ------ | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| TSK-1  | Workspace and lockfile parsing                 | Matches Bun's resolution on varied workspaces                                                                  |
| TSK-2  | Task planning                                  | Forge contract fixtures; compare adopted graph cases with pinned Turborepo and explain intentional differences |
| TSK-3  | Hashing and golden vectors                     | Identical hashes across platforms for portable tasks                                                           |
| TSK-4  | Scheduler, logs, signals, persistent readiness | Finite and resident limits, progress or diagnostic, cleanup and deterministic summaries                        |
| TSK-5  | Local cache                                    | Binary, executable bit, and symlink round trips                                                                |
| TSK-6  | Restore hardening                              | Traversal, absolute, junction, zip-bomb cases rejected                                                         |
| TSK-7  | Remote cache and signing                       | Works against an open-source v8 server; tampered artifact is a miss                                            |
| TSK-8  | Env modes                                      | Undeclared variable invisible in strict mode                                                                   |
| TSK-9  | Filters, affected, watch                       | Syntax table tests; queued edits, output provenance and loop prevention                                        |
| TSK-10 | Prune and `turbo.json` import                  | Pruned repo installs frozen and builds                                                                         |
| TSK-11 | Versioned build input reports and env reads    | Complete observed inputs affect keys; unknown evidence disables reads and writes                               |

TSK-11 requires fresh pre-lookup evidence bound to script provenance, all relevant immutable graph snapshots and the task's actual execution view; a prior or post-run report alone cannot authorize caching. Unknown plugins, dynamic inputs and external processes stay uncached unless a complete and stable input contract is established. Static environment warnings are advisory. JIT and dependency-output reports are captured after prerequisite completion.

**Risk:** nondeterministic or opaque tasks poisoning caches. Mitigation: conservative cache bypass; `--verify` runs twice and diffs outputs as a diagnostic, not proof of determinism or complete inputs.
**Exit gate:** selected U01-U15 native and explicitly promised compatibility cases, plus report, scheduling and watch acceptance in the [specification](SPEC.md) and [integration study](../../research/GRAPH-INTEGRATION.md). U16 migration is Phase 11; real controlled-build integration additionally requires Phase 6. This is capability qualification, not Turborepo CLI or cache-format replication.
