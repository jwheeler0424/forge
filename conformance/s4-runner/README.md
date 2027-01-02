# S4 Native-Import / Process-Restart Precursor

Isolated Phase 0 P00-05 evidence only. This is not a production module runner,
does not qualify P00-05 or G00, and does not change the canonical ledger.
Reviewed inputs: ledger P00-05, dev SPEC runtime/update contract, dev PLAN DEV-6,
D-014, test-driven-development, and Bun's shipped child-process documentation.

## Run

From the repository root, with the existing Bun executable and no installation:

```sh
bun test --no-env-file --config=./conformance/s4-runner/bunfig.toml ./conformance/s4-runner/runner.test.ts
```

Strict scoped checker (static only; does not execute the child or package scripts):

```sh
cd conformance/s4-runner
bun check --no-script --strict --noUncheckedIndexedAccess --noEmit ./harness.ts ./runner.test.ts ./child.ts
```

The dedicated config has runtime/test `preload = []` and disables automatic
installation. Each child uses the same config, `--no-env-file`, `--no-install`,
an argument array and this directory as cwd. Stdin is ignored; JSON IPC carries
requests and signals. No environment files or schemas are read or written by
the harness. `--no-env-file` disables Bun's automatic dotenv loading; it does
not scrub variables already inherited from the invoking shell.

## Files and Contract

- `runner.test.ts`: 19 focused cases with 10-second per-test deadlines and
  after-test cleanup/PID checks, including cleanup when assertions fail.
- `harness.ts`: direct child supervision, baseline observation, preparation,
  atomic active-child switch, pinned requests, drain and idempotent close.
- `child.ts`: actual Bun `import()` of immutable ESM; baseline mode observes
  then exits, runner mode handles requests over IPC. No ESM emulation,
  transforms, import rewriting, `Bun.build`, or `Bun.ModuleGraph`.
- `fixtures/`: small checked-in ESM graphs and failure controls. Replacement
  selects another immutable fixture, or restarts the identical fixture; it
  never rewrites an imported file or adds cache-busting query parameters.
- `bunfig.toml`: isolated runtime and test configuration.

Native baseline and fresh runner observations are compared against each other
and explicit expected values for cycles, live bindings, concurrent duplicate
imports/singleton evaluation, independent static TLA, and local/builtin imports.
The TLA siblings each emit an arrival signal and await one shared two-party
barrier. Neither completes unless both have started. A deliberately sequential
dynamic-import control emits only the first signal and cannot cross that
barrier; the test closes it explicitly. This detects sequentialization by
dependency/signaling behavior, not a timing threshold.

Preparation failure or cancellation leaves last-good serving. A successful
switch routes new requests to the fresh child while existing held requests
remain on their original child. Retired children close after the last request,
or abort at the drain deadline. Close starts cleanup of all retained and
preparing children independently. An isolated synchronous import-block control
proves forced termination, rather than relying only on cooperative IPC close.

Children have a 4-second hard lifetime limit, a default 500ms retired-request
drain limit, and a 150ms graceful-close escalation to SIGKILL. These are bounded
shutdown timers, not sleeps or polling. Output is drained concurrently without
retaining stdout/stderr text; each stream is capped at 8,192 bytes (1,024 in
the noisy-output test), with at most the crossing read chunk counted beyond
the cap. IPC messages are limited to 8,192 serialized characters, signal
history is bounded, and admission is limited to 16 outstanding requests and
64 total children per harness. Trusted fixtures spawn no descendants. This
is not a sandbox or a qualified arbitrary process-tree supervisor.

## Observed Evidence

2027-01-01, source HEAD `7f6dc634c17d571c402c03ade949cde8b3cebb5a` plus
untracked scoped files, Bun 1.5.0 revision
`9749a871ac9f4fec0bc51eea60116890314e5e37`, Windows `win32/x64`:

- Initial test-first RED: 0 pass / 1 fail, missing harness. It used the
  existing preflight config read-only because this dedicated config did not
  yet exist; all subsequent commands used the dedicated S4 config.
- Expanded fixture RED: 2 pass / 12 fail; 20 children awaited and PIDs absent.
- Expanded GREEN: 14 pass / 0 fail; 29 children awaited and PIDs absent.
- Tightened lifecycle RED: 0 pass / 2 fail (13 filtered); focused GREEN:
  2 pass / 0 fail, 4 children awaited and PIDs absent.
- Complete GREEN: 15 pass / 0 fail, 150 assertions; 30 child exits awaited,
  30 PIDs absent with `process.kill(pid, 0)` reporting `ESRCH`, zero retained
  direct children. The synchronous-block child recorded force-kill escalation.

Cleanup evidence requires both awaiting `Bun.Subprocess.exited`/output drains
and OS PID absence after every case. It does not treat `proc.killed` as proof
of termination. No root, ledger, preflight, other-agent, or `old/` files were
changed; no dependencies, installs, environment changes, commits or branches.

### Signal Waiter Regression

2027-01-01, same Windows/Bun tuple as above. From `conformance/s4-runner`:

```sh
bun test --no-env-file --config=./bunfig.toml ./runner.test.ts -t 'signal regression'
bun test --no-env-file --config=./bunfig.toml ./runner.test.ts
```

- Test-first focused RED: 0 pass / 4 fail, 15 filtered, 20 assertions, exit 1;
  4 children awaited and 4 PIDs absent (`ESRCH`), zero retained children.
- Focused GREEN: 4 pass / 0 fail, 15 filtered, 22 assertions, exit 0;
  4 children awaited and 4 PIDs absent, zero retained children.
- Complete GREEN: 19 pass / 0 fail, 172 assertions, exit 0;
  34 children awaited and 34 PIDs absent, zero retained children.
- Strict scoped checker above: no type errors in 3 files, exit 0.

Real-child regressions cover concurrent callers observing one native event,
close rejecting both concurrent missing-event waits, and late registration
after native exit or terminal preparation failure. One-second promise bounds
make RED fail without hanging and are cleared in `finally`; timeout errors
cannot satisfy the expected child-exit or fixture-failure assertions. Existing
after-test cleanup/PID assertions run on failures as well as successes.
Same-event callers now share a waiter. Terminal registration checks failure
and recorded/native exit codes, not `reaped`, which waits for stream draining.

## Outstanding Gates and Limitations

The exact ledger envelope remains unchecked: "S4 Bun runner proof: native
evaluation, concurrent imports, externals, errors/maps, invalidation and
resource retention. Qualify the runner or document process-restart fallback;
experimental ModuleGraph is not assumed."

This precursor supplies only a small native-ESM/process-restart subset:

- Native evaluation/concurrent imports: broader transformed-module semantics,
  import indirection, CJS/interop, import attributes and graph/runtime identity
  qualification remain unproven. No full production module runner was built.
- Externals: only a local ESM file and `node:path` are covered, not package
  conditions, application/framework peers, native addons or arbitrary externals.
- Errors/maps: native import/TLA and request rejection are covered; transformed
  diagnostics, stack/source-map composition, authorized maps, private-source
  redaction and recovery across a real transform pipeline remain outstanding.
- Invalidation: immutable fixture selection/restart is covered, not real
  edit/delete/rename/watch invalidation, graph snapshots, lazy imports,
  configuration-session integration or stale-result publication races.
- Resource retention: direct-child pin/drain/abort/close is covered, not app
  listener/socket/descendant cleanup, memory ceilings or long-term retention.
  **DEV-6's measured 1,000-edit memory-growth soak with restart ceiling remains
  incomplete and was not run.** It is not required for this precursor.
- Qualification/fallback: D-014's transformed runner and ModuleGraph alternative
  are not qualified. Process restart is demonstrated only for these fixtures,
  not approved as the completed S4 outcome. A reviewed final outcome remains due.
- Browser/client leases, singleton/URL stability, HMR and reload are unproven.
  Linux/macOS, other architectures, OS parity and the minimum/latest runtime
  matrix are unverified; this run proves only the recorded Windows/Bun tuple.

No transforms, maps, native-addon, browser or OS-parity proof is claimed.
The repository-wide suite and production/legacy execution were intentionally
not run because this task authorizes only the isolated precursor.