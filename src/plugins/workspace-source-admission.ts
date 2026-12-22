import { lstat, readFile, realpath, stat } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export interface AdmittedSource {
  kind: "app" | "installed" | "workspace";
  file: string;
  path: string;
}

interface Manifest {
  name?: unknown;
  workspaces?: string[] | { packages?: string[] };
}

const packageName = /^(?:@[a-z\d_-][\w.-]*\/)?[a-z\d_-][\w.-]*$/i;

function below(root: string, path: string) {
  const file = relative(root, path);
  if (!file || isAbsolute(file) || file === ".." || file.startsWith(`..${sep}`)) return undefined;
  return file.split(sep).join("/");
}

function absent(error: unknown) {
  const code = (error as NodeJS.ErrnoException).code;
  return code === "ENOENT" || code === "ENOTDIR";
}

async function manifestAt(directory: string): Promise<Manifest | undefined> {
  const path = join(directory, "package.json");
  const stats = await lstat(path).catch((error: unknown) => {
    if (!absent(error)) throw error;
  });
  if (!stats) return undefined;
  if (!stats.isFile()) return {};
  const manifest: unknown = JSON.parse(await readFile(path, "utf8"));
  return manifest && typeof manifest === "object" ? manifest : {};
}

function workspaceDeclarations(patterns: string[]) {
  const explicit = new Set<string>();
  const include: Bun.Glob[] = [];
  const exclude: Bun.Glob[] = [];
  for (const entry of patterns) {
    if (typeof entry !== "string") continue;
    const negative = entry.startsWith("!");
    const pattern = (negative ? entry.slice(1) : entry).replace(/^(?:\.\/)+|\/+$/g, "");
    if (!pattern) continue;
    if (negative) {
      exclude.push(new Bun.Glob(`${pattern}/package.json`));
      if (pattern.endsWith("/**"))
        exclude.push(new Bun.Glob(`${pattern.slice(0, -3)}/package.json`));
    } else if (/[*?[\]{}]/.test(pattern)) {
      include.push(new Bun.Glob(`${pattern}/package.json`));
    } else {
      explicit.add(pattern);
    }
  }
  return (directory: string) => {
    const manifest = `${directory}/package.json`;
    return (
      explicit.has(directory) ||
      (include.some((glob) => glob.match(manifest)) &&
        !exclude.some((glob) => glob.match(manifest)))
    );
  };
}

async function findWorkspace(app: string) {
  const appManifest = await manifestAt(app);
  for (let root = app; ; root = dirname(root)) {
    const workspaces = (root === app ? appManifest : await manifestAt(root))?.workspaces;
    const patterns = Array.isArray(workspaces) ? workspaces : workspaces?.packages;
    if (Array.isArray(patterns)) {
      const declares = workspaceDeclarations(patterns);
      const appDirectory = below(root, app);
      if (
        root === app ||
        (typeof appManifest?.name === "string" && appDirectory && declares(appDirectory))
      ) {
        return { root, declares };
      }
    }
    if (dirname(root) === root) return undefined;
  }
}

/** Classify a file already selected by the bundler. This does not resolve imports. */
export async function createWorkspaceSourceAdmission(appRoot: string) {
  const app = await realpath(appRoot);
  const appInput = resolve(appRoot);
  const workspace = await findWorkspace(app);
  const identities = new Map<string, string>();

  async function workspaceFile(path: string) {
    if (!workspace) return undefined;
    const source = below(workspace.root, path);
    if (!source || source.split("/").includes("node_modules")) return undefined;
    for (
      let owner = dirname(path);
      owner !== workspace.root && owner !== app;
      owner = dirname(owner)
    ) {
      const manifest = await manifestAt(owner);
      if (!manifest) continue;
      const directory = below(workspace.root, owner)!;
      if (
        workspace.declares(directory) &&
        typeof manifest.name === "string" &&
        packageName.test(manifest.name)
      ) {
        return `node_modules/${manifest.name}/${below(owner, path)}`;
      }
      return undefined;
    }
  }

  return async (resolvedPath: string): Promise<AdmittedSource | undefined> => {
    if (!isAbsolute(resolvedPath)) return undefined;
    const path = await realpath(resolvedPath).catch((error: unknown) => {
      if (!absent(error)) throw error;
    });
    if (!path || !(await stat(path)).isFile()) return undefined;

    const workspaceId = await workspaceFile(path);
    const appFile = below(appInput, resolvedPath) ?? below(app, resolvedPath);
    const localId =
      appFile && relative(join(app, appFile), path) === "" ? below(app, path) : undefined;
    const file = workspaceId ?? localId;
    if (!file) return undefined;

    const kind = workspaceId ? "workspace" : file.startsWith("node_modules/") ? "installed" : "app";
    const previous = identities.get(file);
    if (previous && previous !== path)
      throw new Error(`Conflicting source files for ${file}: ${previous} and ${path}`);
    identities.set(file, path);
    return { kind, file, path };
  };
}
