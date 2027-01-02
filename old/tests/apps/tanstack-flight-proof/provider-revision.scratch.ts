import { cp, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build";
import config from "./forge.config";

const originalHeading = "Start Flight";
const revisedHeading = "Revised Flight";
const providerFile = "flight-provider.mjs";

function canonicalAssetTable(source: string, urls: ReadonlySet<string>) {
  return source.replace(
    /^(var assets = new Map\()(\[\[.*\]\])(\);)$/m,
    (line, start, table, end) => {
      let rows: unknown;
      try {
        rows = JSON.parse(table);
      } catch {
        return line;
      }
      if (!Array.isArray(rows) || rows.length !== urls.size) return line;
      const seen = new Set<string>();
      for (const row of rows) {
        if (
          !Array.isArray(row) ||
          row.length !== 2 ||
          !urls.has(row[0]) ||
          typeof row[1] !== "string" ||
          seen.has(row[0])
        )
          return line;
        seen.add(row[0]);
      }
      return (
        start + JSON.stringify(rows.toSorted(([left], [right]) => left.localeCompare(right))) + end
      );
    },
  );
}

async function artifactMismatch(
  original: string,
  candidate: string,
  generation: string,
  candidateParcel: string,
) {
  const files = async (directory: string) =>
    Array.fromAsync(new Bun.Glob("**/*").scan({ cwd: directory, dot: true }), (name) =>
      name.replaceAll("\\", "/"),
    ).then((names) => names.sort());
  const [before, after] = await Promise.all([files(original), files(candidate)]);
  if (!before.includes(providerFile) || JSON.stringify(before) !== JSON.stringify(after))
    return `file set: ${JSON.stringify(before.filter((name) => !after.includes(name)))} -> ${JSON.stringify(after.filter((name) => !before.includes(name)))}`;
  const assetUrls = new Set(
    before.filter((name) => name.startsWith("public/")).map((name) => name.slice(6)),
  );
  for (const name of before) {
    const left = Bun.file(join(original, name));
    const right = Bun.file(join(candidate, name));
    if (name === providerFile) {
      const parts = (await left.text())
        .replaceAll(`__forgeParcel_${generation}`, "__forgeParcel_@generation@")
        .split(originalHeading);
      if (
        parts.length !== 2 ||
        parts.join(revisedHeading) !==
          (await right.text()).replaceAll(
            `__forgeParcel_${candidateParcel}`,
            "__forgeParcel_@generation@",
          )
      )
        return `${name}: heading occurrences ${parts.length - 1}`;
    } else if (name === "server.mjs") {
      if (
        canonicalAssetTable(await left.text(), assetUrls) !==
        canonicalAssetTable(await right.text(), assetUrls)
      )
        return name;
    } else if (
      !Buffer.from(await left.arrayBuffer()).equals(Buffer.from(await right.arrayBuffer()))
    ) {
      return name;
    }
  }
  return undefined;
}

const revisionControl = (endpoint: string) => `
let stagedFlight: Awaited<ReturnType<typeof loadFlight>> | undefined;

function RevisionControl() {
  const router = useRouter();
  const [revision, setRevision] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  async function apply() {
    setBusy(true);
    try {
      const query = new URLSearchParams({ revision });
      const response = await fetch(${JSON.stringify(endpoint)} + "?" + query, {
        cache: "no-store", redirect: "error",
      });
      if (!response.ok) throw new Error(String(response.status));
      if (response.headers.get("content-type") !== "text/x-component" || !response.body)
        throw new Error("502");
      stagedFlight = pluginSerializationAdapters[0].fromSerializable({
        kind: "renderable", stream: response.body,
      });
      await router.invalidate({ filter: (match) => match.routeId === indexRoute.id, sync: true });
      setStatus("Applied");
    } catch (error) {
      setStatus("Rejected: " + error.message);
    } finally {
      setBusy(false);
    }
  }
  return <section>
    <label>Revision <input value={revision} onChange={(event) => setRevision(event.target.value)} /></label>
    <button disabled={busy} onClick={apply}>Apply revision</button>
    <output id="revision-status"><span>{status}</span></output>
  </section>;
}
`;

export async function startRevisionProof() {
  const generation = crypto.randomUUID().replaceAll("-", "");
  const candidateParcel = crypto.randomUUID().replaceAll("-", "");
  const endpoint = `/_forge/start/dev-${generation}/flight`;
  const root = await mkdtemp(join(tmpdir(), "forge-provider-revision-"));
  try {
    await Promise.all([
      ...["src", "package.json", "counter.tsx", "counter.css"].map((name) =>
        cp(join(import.meta.dir, name), join(root, name), { recursive: true }),
      ),
      symlink(join(import.meta.dir, "node_modules"), join(root, "node_modules"), "junction"),
    ]);
    const provider = join(root, config.tanstackStart.flight.entry);
    const counter = join(root, "counter.tsx");
    const router = join(root, "src/router.tsx");
    const baseline = (await Bun.file(provider).text())
      .replace("import Caption, { Counter }", "import Caption, { ActionProbe, Counter }")
      .replace(
        `async function FlightPage() {`,
        `async function FlightPage() {
        async function pinnedAction(value: number) {
          "use server";
          return value + 41;
        }`,
      )
      .replace("<Caption />", "<Caption /><ActionProbe action={pinnedAction} />");
    const revised = baseline.replace(originalHeading, revisedHeading);
    const counterSource = `${await Bun.file(counter).text()}
export function ActionProbe({ action }: { action: (value: number) => Promise<number> }) {
  const [result, setResult] = useState<number>();
  return <><button onClick={async () => setResult(await action(result === undefined ? 1 : 2))}>Run pinned action</button>
    <output>Action result: {result}</output></>;
}`;
    await Promise.all([
      Bun.write(provider, baseline),
      Bun.write(counter, counterSource),
      Bun.write(
        router,
        (await Bun.file(router).text())
          .replace(
            "import { loadFlight, registerFlightRevision }",
            'import { pluginSerializationAdapters } from "#tanstack-start-plugin-adapters";\nimport { useRouter } from "@tanstack/react-router";\nimport { loadFlight, registerFlightRevision }',
          )
          .replace("const indexRoute", `${revisionControl(endpoint)}\nconst indexRoute`)
          .replace(
            "loadFlight(abortController.signal)",
            "stagedFlight ?? loadFlight(abortController.signal)",
          )
          .replace(
            "<Suspense fallback={null}>{revision?.loaded === loaded ? revision.value : loaded}</Suspense>",
            "<><RevisionControl /><Suspense fallback={null}>{revision?.loaded === loaded ? revision.value : loaded}</Suspense></>",
          ),
      ),
    ]);

    const build = (outdir: string, isolated = true) =>
      buildTanStackStart({
        root,
        outdir,
        flight: config.tanstackStart.flight,
        flightDevGeneration: generation,
        ...(isolated && { flightProviderParcelGeneration: candidateParcel }),
      });
    const original = join(root, "original");
    const candidate = join(root, "candidate");
    const initial = await build(original, false);
    await Bun.write(provider, revised);
    await build(candidate);
    const mismatch = await artifactMismatch(original, candidate, generation, candidateParcel);
    if (mismatch) throw new Error(`Provider-only artifact check failed: ${mismatch}`);

    const handler = async (entry: string) =>
      (await import(pathToFileURL(entry).href)).default as {
        fetch(request: Request): Response | Promise<Response>;
      };
    const pinned = await handler(initial.serverEntry);
    const { openFlight } = (await import(pathToFileURL(join(candidate, providerFile)).href)) as {
      openFlight(signal: AbortSignal): Promise<ReadableStream<Uint8Array>>;
    };
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        const url = new URL(request.url);
        if (url.pathname !== endpoint || !url.search) return pinned.fetch(request);
        if (request.method !== "GET")
          return new Response(null, { status: 405, headers: { allow: "GET" } });
        const id = url.searchParams.get("revision");
        if (url.searchParams.size !== 1 || !id) return new Response(null, { status: 400 });
        if (id === "malformed")
          return new Response("not Flight", { headers: { "content-type": "text/plain" } });
        if (id === "failed") return new Response(null, { status: 503 });
        if (id !== "heading") return new Response(null, { status: 404 });
        return new Response(await openFlight(request.signal), {
          headers: { "content-type": "text/x-component", "cache-control": "no-store" },
        });
      },
    });
    return {
      url: server.url,
      actionUrl: new URL(`${endpoint}-action`, server.url),
      revisionUrl: (id: string) =>
        new URL(`${endpoint}?${new URLSearchParams({ revision: id })}`, server.url).href,
      async rejectChangedClient() {
        await Bun.write(counter, counterSource.replace("Count: ", "Changed: "));
        const output = join(root, "changed-client");
        try {
          await build(output);
          return Boolean(await artifactMismatch(original, output, generation, candidateParcel));
        } finally {
          await Bun.write(counter, counterSource);
        }
      },
      async rejectChangedAction() {
        await Bun.write(provider, revised.replace("value + 41", "value + 99"));
        const output = join(root, "changed-action");
        await build(output);
        return Boolean(await artifactMismatch(original, output, generation, candidateParcel));
      },
      async [Symbol.asyncDispose]() {
        await server.stop(true);
        await rm(root, { recursive: true, force: true });
      },
    };
  } catch (error) {
    await rm(root, { recursive: true, force: true });
    throw error;
  }
}
