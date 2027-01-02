import { join, resolve } from "node:path";
import { parseEnv } from "node:util";

const pathSegments = /^\/?(?:[\w.~-]+(?:\/|$))*$/;

function checkBasePath(value: string, option: string) {
  if (!pathSegments.test(value) || value.split("/").some((part) => part === "." || part === "..")) {
    throw new Error(`Forge TanStack Start: ${option} must be a URL path such as "/app/"`);
  }
  return value.replace(/^\/|\/$/g, "");
}

/** Mirrors upstream Start's public base, router basepath and server function base. */
export function resolveStartBasePaths(base?: string, basepath?: string) {
  const trimmed = checkBasePath(base ?? "/", "tanstackStart.base");
  const publicBase = trimmed ? `/${trimmed}/` : "/";
  const router = checkBasePath(basepath ?? trimmed, "tanstackStart.router.basepath");
  return {
    publicBase,
    routerBasepath: router ? (basepath ?? router) : "/",
    serverFnBase: router ? `/${router}/_serverFn/` : "/_serverFn/",
  };
}

const envFiles = (mode: string) => [".env", ".env.local", `.env.${mode}`, `.env.${mode}.local`];

function expand(values: Record<string, string>) {
  const resolved = new Map<string, string>();
  const read = (key: string, seen: Set<string>): string | undefined => {
    if (resolved.has(key)) return resolved.get(key);
    const value = values[key];
    if (value === undefined || seen.has(key)) return undefined;
    seen.add(key);
    const result = value.replace(
      /\\\$|\$(?:\{(\w+)(?::?-([^}]*))?\}|(\w+))/g,
      (match, braced?: string, fallback?: string, plain?: string) => {
        if (match === "\\$") return "$";
        const name = (braced ?? plain)!;
        return process.env[name] ?? read(name, seen) ?? fallback ?? "";
      },
    );
    seen.delete(key);
    resolved.set(key, result);
    return result;
  };
  return Object.fromEntries(Object.keys(values).map((key) => [key, read(key, new Set())!]));
}

async function readEnvFile(path: string) {
  const file = Bun.file(path);
  return (await file.exists())
    ? (parseEnv(await file.text()) as Record<string, string>)
    : undefined;
}

/** Loads the `VITE_` variables with Vite's mode and precedence rules. */
export async function loadPublicEnv(root: string, mode: string) {
  const values: Record<string, string> = {};
  const files: string[] = [];
  for (const name of envFiles(mode)) {
    const path = resolve(root, name);
    const parsed = await readEnvFile(path);
    if (!parsed) continue;
    files.push(path);
    Object.assign(values, parsed);
  }
  const env = Object.fromEntries(
    Object.entries(expand(values)).filter(([key]) => key.startsWith("VITE_")),
  );

  // Bun preloads .env files for the launch directory and NODE_ENV, which may not match the mode.
  const preloaded = new Map<string, Set<string>>();
  for (const directory of new Set([process.cwd(), resolve(root)])) {
    for (const name of ["development", "production", "test"].flatMap(envFiles)) {
      const parsed = await readEnvFile(join(directory, name));
      if (!parsed) continue;
      for (const source of [parsed, expand(parsed)]) {
        for (const [key, value] of Object.entries(source)) {
          preloaded.set(key, (preloaded.get(key) ?? new Set()).add(value));
        }
      }
    }
  }
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith("VITE_") && value !== undefined && !preloaded.get(key)?.has(value)) {
      env[key] = value;
    }
  }
  return { env, files };
}

export function importMetaEnvDefine(values: Record<string, unknown>) {
  const define: Record<string, string> = { "import.meta.env": JSON.stringify(values) };
  for (const [key, value] of Object.entries(values)) {
    if (/^[A-Za-z_$][\w$]*$/.test(key)) define[`import.meta.env.${key}`] = JSON.stringify(value);
  }
  return define;
}
