import type { BuildArtifact, BuildOutput } from "bun";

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
