import { existsSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { invokeRustStartCompiler, type StartFramework } from "./tanstack-start-rust.ts";

export type StartEnvironment = "client" | "ssr" | "provider";
export type StartServerFunction = { variable: string; exportName: string; id: string };

type Role = { role: "factory" | "builder"; kind: string };
type Inspection = {
  needs: [local: string, imported: string, specifier: string][];
  kinds: Map<string, Role>;
  from: Map<string, [imported: string, specifier: string]>;
  stars: string[];
  functions: { variable: string; exportName: string }[];
};

const factories =
  /\b(?:createServerFn|createMiddleware|createIsomorphicFn|createServerOnlyFn|createClientOnlyFn)\b/;
const chained = /\.\s*(?:handler|server|client)\s*(?:<[^()]*>\s*)?\(/;
const routeFactory = /\bcreate(?:Lazy)?(?:File|Root)?(?:Lazy)?Route/;
const scriptFile = /\.[cm]?[jt]sx?$/;
const crate = resolve(import.meta.dir, "../../crates/forge-start-compiler");

export async function startSourceIdentity(file: string) {
  return realpath(file);
}

export function readStartSource(sources: Map<string, Promise<string>>, identity: string) {
  let source = sources.get(identity);
  if (!source) {
    source = Bun.file(identity).text();
    sources.set(identity, source);
  }
  return source;
}

export function needsStartTransform(source: string, environment: StartEnvironment) {
  if (factories.test(source)) return true;
  if (/\bimport\b/.test(source) && chained.test(source)) return true;
  if (environment === "client") return /\bserver\b/.test(source) && routeFactory.test(source);
  return /\bClientOnly\b/.test(source);
}

let defaultCompiler: Promise<string> | undefined;

// Cargo build scripts exceed Windows MAX_PATH inside deeply nested installs.
async function targetDirectory() {
  if (process.platform !== "win32" || crate.length <= 100) return join(crate, "target");
  const sources = ["Cargo.lock", ...new Bun.Glob("src/**/*.rs").scanSync({ cwd: crate })].sort();
  const hasher = new Bun.CryptoHasher("sha256");
  for (const file of sources) hasher.update(await Bun.file(join(crate, file)).bytes());
  return join(homedir(), ".forge", "start-compiler", hasher.digest("hex").slice(0, 16));
}

/** Builds (a no-op when current) the compiler shipped with Forge; never searches the app or PATH for it. */
async function buildDefaultCompiler(root: string) {
  const manifest = join(crate, "Cargo.toml");
  const target = await targetDirectory();
  const executable = join(
    target,
    "release",
    `forge-start-compiler${process.platform === "win32" ? ".exe" : ""}`,
  );
  const hint = "set tanstackStart.rustCompiler to a prebuilt forge-start-compiler";
  if (!existsSync(manifest))
    throw new Error(`Forge TanStack Start: compiler sources are missing; ${hint}`);
  const cargo = Bun.which("cargo");
  const local = cargo ? relative(root, cargo) : "";
  if (!cargo || !isAbsolute(cargo) || !(isAbsolute(local) || local.startsWith(".."))) {
    if (existsSync(executable)) return executable;
    throw new Error(`Forge TanStack Start: install Rust 1.98 or newer, or ${hint}`);
  }
  const child = Bun.spawn(
    [cargo, "build", "--release", "--locked", "--manifest-path", manifest, "--target-dir", target],
    { cwd: crate, stdout: "ignore", stderr: "pipe" },
  );
  const [code, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
  if (code !== 0 || !existsSync(executable))
    throw new Error(
      `Forge TanStack Start: could not build the Start compiler (Rust 1.98 or newer is required; or ${hint}):\n${stderr.slice(-4000)}`,
    );
  return executable;
}

export function createStartCompiler({
  root,
  framework,
  rustCompiler,
  sources = new Map<string, Promise<string>>(),
}: {
  root: string;
  framework: StartFramework;
  rustCompiler?: string;
  sources?: Map<string, Promise<string>>;
}) {
  const inspections = new Map<string, Promise<Inspection>>();
  const localName = (file: string) => relative(root, file).replaceAll("\\", "/");

  const executable = () => {
    if (rustCompiler !== undefined) return Promise.resolve(resolve(root, rustCompiler));
    return (defaultCompiler ??= buildDefaultCompiler(root).catch((error) => {
      defaultCompiler = undefined;
      throw error;
    }));
  };

  const run = async (
    mode: "inspect" | StartEnvironment,
    name: string,
    source: string,
    externals: ReadonlyMap<string, Role>,
    ids: ReadonlyMap<string, string> = new Map(),
  ) => {
    const header = [
      ...[...externals].map(([local, { role, kind }]) => `ext\t${local}\t${role}\t${kind}\n`),
      ...[...ids].map(([exportName, id]) => `id\t${exportName}\t${id}\n`),
    ].join("");
    const input = `${header}\n${source}`;
    if (Buffer.byteLength(input) > 4_194_304)
      throw new Error(`Forge TanStack Start: ${name} exceeds the 4 MiB compiler limit`);
    const { output, stderr, code } = await invokeRustStartCompiler(
      await executable(),
      ["compile-v1", /\.(?:[cm]?ts|vue)$/.test(name) ? "ts" : "tsx", mode, name, framework],
      { input, maxStdoutBytes: 16 * 1024 * 1024, timeoutMs: 30_000 },
    );
    const prefix = "FORGE_START_COMPILE 1\n";
    if (code !== 0 || !output.startsWith(prefix))
      throw new Error(
        `Forge TanStack Start: ${name}:${stderr.trim() || `compiler exited with ${code}`}`,
      );
    return output.slice(prefix.length);
  };

  const parseInspection = (output: string): Inspection => {
    const inspection: Inspection = {
      needs: [],
      kinds: new Map(),
      from: new Map(),
      stars: [],
      functions: [],
    };
    for (const line of output.split("\n")) {
      const [tag, a, b, c] = line.split("\t") as [string, string, string, string];
      if (tag === "need") inspection.needs.push([a, b, c]);
      else if (tag === "kind") inspection.kinds.set(a, { role: b as Role["role"], kind: c });
      else if (tag === "from") inspection.from.set(a, [b, c]);
      else if (tag === "star") inspection.stars.push(a);
      else if (tag === "fn") inspection.functions.push({ variable: a, exportName: b });
    }
    return inspection;
  };

  const resolveModule = (specifier: string, importer: string) => {
    try {
      const target = Bun.resolveSync(specifier, dirname(importer));
      return isAbsolute(target) && scriptFile.test(target) ? target : undefined;
    } catch {
      return undefined;
    }
  };

  const exportRole = async (
    file: string,
    name: string,
    seen: Set<string>,
  ): Promise<Role | undefined> => {
    const key = `${file}\0${name}`;
    if (seen.has(key)) return undefined;
    seen.add(key);
    const identity = await startSourceIdentity(file);
    const source = await readStartSource(sources, identity);
    // Installed packages can only provide Start values if they mention Start.
    if (
      /[/\\]node_modules[/\\]/.test(file) &&
      !factories.test(source) &&
      !/@tanstack\//.test(source)
    )
      return undefined;
    const { inspection } = await describe(localName(file), file, source, seen);
    const direct = inspection.kinds.get(name);
    if (direct) return direct;
    const forwarded = inspection.from.get(name);
    if (forwarded) {
      const target = resolveModule(forwarded[1], file);
      return target ? exportRole(target, forwarded[0], seen) : undefined;
    }
    if (name === "default") return undefined;
    for (const specifier of inspection.stars) {
      const target = resolveModule(specifier, file);
      const role = target && (await exportRole(target, name, seen));
      if (role) return role;
    }
    return undefined;
  };

  const inspect = (file: string, source: string, externals: ReadonlyMap<string, Role>) => {
    const key = `${file}\0${JSON.stringify([...externals])}\0${Bun.hash(source)}`;
    let result = inspections.get(key);
    if (!result) {
      result = run("inspect", file, source, externals).then(parseInspection);
      inspections.set(key, result);
    }
    return result;
  };

  const describe = async (file: string, path: string, source: string, seen = new Set<string>()) => {
    const externals = new Map<string, Role>();
    let inspection = await inspect(file, source, externals);
    for (const [local, imported, specifier] of inspection.needs) {
      const target = resolveModule(specifier, path);
      // `@tanstack` packages are recognised by name, not by reading them.
      if (!target || /[/\\]node_modules[/\\]@tanstack[/\\]/.test(target)) continue;
      const role = await exportRole(target, imported, new Set(seen));
      if (role) externals.set(local, role);
    }
    if (externals.size) inspection = await inspect(file, source, externals);
    return { externals, inspection };
  };

  const identify = (file: string, functions: Inspection["functions"]): StartServerFunction[] =>
    functions.map((entry) => ({
      ...entry,
      id: Buffer.from(functions.length === 1 ? file : `${file}\0${entry.variable}`).toString(
        "base64url",
      ),
    }));

  return {
    async functions(file: string, path: string, source: string) {
      return identify(file, (await describe(file, path, source)).inspection.functions);
    },
    async safeAttributedSource(file: string, path: string, source: string) {
      const plain = (value: string) => /^[\p{L}\p{M}\p{N}\s.,!?:_\-]*$/u.test(value);
      if (plain(source)) return true;
      try {
        const data: unknown = JSON.parse(source);
        const safeData = (value: unknown): boolean => {
          if (typeof value === "string") return plain(value);
          if (Array.isArray(value)) return value.every(safeData);
          if (value && typeof value === "object")
            return Object.entries(value).every(([key, item]) => plain(key) && safeData(item));
          return value === null || typeof value === "number" || typeof value === "boolean";
        };
        if (safeData(data)) return true;
      } catch {}
      try {
        const { externals, inspection } = await describe(file, path, source);
        if (
          externals.size ||
          inspection.kinds.size ||
          inspection.functions.length ||
          inspection.needs.length ||
          inspection.from.size ||
          inspection.stars.length
        )
          return false;
        return /^(?:\s*(?:export\s+)?const\s+[A-Za-z_$][\w$]*\s*=\s*(?:-?(?:0|[1-9]\d*)(?:\.\d+)?|true|false|null)\s*;)+\s*$/.test(
          source,
        );
      } catch {}
      return false;
    },
    async compile(file: string, path: string, source: string, environment: StartEnvironment) {
      const { externals, inspection } = await describe(file, path, source);
      const functions = identify(file, inspection.functions);
      const code = await run(
        environment,
        file,
        source,
        externals,
        new Map(functions.map(({ exportName, id }) => [exportName, id])),
      );
      return { code, functions };
    },
  };
}
