import { join, resolve } from "node:path";
import { loadFlightParser } from "../plugins/tanstack-flight-modules.ts";

type RevisionSource = { path: string; source: string };
type Generation = {
  directory: string;
  flightDevPrefix?: string;
  flightRevisionSource?: RevisionSource;
  flightProviderEntry?: string;
  flightProviderParcelGeneration?: string;
  workspaceWatchFiles: readonly string[];
};

function markup(root: string, { source, path }: RevisionSource) {
  const parse = loadFlightParser(root);
  const ast = parse(source, {
    sourceType: "module",
    sourceFilename: path,
    plugins: ["typescript", "jsx"],
    createParenthesizedExpressions: true,
    tokens: true,
  });
  const spans: { start: number; end: number; text: string }[] = [];
  const actionBodies: { start: number; end: number }[] = [];
  parse.loadScope()(ast, {
    Directive({ node, parentPath }) {
      if (typeof node.value === "object" && node.value.value === "use server" && parentPath) {
        actionBodies.push(parentPath.node);
      }
    },
    JSXText({ node, parentPath }) {
      const parent = parentPath?.node as
        | { type: string; openingElement?: { name?: { type: string; name?: string } } }
        | undefined;
      const tag = parent?.type === "JSXElement" ? parent.openingElement?.name : undefined;
      if (tag?.type !== "JSXIdentifier" || !/^(?:h[1-6]|p|span)$/.test(tag.name ?? "")) return;
      const { start, end } = node;
      const text = source.slice(start, end);
      if (/^[A-Za-z0-9][A-Za-z0-9 .,!?'()-]*$/.test(text)) spans.push({ start, end, text });
    },
  });
  const visible = spans.filter(
    ({ start, end }) => !actionBodies.some((body) => start >= body.start && end <= body.end),
  );
  visible.sort((left, right) => left.start - right.start);
  return {
    spans: visible,
    shape: JSON.stringify(
      visible
        .map(({ start }, index) => source.slice(visible[index - 1]?.end ?? 0, start))
        .concat(source.slice(visible.at(-1)?.end ?? 0)),
    ),
  };
}

export function isFlightProviderEdit(root: string, paths: readonly string[], current: Generation) {
  const provider = current.flightRevisionSource;
  return !!provider && paths.length === 1 && resolve(root, paths[0]!) === provider.path;
}

export async function proveFlightProviderRevision(
  root: string,
  current: Generation,
  next: Generation,
) {
  try {
    if (
      !current.flightDevPrefix ||
      current.flightDevPrefix !== next.flightDevPrefix ||
      !current.flightRevisionSource ||
      !next.flightRevisionSource ||
      !next.flightProviderEntry ||
      current.flightRevisionSource.path !== next.flightRevisionSource.path ||
      JSON.stringify(current.workspaceWatchFiles) !== JSON.stringify(next.workspaceWatchFiles)
    )
      return false;
    const before = markup(root, current.flightRevisionSource);
    const after = markup(root, next.flightRevisionSource);
    if (before.shape !== after.shape) return false;
    const changes = before.spans.flatMap(({ text }, index) =>
      text === after.spans[index]?.text ? [] : [[text, after.spans[index]?.text] as const],
    );
    if (changes.length !== 1 || !changes[0]?.[1]) return false;
    const [left, right] = changes[0];
    const names = async (cwd: string) =>
      (await Array.fromAsync(new Bun.Glob("**/*").scan({ cwd, dot: true }))).sort();
    const [original, candidate] = await Promise.all([
      names(current.directory),
      names(next.directory),
    ]);
    if (
      original.length !== candidate.length ||
      original.some((name, index) => name !== candidate[index])
    )
      return false;
    let providerVerified = false;
    for (const name of original) {
      const previous = Bun.file(join(current.directory, name));
      const replacement = Bun.file(join(next.directory, name));
      if (join(next.directory, name) === next.flightProviderEntry) {
        if (!current.flightProviderParcelGeneration || !next.flightProviderParcelGeneration)
          return false;
        const normalize = (source: string, generation: string) =>
          source.replaceAll(`__forgeParcel_${generation}`, "__forgeParcel_@generation@");
        const parts = normalize(
          await previous.text(),
          current.flightProviderParcelGeneration,
        ).split(JSON.stringify(left));
        if (
          parts.length !== 2 ||
          parts.join(JSON.stringify(right)) !==
            normalize(await replacement.text(), next.flightProviderParcelGeneration)
        )
          return false;
        providerVerified = true;
      } else if (
        !Buffer.from(await previous.arrayBuffer()).equals(
          Buffer.from(await replacement.arrayBuffer()),
        )
      ) {
        return false;
      }
    }
    return providerVerified;
  } catch {
    return false;
  }
}
