# P00-01a Toolchain Availability

This is an isolated evaluation slice, not a production dependency or completion
of the canonical P00-01a ledger entry. It uses only Bun and built-in APIs.

From the repository root in Windows Git Bash:

```bash
bun --no-env-file --config=./conformance/preflight/bunfig.toml ./conformance/preflight/preflight.ts
bun test --no-env-file --config=./conformance/preflight/bunfig.toml ./conformance/preflight/preflight.test.ts
```

The runner writes a JSON report to stdout. Exit 1 means a required probe failed;
exit 0 means only the required availability probes passed, not that all blockers
are resolved or that the platform is qualified. No root scripts are invoked.
The explicit config disables preloads; `--no-env-file` prevents dotenv loading.

## Contract

`schemaVersion: 1` has deterministic field and probe ordering, no timestamps,
durations, absolute executable paths, raw command output or environment dumps.
`requirements` contains the known D-006/D-007 requirements, separately from each
probe's validated `observed` fields. `blockers` includes every non-available
probe, with its required/optional classification. States are `available`,
`unavailable`, `timeout`, `error`, and `unknown` (not safely established).

Required probes:

- Bun `--version`: stable release at least 1.5.0.
- Rust `--version --verbose`: stable release at least 1.98.0; Windows host must
  be `x86_64-pc-windows-msvc`.
- Cargo `--version`: at least 1.98.0, the Rust baseline used for this slice.
- Rustup `show active-toolchain`: on Windows, the active toolchain must be
  `stable-x86_64-pc-windows-msvc`, not merely an installed candidate.
- Windows only: Rustup `target list --installed` must include the MSVC target.
- Bun `check`, `lint`, and `fmt` with `--no-script --help`: require command-specific
  usage and advertised `--no-script` support. Generic successful help is failure.
  These are CLI-recognition probes, not operational correctness tests. No
  `bun --check <file>` invocation is used or claimed as typechecking.

Commands execute as argument arrays with closed stdin, no shell, a 2000 ms
deadline and a combined 16 KiB output limit. They run in fresh OS temporary
directories which are removed afterward. Child Bun commands use the running
Bun binary and an explicit generated config with no preloads or dotenv loading;
reported command arrays omit those temporary isolation flags. Other commands
are resolved with `Bun.which`; shell wrappers are never executed. The child
environment contains only required path/home/temp locations and fixed offline,
noninteractive settings. Rustup auto-install is disabled and Cargo is offline.
There are no install, download, network, build, project script, browser launch,
privileged, crate-resolution or project-configuration commands.

`collectReport({ execute, platform, discover })` accepts injected execution and
optional executable discovery for deterministic tests. Importing the module
does not spawn processes. `executeCommand` is the real executor; its command
inputs are trusted evaluation inputs, not a public untrusted-command API.

## Remaining Blockers

These are deliberately optional for the process exit policy, but still listed
as blockers for the consuming spikes:

- The exact Rust pin has not been selected. Passing MSRV is not proof of an exact
  project pin; no existing project toolchain file is imported or executed.
- Oxc must start at exactly 0.165.1. No installed crate version is established.
  D-009 authorizes candidates, not installation; this slice adds no dependencies.
- TypeScript 7.1 via `bun check` is not established by command help or Bun version.
  Optional `tsc` PATH discovery reports a boolean only; no wrapper is executed.
- Native compiler/linker usability remains unknown until S1 compilation. MSVC
  tools may live outside PATH; their absence there is not a platform rejection.
- Optional Playwright/agent-browser PATH discovery does not prove an installed
  browser. Executables outside PATH, browser caches, Bun WebView usability and
  actual browser launch remain unknown, not unsupported.

No native artifact, exact Oxc pin, TypeScript engine version, browser runtime or
Rust edition compilation is qualified here. Direct child termination is tested;
this slice is not a sandbox or a general process-tree supervisor. Tool output
is treated as data and reduced to allowlisted observations, never printed raw.