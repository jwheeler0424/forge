import { pathToFileURL } from "node:url";

import { validateForgeConfig } from "./schema.ts";
import type { ForgeConfig } from "./types.ts";

function parseJsonc(text: string): unknown {
  let sanitized = "";
  let inString = false;
  let escaped = false;
  let lineComment = false;
  let blockComment = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index] ?? "";
    const next = text[index + 1] ?? "";

    if (lineComment) {
      if (char === "\n" || char === "\r") {
        lineComment = false;
        sanitized += char;
      }
      continue;
    }

    if (blockComment) {
      if (char === "*" && next === "/") {
        blockComment = false;
        index += 1;
      } else if (char === "\n" || char === "\r") {
        sanitized += char;
      }
      continue;
    }

    if (inString) {
      sanitized += char;
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      sanitized += char;
      continue;
    }

    if (char === "/" && next === "/") {
      lineComment = true;
      index += 1;
      continue;
    }

    if (char === "/" && next === "*") {
      blockComment = true;
      index += 1;
      continue;
    }

    sanitized += char;
  }

  const withoutTrailingCommas = sanitized.replace(/,(\s*[}\]])/g, "$1");
  return JSON.parse(withoutTrailingCommas);
}

function extension(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? path;
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
}

function unwrapDefault(value: unknown): unknown {
  if (value && typeof value === "object" && "default" in value) {
    return (value as { default: unknown }).default;
  }
  return value;
}

export async function parseConfigFile(path: string): Promise<ForgeConfig> {
  const format = extension(path);
  let parsed: unknown;

  try {
    if (format === "ts" || format === "mts" || format === "js" || format === "mjs") {
      const url = pathToFileURL(path);
      url.searchParams.set("forge", crypto.randomUUID());
      parsed = unwrapDefault(await import(url.href));
    } else if (format === "json") {
      parsed = await Bun.file(path).json();
    } else if (format === "jsonc") {
      parsed = parseJsonc(await Bun.file(path).text());
    } else if (format === "toml") {
      parsed = Bun.TOML.parse(await Bun.file(path).text());
    } else {
      throw new Error(`unsupported config format: .${format}`);
    }
  } catch (error) {
    if (error instanceof Error) {
      throw new Error(`${path}: ${error.message}`, { cause: error });
    }
    throw error;
  }

  return validateForgeConfig(parsed, path);
}
