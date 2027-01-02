import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export type Status = "available" | "unavailable" | "timeout" | "error" | "unknown";
export interface Command {
  id: string;
  executable: string;
  args: string[];
  timeoutMs: number;
}
export interface CommandResult {
  status: Exclude<Status, "unknown">;
  exitCode: number | null;
  stdout: string;
  stderr: string;
}
interface Probe {
  id: string;
  required: boolean;
  status: Status;
  observed: Record<string, string | boolean> | null;
  reason: string;
  command: string[] | null;
  exitCode: number | null;
}
export interface Report {
  schemaVersion: 1;
  platform: string;
  requirements: typeof requirements;
  probes: Probe[];
  blockers: { id: string; required: boolean; status: Status; reason: string }[];
}
const requirements = {
  bun: ">=1.5.0",
  rust: ">=1.98.0",
  rustEdition: "2024",
  rustPin: "exact version required; selection not yet supplied",
  windowsTarget: "x86_64-pc-windows-msvc",
  windowsChannel: "stable",
  oxc: "0.165.1",
  typescript: "7.1 via bun check",
} as const;
const missing: CommandResult = { status: "unavailable", exitCode: null, stdout: "", stderr: "" };
const outputLimit = 16_384;

export async function executeCommand(command: Command): Promise<CommandResult> {
  const directory = mkdtempSync(join(tmpdir(), "forge-preflight-"));
  let timer: ReturnType<typeof setTimeout> | undefined;
  let child: Bun.Subprocess<"ignore", "pipe", "pipe"> | undefined;
  let timedOut = false;
  let overflow = false;
  const completions: Promise<unknown>[] = [];
  const terminate = () => {
    try {
      child?.kill("SIGKILL");
    } catch {
      return;
    }
  };
  try {
    const environment: Record<string, string> = {
      RUSTUP_AUTO_INSTALL: "0",
      CARGO_NET_OFFLINE: "true",
      CI: "1",
      NO_COLOR: "1",
    };
    for (const name of [
      "PATH",
      "SystemRoot",
      "SYSTEMROOT",
      "WINDIR",
      "HOME",
      "USERPROFILE",
      "RUSTUP_HOME",
      "CARGO_HOME",
      "TEMP",
      "TMP",
    ]) {
      const value = process.env[name];
      if (value !== undefined) environment[name] = value;
    }
    const executable =
      command.executable === "bun" ? process.execPath : Bun.which(command.executable);
    if (!executable) return { ...missing };
    if (/\.(?:cmd|bat|ps1|sh)$/i.test(executable)) return { ...missing };
    const args = [...command.args];
    if (command.executable === "bun") {
      const config = join(directory, "bunfig.toml");
      await Bun.write(config, "preload = []\n");
      args.unshift("--no-env-file", `--config=${config}`);
    }
    child = Bun.spawn([executable, ...args], {
      cwd: directory,
      env: environment,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    });
    const running = child;
    completions.push(running.exited);
    timer = setTimeout(() => {
      timedOut = true;
      terminate();
    }, command.timeoutMs);
    let bytes = 0;
    const read = async (stream: ReadableStream<Uint8Array>) => {
      const reader = stream.getReader();
      const chunks: Uint8Array[] = [];
      while (true) {
        const next = await reader.read();
        if (next.done) break;
        bytes += next.value.length;
        if (bytes > outputLimit) {
          overflow = true;
          terminate();
          await reader.cancel();
          break;
        }
        chunks.push(next.value);
      }
      return new TextDecoder().decode(Buffer.concat(chunks));
    };
    const stdoutRead = read(running.stdout);
    completions.push(stdoutRead);
    const stderrRead = read(running.stderr);
    completions.push(stderrRead);
    const [exitCode, stdout, stderr] = await Promise.all([running.exited, stdoutRead, stderrRead]);
    return {
      status: timedOut
        ? "timeout"
        : overflow
          ? "error"
          : exitCode === 0
            ? "available"
            : "unavailable",
      exitCode,
      stdout: timedOut || overflow ? "" : stdout,
      stderr: timedOut || overflow ? "" : stderr,
    };
  } catch {
    terminate();
    await Promise.allSettled(completions);
    return { status: timedOut ? "timeout" : "error", exitCode: null, stdout: "", stderr: "" };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    rmSync(directory, { recursive: true, force: true });
  }
}

function meets(version: string, minimum: string): boolean {
  if (!/^\d+\.\d+\.\d+$/.test(version)) return false;
  const actual = version.split(".").map(Number);
  const expected = minimum.split(".").map(Number);
  for (let index = 0; index < 3; index++) {
    const actualPart = actual[index];
    const expectedPart = expected[index];
    if (actualPart === undefined || expectedPart === undefined) return false;
    if (actualPart !== expectedPart) return actualPart > expectedPart;
  }
  return true;
}

export async function collectReport(
  options: {
    execute?: (command: Command) => Promise<CommandResult>;
    platform?: string;
    discover?: (name: string) => boolean;
  } = {},
): Promise<Report> {
  const execute = options.execute ?? executeCommand;
  const platform = options.platform ?? process.platform;
  const discover = options.discover ?? (() => false);
  const probes: Probe[] = [];
  const run = async (
    id: string,
    executable: string,
    args: string[],
    inspect: (output: string) => { observed: Probe["observed"]; accepted: boolean },
  ) => {
    const command = { id, executable, args, timeoutMs: 2000 };
    let result: CommandResult;
    try {
      result = await execute(command);
    } catch {
      result = { status: "error", exitCode: null, stdout: "", stderr: "" };
    }
    const observation =
      result.status === "available" && result.exitCode === 0
        ? inspect(result.stdout)
        : { observed: null, accepted: false };
    const status =
      result.status === "available"
        ? observation.accepted
          ? "available"
          : "unavailable"
        : result.status;
    probes.push({
      id,
      required: true,
      status,
      observed: observation.observed,
      reason:
        status === "available"
          ? "Requirement observed."
          : status === "timeout"
            ? "Probe exceeded 2000 ms."
            : status === "error"
              ? "Execution failed or exceeded the output bound."
              : "Missing tool, failed command, or requirement not demonstrated.",
      command: [executable, ...args],
      exitCode: result.exitCode,
    });
  };
  await run("bun", "bun", ["--version"], (output) => {
    const version = output.trim();
    const valid = /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(version);
    return { observed: valid ? { version } : null, accepted: valid && meets(version, "1.5.0") };
  });
  await run("rustc", "rustc", ["--version", "--verbose"], (output) => {
    const version = /^release: (\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?)$/m.exec(output)?.[1];
    const host = /^host: ([a-zA-Z0-9_-]+)$/m.exec(output)?.[1];
    return {
      observed: version && host ? { version, host } : null,
      accepted:
        /^rustc \d+\.\d+\.\d+/.test(output) &&
        !!version &&
        !!host &&
        meets(version, "1.98.0") &&
        (platform !== "win32" || host === requirements.windowsTarget),
    };
  });
  await run("cargo", "cargo", ["--version"], (output) => {
    const version = /^cargo (\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?)(?: \([^\r\n]+\))?\s*$/.exec(
      output,
    )?.[1];
    return {
      observed: version ? { version } : null,
      accepted: !!version && meets(version, "1.98.0"),
    };
  });
  await run("toolchain", "rustup", ["show", "active-toolchain"], (output) => {
    const active = /^([a-zA-Z0-9_.-]+)(?: \([^\r\n]+\))?\s*$/.exec(output)?.[1];
    return {
      observed: active ? { active } : null,
      accepted:
        !!active &&
        (platform !== "win32" ||
          new RegExp(`^(?:stable|\\d+\\.\\d+\\.\\d+)-${requirements.windowsTarget}$`).test(active)),
    };
  });
  if (platform === "win32") {
    await run("target", "rustup", ["target", "list", "--installed"], (output) => {
      const installed = output.trim().split(/\r?\n/).includes(requirements.windowsTarget);
      return { observed: { installed }, accepted: installed };
    });
  }
  for (const name of ["check", "lint", "fmt"]) {
    await run(`bun-${name}`, "bun", [name, "--no-script", "--help"], (output) => {
      const recognized =
        new RegExp(`^Usage:\\s+bun ${name}(?:\\s|$)`, "im").test(output) &&
        /^\s*--no-script(?:\s|$)/m.test(output);
      return { observed: { commandHelpRecognized: recognized }, accepted: recognized };
    });
  }
  const unknown = (id: string, reason: string, observed: Probe["observed"] = null) => {
    probes.push({
      id,
      required: false,
      status: "unknown",
      observed,
      reason,
      command: null,
      exitCode: null,
    });
  };
  unknown(
    "rust-pin",
    "Exact project Rust pin has not been selected; no project toolchain files read.",
  );
  unknown(
    "oxc",
    "Expected 0.165.1; no crate resolution, installation or project manifest execution performed.",
  );
  unknown(
    "typescript",
    "Bun command help does not establish its TypeScript engine version; external wrappers are not executed.",
    { executableDiscovered: discover("tsc") },
  );
  unknown(
    "native-linker",
    "Native compilation is deferred to S1; MSVC tools need not be on PATH. No linker execution performed.",
  );
  unknown(
    "browser-runner",
    "PATH discovery only; wrappers, downloads and project browser configuration are not executed.",
    { executableDiscovered: discover("playwright") || discover("agent-browser") },
  );
  unknown(
    "browser-runtime",
    "A runner or runtime API does not prove an installed, launchable browser; no browser launch performed.",
  );
  return {
    schemaVersion: 1,
    platform,
    requirements,
    probes,
    blockers: probes
      .filter((probe) => probe.status !== "available")
      .map(({ id, required, status, reason }) => ({ id, required, status, reason })),
  };
}

export function exitCode(report: Report): number {
  return report.probes.some((probe) => probe.required && probe.status !== "available") ? 1 : 0;
}

export function serializeReport(report: Report): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}

if (import.meta.main) {
  const report = await collectReport({ discover: (name) => Bun.which(name) !== null });
  process.stdout.write(serializeReport(report));
  process.exitCode = exitCode(report);
}
