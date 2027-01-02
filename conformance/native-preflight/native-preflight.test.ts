import { expect, test } from "bun:test";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const outputLimit = 16 * 1024;
const childEnvironment = {
  ...process.env,
  RUSTUP_AUTO_INSTALL: "0",
  CARGO_NET_OFFLINE: "true",
};

async function execute(args: string[], cwd: string): Promise<string> {
  const child = Bun.spawn(args, {
    cwd,
    env: childEnvironment,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
    timeout: 20_000,
    killSignal: "SIGKILL",
  });
  const readers = [child.stdout.getReader(), child.stderr.getReader()];
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    child.kill("SIGKILL");
    for (const reader of readers) void reader.cancel().catch(() => {});
  }, 20_000);

  async function readBounded(reader: ReadableStreamDefaultReader<Uint8Array>) {
    const bytes = new Uint8Array(outputLimit);
    let size = 0;
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        if (size + chunk.value.byteLength > outputLimit) {
          throw new Error(`Child output exceeds ${outputLimit} bytes`);
        }
        bytes.set(chunk.value, size);
        size += chunk.value.byteLength;
      }
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size));
    } catch (error) {
      child.kill("SIGKILL");
      for (const active of readers) void active.cancel().catch(() => {});
      throw error;
    }
  }

  try {
    child.stdin.end();
    const results = await Promise.allSettled([
      readBounded(readers[0]!),
      readBounded(readers[1]!),
      child.exited,
    ]);
    if (timedOut) throw new Error("Child exceeded 20-second timeout");
    const [stdout, stderr, exit] = results;
    for (const result of results) {
      if (result.status === "rejected") throw result.reason;
    }
    if (
      stdout.status !== "fulfilled" ||
      stderr.status !== "fulfilled" ||
      exit.status !== "fulfilled"
    ) {
      throw new Error("Child did not settle successfully");
    }
    if (exit.value !== 0 || child.signalCode !== null) {
      throw new Error(`Child failed (${exit.value}): ${stderr.value}`);
    }
    return stdout.value;
  } finally {
    child.kill("SIGKILL");
    await child.exited;
    await Promise.allSettled(readers.map((reader) => reader.cancel()));
    clearTimeout(timer);
    for (const reader of readers) reader.releaseLock();
  }
}

test("P00-01a compiles, links, executes and cleans a standard-library Rust fixture", async () => {
  const fixture = join(import.meta.dir, "fixture.rs");
  expect(await Bun.file(fixture).exists()).toBe(true);
  expect(process.platform).toBe("win32");
  expect(process.arch).toBe("x64");
  const directory = await mkdtemp(join(tmpdir(), "forge-native-preflight-"));
  try {
    const version = await execute(
      ["rustc", "+stable-x86_64-pc-windows-msvc", "--version", "--verbose"],
      directory,
    );
    expect(version).toMatch(/^rustc 1\.101\.0 /);
    expect(version).toMatch(/^host: x86_64-pc-windows-msvc\r?$/m);
    console.log(version.trim());
    await execute(
      [
        "rustc",
        "+stable-x86_64-pc-windows-msvc",
        "--edition=2024",
        "--crate-name",
        "forge_native_preflight",
        "--out-dir",
        directory,
        fixture,
      ],
      directory,
    );
    const executable = join(directory, "forge_native_preflight.exe");
    expect(await Bun.file(executable).exists()).toBe(true);
    const output = await execute([executable], directory);
    const report: unknown = JSON.parse(output);
    expect(report).toEqual({ schemaVersion: 1, utf8ByteLength: 7, arithmeticResult: 42 });
    console.log(`compile=0 run=0 output=${output.trim()}`);
  } finally {
    await rm(directory, { recursive: true, force: true });
    await expect(stat(directory)).rejects.toMatchObject({ code: "ENOENT" });
    console.log(`cleanup=removed ${directory}`);
  }
}, 60_000);
