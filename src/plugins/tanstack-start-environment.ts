import { realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { type StartFramework, invokeRustStartCompiler } from "./tanstack-start-rust.ts";

const script = /\.(?:[cm]?[jt]sx?|vue)$/;
const frame = /^FORGE_START_ENV 1\n(0|[1-9]\d*)\n/;

function isAppSource(root: string, file: string) {
  const local = relative(root, file);
  const parts = local.split(sep);
  return (
    script.test(local) &&
    !/\.d\.[cm]?ts$/.test(local) &&
    !isAbsolute(local) &&
    parts[0] !== ".." &&
    !parts.some((part) => part.toLowerCase() === "node_modules")
  );
}

export async function projectRustStartEnvironment({
  executable,
  root,
  path,
  source,
  framework,
  target,
}: {
  executable: string;
  root: string;
  path: string;
  source: string;
  framework: StartFramework;
  target: "browser" | "server";
}): Promise<string | undefined> {
  const absolute = resolve(root, path);
  if (!isAppSource(resolve(root), absolute)) return undefined;
  const [canonicalRoot, canonicalFile] = await Promise.all([realpath(root), realpath(absolute)]);
  if (!isAppSource(canonicalRoot, canonicalFile) || !(await stat(canonicalFile)).isFile())
    return undefined;

  if (Buffer.byteLength(source) > 4_194_304)
    throw new Error(`Forge Rust compiler input exceeds 4 MiB: ${path}`);
  const { output, code } = await invokeRustStartCompiler(
    executable,
    ["env-v1", /sx$/.test(path) ? "tsx" : "ts", target, "--framework", framework],
    { input: source, maxStdoutBytes: 16 * 1024 * 1024 },
  );
  if (code !== 0)
    throw new Error(
      `Forge Rust compiler could not project ${target} environment functions in ${path} (exit ${code})`,
    );

  const header = frame.exec(output);
  if (!header) throw new Error(`Invalid Forge Rust environment frame for ${path}`);
  const projected = output.slice(header[0].length);
  if (Buffer.byteLength(projected) !== Number(header[1]))
    throw new Error(`Invalid Forge Rust environment frame for ${path}`);
  return projected;
}
