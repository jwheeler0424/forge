import { describe, expect, spyOn, test } from "bun:test";
import { existsSync } from "node:fs";
import {
  collectReport,
  executeCommand,
  exitCode,
  serializeReport,
  type Command,
  type CommandResult,
} from "./preflight";

const ok = (stdout: string): CommandResult => ({
  status: "available",
  exitCode: 0,
  stdout,
  stderr: "",
});
const absent: CommandResult = { status: "unavailable", exitCode: null, stdout: "", stderr: "" };
const fixture =
  (overrides: Record<string, CommandResult> = {}) =>
  async (command: Command) => {
    const key = command.args.join(" ");
    const override = overrides[command.id];
    if (override !== undefined) return override;
    if (command.id === "bun") return ok("1.5.0\n");
    if (command.id === "rustc")
      return ok(
        "rustc 1.98.0 (abc 2027-01-01)\nbinary: rustc\nhost: x86_64-pc-windows-msvc\nrelease: 1.98.0\n",
      );
    if (command.id === "cargo") return ok("cargo 1.98.0 (abc 2027-01-01)\n");
    if (command.id === "toolchain") return ok("stable-x86_64-pc-windows-msvc (default)\n");
    if (command.id === "target") return ok("x86_64-pc-windows-msvc\n");
    if (["bun-check", "bun-lint", "bun-fmt"].includes(command.id)) {
      return ok(
        `Usage: bun ${command.id.slice(4)} [options]\n  --no-script Disable package scripts\n`,
      );
    }
    if (key === "--version") return absent;
    return absent;
  };

describe("P00-01a isolated toolchain preflight", () => {
  test("reports exact known requirements separately from observations", async () => {
    const report = await collectReport({ execute: fixture(), platform: "win32" });
    expect(report.schemaVersion).toBe(1);
    expect(report.requirements).toEqual({
      bun: ">=1.5.0",
      rust: ">=1.98.0",
      rustEdition: "2024",
      rustPin: "exact version required; selection not yet supplied",
      windowsTarget: "x86_64-pc-windows-msvc",
      windowsChannel: "stable",
      oxc: "0.165.1",
      typescript: "7.1 via bun check",
    });
    expect(report.probes.find((probe) => probe.id === "rustc")?.observed).toEqual({
      version: "1.98.0",
      host: "x86_64-pc-windows-msvc",
    });
    expect(exitCode(report)).toBe(0);
  });

  test.each(["check", "lint", "fmt"])(
    "rejects generic help for bun %s even with exit zero",
    async (command) => {
      const report = await collectReport({
        execute: fixture({
          [`bun-${command}`]: ok(
            "Usage: bun [flags] [command]\nCommands: check lint fmt\n--no-script\n",
          ),
        }),
        platform: "win32",
      });
      expect(report.probes.find((probe) => probe.id === `bun-${command}`)?.status).toBe(
        "unavailable",
      );
      expect(exitCode(report)).toBe(1);
    },
  );

  test.each(["bun", "rustc", "cargo", "toolchain", "target"])(
    "required %s absence blocks",
    async (id) => {
      const report = await collectReport({ execute: fixture({ [id]: absent }), platform: "win32" });
      expect(report.blockers.some((blocker) => blocker.id === id && blocker.required)).toBe(true);
      expect(exitCode(report)).toBe(1);
    },
  );

  test.each(["timeout", "error"] as const)(
    "preserves %s without leaking command output",
    async (status) => {
      const report = await collectReport({
        execute: fixture({
          bun: { status, exitCode: null, stdout: "SECRET_ENV_VALUE", stderr: "SECRET_ENV_VALUE" },
        }),
        platform: "win32",
      });
      expect(report.probes.find((probe) => probe.id === "bun")?.status).toBe(status);
      expect(serializeReport(report)).not.toContain("SECRET_ENV_VALUE");
    },
  );

  test.each(["1.4.9", "1.5.0-beta.1", "Usage: bun 1.5.0"])(
    "rejects insufficient or non-version Bun output %s",
    async (version) => {
      const report = await collectReport({
        execute: fixture({ bun: ok(version) }),
        platform: "win32",
      });
      expect(exitCode(report)).toBe(1);
    },
  );

  test("rejects old Rust and non-MSVC hosts without calling the platform unsupported", async () => {
    const report = await collectReport({
      execute: fixture({
        rustc: ok("rustc 1.97.0 (abc)\nhost: x86_64-pc-windows-gnu\nrelease: 1.97.0\n"),
      }),
      platform: "win32",
    });
    expect(exitCode(report)).toBe(1);
    expect(serializeReport(report)).not.toContain("unsupported platform");
  });

  test("accepts an active exact numeric stable MSVC toolchain alongside the stable channel", async () => {
    const report = await collectReport({
      execute: fixture({ toolchain: ok("1.98.0-x86_64-pc-windows-msvc (default)\n") }),
      platform: "win32",
    });
    expect(report.probes.find((probe) => probe.id === "toolchain")?.status).toBe("available");
    expect(exitCode(report)).toBe(0);
  });

  test.each([
    "stable-x86_64-pc-windows-gnu",
    "1.98.0-x86_64-pc-windows-gnu",
    "nightly-x86_64-pc-windows-msvc",
    "nightly-2027-01-01-x86_64-pc-windows-msvc",
    "1.98.0-beta.1-x86_64-pc-windows-msvc",
    "1.98.0-nightly-x86_64-pc-windows-msvc",
  ])("rejects non-MSVC or non-stable active toolchain %s", async (active) => {
    const report = await collectReport({
      execute: fixture({ toolchain: ok(`${active} (default)\n`) }),
      platform: "win32",
    });
    expect(report.probes.find((probe) => probe.id === "toolchain")?.status).toBe("unavailable");
    expect(exitCode(report)).toBe(1);
  });

  test("optional unknowns are blockers but do not change the required-probe exit code", async () => {
    const report = await collectReport({ execute: fixture(), platform: "win32" });
    for (const id of ["oxc", "rust-pin", "native-linker", "browser-runtime", "typescript"]) {
      expect(report.probes.find((probe) => probe.id === id)?.status).toBe("unknown");
      expect(report.blockers.some((blocker) => blocker.id === id && !blocker.required)).toBe(true);
    }
    expect(exitCode(report)).toBe(0);
  });

  test("non-Windows hosts do not invent a Windows-target failure", async () => {
    const report = await collectReport({ execute: fixture(), platform: "linux" });
    expect(report.probes.some((probe) => probe.id === "target")).toBe(false);
    expect(exitCode(report)).toBe(0);
  });

  test("commands are bounded argument arrays; CLI probes bypass script shadows", async () => {
    const commands: Command[] = [];
    await collectReport({
      platform: "win32",
      execute: async (command) => {
        commands.push(command);
        return fixture()(command);
      },
    });
    for (const command of commands) {
      expect(command.timeoutMs).toBe(2000);
      expect(command.args).not.toContain("--check");
      if (command.id.startsWith("bun-"))
        expect(command.args).toEqual([command.id.slice(4), "--no-script", "--help"]);
    }
  });

  test("serialization is deterministic and round-trips a versioned fixture", async () => {
    const report = await collectReport({ execute: fixture(), platform: "win32" });
    const serialized = serializeReport(report);
    expect(serialized).toBe(
      serializeReport(await collectReport({ execute: fixture(), platform: "win32" })),
    );
    expect(JSON.parse(serialized)).toEqual(report);
    expect(Object.keys(JSON.parse(serialized))).toEqual([
      "schemaVersion",
      "platform",
      "requirements",
      "probes",
      "blockers",
    ]);
  });

  test("real executor classifies missing executables without exposing errors", async () => {
    const result = await executeCommand({
      id: "missing",
      executable: "forge-preflight-does-not-exist",
      args: ["--version"],
      timeoutMs: 50,
    });
    expect(result).toEqual(absent);
  });

  test("accepts Windows CRLF version output", async () => {
    const report = await collectReport({
      execute: fixture({
        rustc: ok("rustc 1.98.0 (abc)\r\nhost: x86_64-pc-windows-msvc\r\nrelease: 1.98.0\r\n"),
      }),
      platform: "win32",
    });
    expect(report.probes.find((probe) => probe.id === "rustc")?.status).toBe("available");
  });

  test("rejects unrecognized no-script support rather than trusting an ignored flag", async () => {
    const report = await collectReport({
      execute: fixture({ "bun-check": ok("Usage: bun check [options]\n") }),
      platform: "win32",
    });
    expect(report.probes.find((probe) => probe.id === "bun-check")?.status).toBe("unavailable");
  });

  test("bounds a real child process and returns timeout", async () => {
    const result = await executeCommand({
      id: "timeout",
      executable: "bun",
      args: ["-e", "setInterval(() => {}, 1000)"],
      timeoutMs: 100,
    });
    expect(result.status).toBe("timeout");
    expect(result.stdout).toBe("");
  });

  test("bounds real child output", async () => {
    const result = await executeCommand({
      id: "output",
      executable: "bun",
      args: ["-e", "console.log('x'.repeat(20000))"],
      timeoutMs: 2000,
    });
    expect(result.status).toBe("error");
    expect(result.stdout).toBe("");
  });

  test.each(["deadline", "overflow"] as const)(
    "hard-bounds a SIGTERM-resistant child on %s",
    async (trigger) => {
      const spawn = Bun.spawn.bind(Bun);
      const spawnMock = spyOn(Bun, "spawn").mockImplementation(
        <
          const In extends Bun.SpawnOptions.Writable = "ignore",
          const Out extends Bun.SpawnOptions.Readable = "pipe",
          const Err extends Bun.SpawnOptions.Readable = "inherit",
        >(
          command: string[] | (Bun.SpawnOptions.SpawnOptions<In, Out, Err> & { cmd: string[] }),
          options?: Bun.SpawnOptions.SpawnOptions<In, Out, Err>,
        ) => {
          const child = Array.isArray(command) ? spawn(command, options) : spawn(command);
          const kill = child.kill.bind(child);
          spyOn(child, "kill").mockImplementation((signal) => {
            if (signal === "SIGKILL") kill(signal);
          });
          return child;
        },
      );
      const started = performance.now();
      try {
        const result = await executeCommand({
          id: trigger,
          executable: "bun",
          args: [
            "-e",
            `process.on('SIGTERM', () => {}); setTimeout(() => process.exit(0), 1000); ${trigger === "overflow" ? "console.log('x'.repeat(20000));" : ""}`,
          ],
          timeoutMs: trigger === "deadline" ? 200 : 2000,
        });
        expect(result.status).toBe(trigger === "deadline" ? "timeout" : "error");
        expect(result.stdout).toBe("");
        expect(result.stderr).toBe("");
        expect(performance.now() - started).toBeLessThan(750);
      } finally {
        spawnMock.mockRestore();
      }
    },
  );

  test.each(["read rejection", "stream getter"] as const)(
    "settles child and launched readers before cleanup on %s failure",
    async (failure) => {
      const spawn = Bun.spawn.bind(Bun);
      let directory = "";
      let exited = false;
      let readerFinished = false;
      let directorySurvived = false;
      const spawnMock = spyOn(Bun, "spawn").mockImplementation(
        <
          const In extends Bun.SpawnOptions.Writable = "ignore",
          const Out extends Bun.SpawnOptions.Readable = "pipe",
          const Err extends Bun.SpawnOptions.Readable = "inherit",
        >(
          command: string[] | (Bun.SpawnOptions.SpawnOptions<In, Out, Err> & { cmd: string[] }),
          options?: Bun.SpawnOptions.SpawnOptions<In, Out, Err>,
        ) => {
          directory = String((Array.isArray(command) ? options : command)?.cwd);
          const child = Array.isArray(command) ? spawn(command, options) : spawn(command);
          const exit = child.exited.then(() => {
            exited = true;
          });
          const delayed = new ReadableStream<Uint8Array>({
            async pull(controller) {
              await exit;
              await new Promise((resolve) => setTimeout(resolve, 50));
              directorySurvived = existsSync(directory);
              readerFinished = true;
              controller.error(new Error("delayed reader failure"));
            },
          });
          if (failure === "stream getter") {
            Object.defineProperty(child, "stdout", { value: delayed });
            Object.defineProperty(child, "stderr", {
              get() {
                throw new Error("stream getter failure");
              },
            });
          } else {
            Object.defineProperty(child, "stdout", {
              value: new ReadableStream<Uint8Array>({
                start(controller) {
                  controller.error(new Error("reader failure"));
                },
              }),
            });
            Object.defineProperty(child, "stderr", { value: delayed });
          }
          return child;
        },
      );
      try {
        const result = await executeCommand({
          id: "reader-error",
          executable: "bun",
          args: ["-e", "setTimeout(() => process.exit(0), 1000)"],
          timeoutMs: 2000,
        });
        expect(result).toEqual({ status: "error", exitCode: null, stdout: "", stderr: "" });
        expect(exited).toBe(true);
        expect(readerFinished).toBe(true);
        expect(directorySurvived).toBe(true);
        expect(existsSync(directory)).toBe(false);
      } finally {
        spawnMock.mockRestore();
      }
    },
  );

  test("reports optional executable discovery without claiming browser or TypeScript versions", async () => {
    const report = await collectReport({
      execute: fixture(),
      platform: "win32",
      discover: () => true,
    });
    expect(report.probes.find((probe) => probe.id === "typescript")?.observed).toEqual({
      executableDiscovered: true,
    });
    expect(report.probes.find((probe) => probe.id === "browser-runner")?.observed).toEqual({
      executableDiscovered: true,
    });
    expect(exitCode(report)).toBe(0);
  });
});
