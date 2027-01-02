# React Engine: Plan

Spike S5 in phase 0; SPA in phase 7; SSR in phase 9; RSC in phase 10.

| ID    | Work                        | Acceptance                                                                              |
| ----- | --------------------------- | --------------------------------------------------------------------------------------- |
| RCT-1 | JSX per environment, dedupe | One React instance; dev/prod runtime correct                                            |
| RCT-2 | Refresh runtime             | Browser: state kept for compatible edits, remount for hook changes, reload reason shown |
| RCT-3 | Route module boundaries     | Loader edit refreshes data and keeps state                                              |
| RCT-4 | Compiler option             | Behavior identical with it on and off in the corpus                                     |
| RCT-5 | `UiRenderer`                | Render engine conformance                                                               |
| RCT-6 | RSC integration             | Render engine RND-8                                                                     |

**Risk:** version coupling between React and Flight bindings. Mitigation: exact peer pairing check.
**Exit gate:** adapter conformance on the minimum and latest supported React.
