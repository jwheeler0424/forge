import type { BoundaryDeclaration } from "./plugin-types.ts";

export class BoundaryViolationError extends Error {
  constructor(importer: string, target: string) {
    super(`Client/server boundary violation: ${importer} cannot import ${target}`);
    this.name = "BoundaryViolationError";
  }
}

function globToRegex(pattern: string): RegExp {
  const escaped = pattern
    .replace(/[.+^${}()|\\]/g, "\\$&")
    .replaceAll("*", ".*")
    .replaceAll("?", ".");
  return new RegExp(`^${escaped}$`);
}

function matchesPattern(path: string, pattern: string): boolean {
  return globToRegex(pattern).test(path);
}

export class BoundaryGuard {
  constructor(private readonly declaration: BoundaryDeclaration = {}) {}

  verifyImport(importer: string, target: string, targetDirective = ""): void {
    const importerClient = this.isClient(importer, "") || this.isClient(importer, targetDirective);
    const importerServer = this.isServer(importer, "") || this.isServer(importer, targetDirective);
    const targetClient = this.isClient(target, targetDirective);
    const targetServer = this.isServer(target, targetDirective);

    if ((importerClient && targetServer) || (importerServer && targetClient)) {
      throw new BoundaryViolationError(importer, target);
    }
  }

  verifyFiles(files: readonly string[]): void {
    for (const file of files) {
      if (this.isClient(file, "use server") && this.isServer(file, "use server")) {
        throw new BoundaryViolationError(file, file);
      }
    }
  }

  private isClient(path: string, directive: string): boolean {
    return (
      directive === "use client" ||
      (this.declaration.clientOnly ?? []).some((pattern) =>
        pattern === "use client" ? directive === "use client" : matchesPattern(path, pattern),
      )
    );
  }

  private isServer(path: string, directive: string): boolean {
    return (
      directive === "use server" ||
      (this.declaration.serverOnly ?? []).some((pattern) =>
        pattern === "use server" ? directive === "use server" : matchesPattern(path, pattern),
      )
    );
  }
}
