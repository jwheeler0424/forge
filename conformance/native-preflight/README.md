# P00-01a Native Availability Proof

This is an isolated compiler/linker availability proof, not S1 conformance.
It proves that the installed stable Windows x64 MSVC Rust compiler can compile
and link a standard-library-only edition-2024 fixture, and that Bun can execute
the resulting native `.exe`. It makes no native-addon, ABI, Oxc, production
compiler, or broader conformance claims. It does not update any ledger.

## Run

From the repository root, launch the test with the current Bun executable,
the local preload-free config, and environment-file loading disabled:

```bash
bun --no-env-file -e 'const child = Bun.spawn([process.execPath, "test", "--config", "./conformance/native-preflight/bunfig.toml", "--no-env-file", "./conformance/native-preflight/native-preflight.test.ts"], { stdin: "ignore", stdout: "inherit", stderr: "inherit", timeout: 20000, env: { ...process.env, RUSTUP_AUTO_INSTALL: "0", CARGO_NET_OFFLINE: "true" } }); process.exitCode = await child.exited;'
```

Run the installed built-in strict checker without invoking the root script:

```bash
bun --no-env-file check --no-script --strict --noEmit --types bun-types --target ESNext --module Preserve --moduleResolution Bundler --noUncheckedIndexedAccess ./conformance/native-preflight/native-preflight.test.ts
```

Neither command installs dependencies. There is no Cargo manifest, crate
dependency, lockfile, toolchain change, download, shell subprocess, or import
of production code. The test fails, rather than skips, when its platform,
compiler, linker, executable, output, or cleanup requirements are not met.

## Evidence Boundary

The test requires `win32` / `x64`, Rust `1.101.0`, and compiler host
`x86_64-pc-windows-msvc`. It selects the already-installed
`+stable-x86_64-pc-windows-msvc` explicitly: the bare `+stable` alias selected
GNU on the verification machine despite MSVC being the active/default channel.

After checking `rustc +stable-x86_64-pc-windows-msvc --version --verbose`,
the test uses these argument arrays (paths are resolved at runtime):

```text
["rustc", "+stable-x86_64-pc-windows-msvc", "--edition=2024", "--crate-name", "forge_native_preflight", "--out-dir", <unique OS temp directory>, <absolute fixture.rs path>]
[<unique OS temp directory>/forge_native_preflight.exe]
```

The fixture uses Unicode escapes for a known non-ASCII string with seven UTF-8
bytes and computes `6 * 7`. Execution must exit zero and return exactly:

```json
{"schemaVersion":1,"utf8ByteLength":7,"arithmeticResult":42}
```

Each child receives fixed offline/no-auto-install environment overrides only;
the parent environment and environment files are unchanged. Compiler and
fixture stdin are closed immediately. Both output streams are read concurrently
with a 16 KiB per-stream bound and fatal UTF-8 decoding. Each child has a
20-second kill timeout; output failures kill it, and exits are always awaited.
A second timer bounds stream draining as well as execution. All native artifacts
stay in the unique OS temp directory, which is removed in `finally`; the test
asserts that directory lookup then fails with `ENOENT`.

The test was written first and its initial RED run failed on the missing fixture.
Only after observing that failure was the Rust fixture added.