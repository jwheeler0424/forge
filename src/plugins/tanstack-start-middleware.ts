import { lstat, realpath } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { StartFramework } from "./tanstack-start-rust.ts";

export async function runMiddlewareResolutionWorker() {
  const { importer, specifier, runtime, browser, development } = (await Bun.stdin.json()) as {
    importer: string;
    specifier: string;
    runtime: StartFramework;
    browser: boolean;
    development: boolean;
  };
  try {
    let result: Awaited<ReturnType<Bun.PluginBuilder["resolve"]>> | undefined;
    await Bun.build({
      entrypoints: ["forge-start:middleware-resolution"],
      target: browser ? "browser" : "bun",
      ...(runtime === "solid" && { conditions: ["solid", browser ? "browser" : "node"] }),
      ...(browser && development && { development: true }),
      plugins: [
        {
          name: "forge-start-middleware-resolution",
          setup(builder) {
            builder.onResolve({ filter: /^forge-start:middleware-resolution$/ }, ({ path }) => ({
              path,
              namespace: "forge-start-middleware-resolution",
            }));
            builder.onLoad(
              { filter: /.*/, namespace: "forge-start-middleware-resolution" },
              async () => {
                result = await builder.resolve(specifier, {
                  kind: "import-statement",
                  resolveDir: dirname(importer),
                  importer,
                });
                return { contents: "export {};", loader: "js" };
              },
            );
          },
        },
      ],
    });
    console.log(
      JSON.stringify(
        result && !result.errors.length && !result.external && result.namespace === "file"
          ? result.path
          : null,
      ),
    );
  } catch {
    console.log("null");
  }
}

const inside = (root: string, file: string) => {
  const local = relative(root, file);
  return !isAbsolute(local) && local !== ".." && !local.startsWith(`..${sep}`);
};

export const middlewareResolutionKey = (importer: string, specifier: string) =>
  `${process.platform === "win32" ? importer.toLowerCase() : importer}\0${specifier}`;

type SelectorNode = {
  type: string;
  name?: string;
  value?: boolean;
  kind?: string;
  exportKind?: string;
  declare?: boolean;
  typeAnnotation?: unknown;
  id?: SelectorNode;
  init?: SelectorNode;
  declaration?: SelectorNode;
  declarations?: SelectorNode[];
};

export function createMiddlewareGraphResolver({
  root,
  runtime,
  development,
  provisional,
  watched,
}: {
  root: string;
  runtime: StartFramework;
  development: boolean;
  provisional?: Set<string>;
  watched: Set<string>;
}) {
  const resolutions = { browser: new Map<string, string>(), server: new Map<string, string>() };
  const resolutionPackageRoots = {
    browser: new Map<string, string | undefined>(),
    server: new Map<string, string | undefined>(),
  };
  const resolutionSnapshots = new Map<
    string,
    Promise<{
      browser: { resolved: string; packageRoot?: string };
      server: { resolved: string; packageRoot?: string };
    }>
  >();
  const recordCandidate = async (candidate: string, boundary: string) => {
    if (!provisional || !inside(boundary, candidate)) return;
    let existing = candidate;
    while (true) {
      try {
        await lstat(existing);
        break;
      } catch (error) {
        if (
          (error as NodeJS.ErrnoException).code !== "ENOENT" &&
          (error as NodeJS.ErrnoException).code !== "ENOTDIR"
        )
          throw error;
        const parent = dirname(existing);
        if (parent === existing) return;
        existing = parent;
      }
    }
    const canonical = resolve(await realpath(existing), relative(existing, candidate));
    if (inside(boundary, canonical)) provisional.add(canonical);
  };
  const recordMissing = async (importer: string, specifier: string, boundary: string) => {
    if (!provisional) return;
    const base = resolve(dirname(importer), specifier);
    if (!inside(boundary, base)) return;
    const candidates = [
      base,
      ...[".ts", ".tsx", ".js", ".jsx", ".json"].map((extension) => base + extension),
      ...[".ts", ".tsx", ".js", ".jsx", ".json"].map((extension) =>
        resolve(base, `index${extension}`),
      ),
    ];
    for (const candidate of candidates) await recordCandidate(candidate, boundary);
  };
  const recordPackage = async (
    directory: string,
    name: string,
    subpath: string,
    boundary: string,
  ) => {
    const modules = resolve(directory, "node_modules");
    let parent = modules;
    try {
      parent = await realpath(modules);
    } catch (error) {
      if (
        (error as NodeJS.ErrnoException).code !== "ENOENT" &&
        (error as NodeJS.ErrnoException).code !== "ENOTDIR"
      )
        throw error;
    }
    if (!inside(boundary, parent)) return;
    const segments = name.split("/");
    if (segments.length === 2) {
      const scope = resolve(parent, segments[0]!);
      try {
        if (!inside(parent, await realpath(scope))) return;
      } catch (error) {
        if (
          (error as NodeJS.ErrnoException).code !== "ENOENT" &&
          (error as NodeJS.ErrnoException).code !== "ENOTDIR"
        )
          throw error;
      }
    }
    let packageDirectory = resolve(parent, name);
    try {
      packageDirectory = await realpath(packageDirectory);
    } catch (error) {
      if (
        (error as NodeJS.ErrnoException).code !== "ENOENT" &&
        (error as NodeJS.ErrnoException).code !== "ENOTDIR"
      )
        throw error;
      await recordCandidate(resolve(packageDirectory, "package.json"), boundary);
      return;
    }
    const manifest = resolve(packageDirectory, "package.json");
    await recordCandidate(manifest, packageDirectory);
    if (subpath) await recordMissing(manifest, `./${subpath}`, packageDirectory);
    let metadata: unknown;
    try {
      metadata = await Bun.file(manifest).json();
    } catch {
      return;
    }
    if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return;
    const fields = metadata as Record<string, unknown>;
    const exports = fields.exports;
    if (exports === undefined && !subpath) {
      await recordMissing(manifest, "./index", packageDirectory);
      for (const field of [fields.main, fields.module, fields.browser]) {
        if (typeof field === "string" && !isAbsolute(field) && !/[?#\\:\x00-\x1f\x7f*]/.test(field))
          await recordMissing(
            manifest,
            field.startsWith("./") ? field : `./${field}`,
            packageDirectory,
          );
      }
    }
    const key = subpath ? `./${subpath}` : ".";
    let targets: { value: unknown; capture?: string }[] = [{ value: exports }];
    if (exports && typeof exports === "object" && !Array.isArray(exports)) {
      const entries = exports as Record<string, unknown>;
      if (Object.keys(entries).some((entry) => entry.startsWith("."))) {
        targets = Object.hasOwn(entries, key) ? [{ value: entries[key] }] : [];
        if (!targets.length) {
          for (const [pattern, value] of Object.entries(entries)) {
            const star = pattern.indexOf("*");
            if (star < 0 || star !== pattern.lastIndexOf("*")) continue;
            const prefix = pattern.slice(0, star);
            const suffix = pattern.slice(star + 1);
            if (
              key.startsWith(prefix) &&
              key.endsWith(suffix) &&
              key.length >= prefix.length + suffix.length
            )
              targets.push({
                value,
                capture: key.slice(prefix.length, key.length - suffix.length),
              });
          }
        }
      } else if (subpath) targets = [];
    } else if (subpath) targets = [];
    const recordTargets = async (value: unknown, capture?: string): Promise<void> => {
      if (typeof value === "string") {
        const path = capture === undefined ? value : value.replaceAll("*", capture);
        if (path.startsWith("./") && !path.includes("*"))
          await recordMissing(manifest, path, packageDirectory);
      } else if (Array.isArray(value)) {
        for (const item of value) await recordTargets(item, capture);
      } else if (value && typeof value === "object") {
        for (const item of Object.values(value)) await recordTargets(item, capture);
      }
    };
    for (const target of targets) await recordTargets(target.value, target.capture);
  };
  return {
    resolutions,
    resolutionPackageRoots,
    resolutionSnapshot(importer: string, specifier: string, packageRoot?: string) {
      const key = `${middlewareResolutionKey(importer, specifier)}\0${packageRoot ?? ""}`;
      let snapshot = resolutionSnapshots.get(key);
      if (!snapshot) {
        snapshot = Promise.all([
          this.resolve(importer, specifier, true, packageRoot).catch(async () =>
            this.resolve(importer, specifier, false, packageRoot),
          ),
          this.resolve(importer, specifier, false, packageRoot),
        ]).then(([browser, server]) => ({ browser, server })) as Promise<{
          browser: { resolved: string; packageRoot?: string };
          server: { resolved: string; packageRoot?: string };
        }>;
        resolutionSnapshots.set(key, snapshot);
      }
      return snapshot;
    },
    async validateBooleanSelector(importer: string, specifier: string, packageRoot?: string) {
      const unsupported = {
        status: "unsupported" as const,
        diagnostic: "Unsupported browser middleware boolean selector",
      };
      let resolved: string;
      try {
        ({ resolved } = await this.resolve(importer, specifier, true, packageRoot));
      } catch (resolutionError) {
        return { ...unsupported, resolutionError };
      }
      try {
        watched.add(resolved);
        provisional?.add(resolved);
        const app = createRequire(resolve(root, "package.json"));
        const start = createRequire(app.resolve(`@tanstack/${runtime}-start/package.json`));
        const utils = createRequire(start.resolve("@tanstack/router-utils"));
        const { parse } = utils("@babel/parser") as {
          parse(
            source: string,
            options: { sourceType: "module"; plugins: string[] },
          ): {
            program: { body: SelectorNode[]; directives: unknown[]; interpreter?: unknown };
          };
        };
        const file = Bun.file(resolved);
        if (file.size > 4_194_304) return unsupported;
        const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
          await file.arrayBuffer(),
        );
        const ast = parse(source, {
          sourceType: "module",
          plugins: [
            ...(/\.tsx?$/.test(resolved) ? ["typescript"] : []),
            ...(/\.[jt]sx$/.test(resolved) ? ["jsx"] : []),
          ],
        });
        const [statement] = ast.program.body;
        const declaration = statement?.declaration;
        const binding = declaration?.declarations?.[0];
        if (
          ast.program.body.length !== 1 ||
          ast.program.directives.length !== 0 ||
          ast.program.interpreter ||
          statement?.type !== "ExportNamedDeclaration" ||
          statement.exportKind !== "value" ||
          declaration?.type !== "VariableDeclaration" ||
          declaration.kind !== "const" ||
          declaration.declare ||
          declaration.declarations?.length !== 1 ||
          binding?.id?.type !== "Identifier" ||
          !binding.id.name ||
          binding.id.typeAnnotation ||
          binding.init?.type !== "BooleanLiteral" ||
          typeof binding.init.value !== "boolean"
        )
          return unsupported;
        let serverResolved: string;
        try {
          ({ resolved: serverResolved } = await this.resolve(
            importer,
            specifier,
            false,
            packageRoot,
          ));
        } catch {
          return {
            status: "supported" as const,
            identity: resolved,
            exportName: binding.id.name,
            value: binding.init.value,
            source,
            serverIdentity: resolved,
            serverValue: binding.init.value,
            serverSource: source,
          };
        }
        watched.add(serverResolved);
        provisional?.add(serverResolved);
        const serverFile = Bun.file(serverResolved);
        if (serverFile.size > 4_194_304) return unsupported;
        const serverSource = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
          await serverFile.arrayBuffer(),
        );
        const serverAst = parse(serverSource, {
          sourceType: "module",
          plugins: [
            ...(/\.tsx?$/.test(serverResolved) ? ["typescript"] : []),
            ...(/\.[jt]sx$/.test(serverResolved) ? ["jsx"] : []),
          ],
        });
        if (serverAst.program.directives.length !== 0 || serverAst.program.interpreter) {
          return {
            status: "supported" as const,
            identity: resolved,
            exportName: binding.id.name,
            value: binding.init.value,
            source,
            serverIdentity: resolved,
            serverValue: binding.init.value,
            serverSource: source,
          };
        }
        const serverBinding = serverAst.program.body
          .map((statement) => {
            if (
              statement.type !== "ExportNamedDeclaration" ||
              statement.exportKind !== "value" ||
              statement.declaration?.type !== "VariableDeclaration" ||
              statement.declaration.kind !== "const" ||
              statement.declaration.declare
            )
              return undefined;
            return statement.declaration?.declarations?.find(
              (declaration) =>
                declaration.id?.type === "Identifier" &&
                binding?.id?.type === "Identifier" &&
                declaration.id.name === binding.id.name,
            );
          })
          .find((declaration) => declaration?.init?.type === "BooleanLiteral");
        if (
          !serverBinding ||
          serverBinding.id?.type !== "Identifier" ||
          serverBinding.id.typeAnnotation ||
          serverBinding.init?.type !== "BooleanLiteral" ||
          typeof serverBinding.init.value !== "boolean"
        ) {
          return {
            status: "supported" as const,
            identity: resolved,
            exportName: binding.id.name,
            value: binding.init.value,
            source,
            serverIdentity: resolved,
            serverValue: binding.init.value,
            serverSource: source,
          };
        }
        return {
          status: "supported" as const,
          identity: resolved,
          exportName: binding.id.name,
          value: binding.init.value,
          source,
          serverIdentity: serverResolved,
          serverValue: serverBinding.init.value,
          serverSource,
        };
      } catch {
        return unsupported;
      }
    },
    async resolve(importer: string, specifier: string, browser: boolean, packageRoot?: string) {
      const localImport = /^\.\.?\//.test(specifier);
      if (
        !specifier ||
        /[?#\\:\x00-\x1f\x7f]/.test(specifier) ||
        specifier.startsWith("/") ||
        (!localImport && specifier.split("/").some((part) => part === "." || part === ".."))
      )
        throw new Error(`Unsupported middleware import ${specifier} in ${importer}`);
      const boundary = packageRoot ?? root;
      if (browser) {
        let directory = dirname(importer);
        while (inside(boundary, directory)) {
          const manifest = resolve(directory, "package.json");
          if (await Bun.file(manifest).exists()) {
            const canonical = await realpath(manifest);
            if (inside(boundary, canonical)) {
              watched.add(canonical);
              provisional?.add(canonical);
            }
            break;
          }
          if (directory === boundary) break;
          directory = dirname(directory);
        }
      }
      const source = fileURLToPath(import.meta.url);
      const standalone = /(?:\$bunfs|~BUN)/i.test(source);
      const sourceModule = /[/\\]tanstack-start-middleware\.[cm]?[jt]s$/.test(source);
      const command = standalone
        ? [process.execPath, "--forge-middleware-resolution-worker"]
        : sourceModule
          ? [
              process.execPath,
              "--no-env-file",
              "-e",
              `import { runMiddlewareResolutionWorker } from ${JSON.stringify(import.meta.url)}; await runMiddlewareResolutionWorker();`,
            ]
          : [process.execPath, "--no-env-file", Bun.main, "--forge-middleware-resolution-worker"];
      const child = Bun.spawn(command, {
        stdin: new Blob([JSON.stringify({ importer, specifier, runtime, browser, development })]),
        stdout: "pipe",
        stderr: "ignore",
        timeout: 10_000,
      });
      const [output, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
      if (code !== 0) throw new Error(`Middleware resolver exited with ${code}`);
      const result: unknown = JSON.parse(output);
      if (typeof result !== "string" || !isAbsolute(result)) {
        if (localImport) await recordMissing(importer, specifier, boundary);
        else if (provisional) {
          const parts = specifier.split("/");
          const packageParts = parts[0]?.startsWith("@") ? 2 : 1;
          const name = parts.slice(0, packageParts).join("/");
          const subpath = parts.slice(packageParts).join("/");
          let directory = dirname(importer);
          while (inside(boundary, directory)) {
            await recordPackage(directory, name, subpath, boundary);
            if (directory === boundary) break;
            directory = dirname(directory);
          }
        }
        throw new Error(`Cannot prove middleware resolution for ${specifier} in ${importer}`);
      }
      const resolved = await realpath(result);
      if (!localImport) {
        let directory = dirname(resolved);
        while (!(await Bun.file(resolve(directory, "package.json")).exists())) {
          const parent = dirname(directory);
          if (parent === directory) throw new Error(`Unsupported middleware path ${resolved}`);
          directory = parent;
        }
        packageRoot = directory;
      }
      const local = relative(packageRoot ?? root, resolved);
      if (
        !inside(packageRoot ?? root, resolved) ||
        (!packageRoot && /(?:^|[\\/])node_modules(?:[\\/]|$)/.test(local)) ||
        (browser && !/\.[jt]sx?$/.test(resolved)) ||
        (browser && !packageRoot && !/\.tsx?$/.test(resolved)) ||
        (browser && /(?:^|[/\\])(?:server(?:[/\\.]|$)|[^/\\]+\.server\.)/.test(resolved))
      )
        throw new Error(`Unsupported middleware path ${resolved}`);
      if (!localImport && packageRoot) {
        const manifest = await realpath(resolve(packageRoot, "package.json"));
        if (!inside(packageRoot, manifest))
          throw new Error(`Unsupported middleware path ${manifest}`);
        watched.add(manifest);
        provisional?.add(manifest);
      }
      const target = browser ? "browser" : "server";
      const key = middlewareResolutionKey(importer, specifier);
      resolutions[target].set(key, resolved);
      resolutionPackageRoots[target].set(key, packageRoot);
      return { resolved, packageRoot };
    },
  };
}
