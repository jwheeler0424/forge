import type { BuildArtifact, BuildOutput } from "bun";
import type { HmrReactRefresh } from "./hmr-hub.ts";

const scanner = new Bun.Transpiler({ loader: "js" });
const flatModule = /^(?:\.\/)?([\w-]+\.js)$/;
const generation = /^\/_forge\/start\/dev-[\w-]+\/$/;
const staticHeader =
  /^(?:"use client";\r?\n)?(?:import \{\r?\n(?:  [\w$]+(?: as [\w$]+)?,?\r?\n)+\} from "\.\/[\w-]+\.js";\r?\n)+/;

function artifactMap(build: BuildOutput) {
  const modules = new Map<string, BuildArtifact>();
  for (const artifact of build.outputs) {
    const name = flatModule.exec(artifact.path)?.[1];
    if (!name) continue;
    if (modules.has(name)) return;
    modules.set(name, artifact);
  }
  return modules;
}

function staticImports(build: BuildOutput, artifact: BuildArtifact, code: string) {
  const meta = build.metafile?.outputs[artifact.path];
  if (!meta || meta.cssBundle) return;
  const paths = scanner.scanImports(code);
  if (
    paths.some(
      ({ kind, path }) =>
        kind !== "import-statement" || !path.startsWith("./") || !flatModule.test(path),
    )
  )
    return;
  const emitted = paths.map(({ path }) => path.slice(2));
  const declared = meta.imports.map(
    (edge) =>
      !("external" in edge && edge.external) &&
      edge.kind === "import-statement" &&
      flatModule.exec(edge.path)?.[1],
  );
  if (JSON.stringify(emitted) === JSON.stringify(declared)) return emitted;
}

export async function rebaseFlightRefreshLeaf(
  original: BuildOutput,
  candidate: BuildOutput,
  originalLeaf: BuildArtifact,
  candidateLeaf: BuildArtifact,
  originalPrefix: string,
  candidatePrefix: string,
) {
  if (
    !generation.test(originalPrefix) ||
    !generation.test(candidatePrefix) ||
    originalPrefix === candidatePrefix
  )
    return;
  const originalModules = artifactMap(original);
  const candidateModules = artifactMap(candidate);
  const originalName = flatModule.exec(originalLeaf.path)?.[1];
  const candidateName = flatModule.exec(candidateLeaf.path)?.[1];
  if (
    !originalModules ||
    !candidateModules ||
    !originalName ||
    !candidateName ||
    originalModules.get(originalName) !== originalLeaf ||
    candidateModules.get(candidateName) !== candidateLeaf ||
    originalLeaf.kind !== "entry-point" ||
    candidateLeaf.kind !== "entry-point"
  )
    return;
  const entryPoint = original.metafile?.outputs[originalLeaf.path]?.entryPoint;
  if (!entryPoint || candidate.metafile?.outputs[candidateLeaf.path]?.entryPoint !== entryPoint)
    return;

  try {
    const [originalCode, candidateCode] = await Promise.all([
      originalLeaf.text(),
      candidateLeaf.text(),
    ]);
    const imports = staticImports(candidate, candidateLeaf, candidateCode);
    if (
      !imports?.length ||
      JSON.stringify(imports) !==
        JSON.stringify(staticImports(original, originalLeaf, originalCode))
    )
      return;
    const pending = [...imports];
    const verified = new Set<string>();
    while (pending.length) {
      const name = pending.pop()!;
      if (verified.has(name)) continue;
      const previous = originalModules.get(name);
      const next = candidateModules.get(name);
      if (previous?.kind !== "chunk" || next?.kind !== "chunk") return;
      const sameBytes = Buffer.from(await previous.arrayBuffer()).equals(
        Buffer.from(await next.arrayBuffer()),
      );
      if (!sameBytes) return;
      const code = await previous.text();
      const edges = staticImports(original, previous, code);
      if (!edges || JSON.stringify(edges) !== JSON.stringify(staticImports(candidate, next, code)))
        return;
      verified.add(name);
      pending.push(...edges);
    }

    const header = staticHeader.exec(candidateCode)?.[0];
    if (!header) return;
    const specifiers: string[] = [];
    const rebased = header.replace(
      /(\} from ")\.\/([\w-]+\.js)(";)/g,
      (_match, leading, name, trailing) => {
        specifiers.push(name);
        return leading + originalPrefix + name + trailing;
      },
    );
    if (JSON.stringify(specifiers) !== JSON.stringify(imports)) return;
    const query = new URLSearchParams({ "forge-refresh-from": originalPrefix });
    return {
      url: `${candidatePrefix}${candidateName}?${query}`,
      code: rebased + candidateCode.slice(header.length),
    };
  } catch {
    return;
  }
}

type Generation = {
  flightDevPrefix?: string;
  flightRefreshGraph?: {
    build: BuildOutput;
    leaves: ReadonlyMap<string, string>;
    provider: string;
  };
};

function outputsByInput(build: BuildOutput) {
  const outputs = new Map<string, BuildArtifact>();
  for (const output of build.outputs) {
    const meta = build.metafile?.outputs[output.path];
    if (!meta) return;
    const key = JSON.stringify([
      output.kind,
      output.loader,
      meta.entryPoint,
      Object.keys(meta.inputs).sort(),
    ]);
    if (outputs.has(key)) return;
    outputs.set(key, output);
  }
  return outputs;
}

function registration(code: string) {
  const match =
    /(?:var ([\w$]+) = \$RefreshSig\$\(\);\r?\n\1\(([A-Z]\w*), ("[\w+/=]+")\);\r?\n)?\$RefreshReg\$\(([A-Z]\w*), ("[^"\\]+")\);\s+export \{\s+\4\s+\};\s*$/.exec(
      code,
    );
  if (!match) return;
  if (match[2] && match[2] !== match[4]) return;
  return { id: JSON.parse(match[5]!) as string, signature: match[3] };
}

export async function flightStartReactUpdate(
  paths: readonly string[],
  before: Generation,
  after: Generation,
  pins: readonly Generation[],
): Promise<{ patch: HmrReactRefresh; assets: Map<string, string> } | undefined> {
  const original = before.flightRefreshGraph;
  const candidate = after.flightRefreshGraph;
  const from = before.flightDevPrefix;
  const to = after.flightDevPrefix;
  if (paths.length !== 1 || !from || !to || !original || !candidate) return;
  const fromGeneration = /^\/_forge\/start\/dev-([a-f0-9]{32})\/$/.exec(from)?.[1];
  const toGeneration = /^\/_forge\/start\/dev-([a-f0-9]{32})\/$/.exec(to)?.[1];
  if (!fromGeneration || !toGeneration) return;
  if (original.provider !== candidate.provider) return;
  const leaf = original.leaves.get(paths[0]!);
  if (!leaf || leaf !== candidate.leaves.get(paths[0]!)) return;
  const previous = outputsByInput(original.build);
  const next = outputsByInput(candidate.build);
  if (!previous || !next || previous.size !== next.size) return;
  const names = new Map<string, string>();
  let originalLeaf: BuildArtifact | undefined;
  let candidateLeaf: BuildArtifact | undefined;
  for (const [key, output] of previous) {
    const replacement = next.get(key);
    if (!replacement) return;
    const name = flatModule.exec(output.path)?.[1];
    const nextName = flatModule.exec(replacement.path)?.[1];
    if (name && nextName) names.set(name, nextName);
    else if (output.path !== replacement.path) return;
    if (name === leaf && nextName === leaf) {
      originalLeaf = output;
      candidateLeaf = replacement;
    }
  }
  if (!originalLeaf || !candidateLeaf) return;
  try {
    for (const [key, output] of previous) {
      if (output === originalLeaf) continue;
      const replacement = next.get(key)!;
      if (!flatModule.test(output.path)) {
        if (
          !Buffer.from(await output.arrayBuffer()).equals(
            Buffer.from(await replacement.arrayBuffer()),
          )
        )
          return;
        continue;
      }
      const imports = new Set(
        original.build.metafile!.outputs[output.path]!.imports.flatMap(
          ({ path }) => flatModule.exec(path)?.[1] ?? [],
        ),
      );
      if (imports.has(leaf)) return;
      const normalized = (await output.text())
        .replaceAll(from, to)
        .replaceAll(`__forgeParcel_${fromGeneration}`, `__forgeParcel_${toGeneration}`)
        .replaceAll(`__forgeRscSsr_${fromGeneration}`, `__forgeRscSsr_${toGeneration}`)
        .replaceAll(`forge:file:${fromGeneration}`, `forge:file:${toGeneration}`)
        .replaceAll(`forge:action:${fromGeneration}`, `forge:action:${toGeneration}`)
        .replace(/(["'])\.\/([\w-]+\.js)\1/g, (reference, quote, target) =>
          imports.has(target) && names.has(target)
            ? `${quote}./${names.get(target)}${quote}`
            : reference,
        );
      if (normalized !== (await replacement.text())) return;
    }
    const beforeCode = await originalLeaf.text();
    const afterCode = await candidateLeaf.text();
    const left = registration(beforeCode);
    const right = registration(afterCode);
    if (
      beforeCode === afterCode ||
      !left ||
      !right ||
      left.id !== right.id ||
      left.signature !== right.signature
    )
      return;
    const assets = new Map<string, string>();
    let url: string | undefined;
    for (const { flightDevPrefix: prefix, flightRefreshGraph: pin } of pins) {
      if (!prefix || !pin || pin.leaves.get(paths[0]!) !== leaf) return;
      const pinnedLeaf = artifactMap(pin.build)?.get(leaf);
      if (!pinnedLeaf) return;
      const rebased = await rebaseFlightRefreshLeaf(
        pin.build,
        candidate.build,
        pinnedLeaf,
        candidateLeaf,
        prefix,
        to,
      );
      if (!rebased) return;
      assets.set(rebased.url, rebased.code);
      if (prefix === from) url = rebased.url;
    }
    if (url)
      return { patch: { id: right.id, flightToken: `forge:${leaf.slice(0, -3)}`, url }, assets };
  } catch {
    return;
  }
}
