# Quality Engine: Architecture

## Commands

| Command        | Runs                    | Forge adds                                                                                                                                                 |
| -------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `forge test`   | `bun test`              | Preload registering Forge resolve and transform as a Bun plugin; env mode; CSS module stubs that keep real class names; `--affected` from the module graph |
| `forge lint`   | `bun lint --no-script`  | Workspace fan-out, caching                                                                                                                                 |
| `forge fmt`    | `bun fmt --no-script`   | `--check` in CI                                                                                                                                            |
| `forge check`  | `bun check --no-script` | Generates route, CSS module, and asset types first                                                                                                         |
| `forge verify` | all of the above        | Boundary, route, and CSS validation; one report                                                                                                            |

`--no-script` prevents a same-named package script from shadowing the Bun command.

## Task integration
Each command is a built-in task with correct default inputs, so results cache and filter like any task. Failed results are not cached.

## Browser tests
`forge test --browser` starts the dev or preview server, waits for readiness, and runs the project's chosen runner; `Bun.WebView` covers Forge's own smoke needs. Playwright, if used, is the application's dependency.

## Types
Generated declarations live in `.forge/types` and are referenced from a generated `tsconfig` fragment the user extends. Forge does not rewrite the user's `tsconfig.json`.
