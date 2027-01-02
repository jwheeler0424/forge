# Dev Engine: Plan

Spikes S4, S5 in phase 0; core phase 5.

| ID    | Work                                    | Acceptance                                                              |
| ----- | --------------------------------------- | ----------------------------------------------------------------------- |
| DEV-1 | Server, security checks, module serving | Forged `Host` and cross-origin socket rejected                          |
| DEV-2 | Pre-bundling                            | React and a CommonJS library work; cache invalidates on lockfile change |
| DEV-3 | Watcher                                 | Add, edit, delete, rename, atomic save, branch switch on all platforms  |
| DEV-4 | HMR server and client                   | Propagation cases, including cycles and partial accept                  |
| DEV-5 | Overlay and log forwarding              | Injection attempt in an error message renders as text                   |
| DEV-6 | Module runner                           | Spike S4 suite; no memory growth over 1,000 edits with restart ceiling  |
| DEV-7 | Proxy, HTTPS, base                      | Integration tests                                                       |
| DEV-8 | Multi-app under `forge dev`             | One failing app does not stop others                                    |

**Risks:** request waterfalls on very large apps (measure fixture L; bundled mode is the later answer); watcher reliability (hash confirmation, polling fallback).
**Exit gate:** Phase 5 browser suite on Chromium, Firefox, and WebKit.
