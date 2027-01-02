# Tasks Engine: Plan

Program phase 4.

| ID     | Work                                           | Acceptance                                                          |
| ------ | ---------------------------------------------- | ------------------------------------------------------------------- |
| TSK-1  | Workspace and lockfile parsing                 | Matches Bun's resolution on varied workspaces                       |
| TSK-2  | Task planning                                  | Differential with Turborepo `--dry=json` graphs                     |
| TSK-3  | Hashing and golden vectors                     | Identical hashes across platforms for portable tasks                |
| TSK-4  | Scheduler, logs, signals, persistent readiness | No orphans; deterministic summaries                                 |
| TSK-5  | Local cache                                    | Binary, executable bit, and symlink round trips                     |
| TSK-6  | Restore hardening                              | Traversal, absolute, junction, zip-bomb cases rejected              |
| TSK-7  | Remote cache and signing                       | Works against an open-source v8 server; tampered artifact is a miss |
| TSK-8  | Env modes                                      | Undeclared variable invisible in strict mode                        |
| TSK-9  | Filters, affected, watch                       | Syntax table tests                                                  |
| TSK-10 | Prune and `turbo.json` import                  | Pruned repo installs frozen and builds                              |
| TSK-11 | Build-reported inputs and env reads            | Under-declared input is covered automatically                       |

**Risk:** nondeterministic tasks poisoning caches. Mitigation: `--verify` mode that runs twice and diffs outputs.
**Exit gate:** Turborepo matrix **R** rows.
