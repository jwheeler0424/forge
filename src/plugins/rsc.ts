export type RscBoundary = "client" | "server" | "shared";

export interface RscSourceAnalysis {
  boundary: RscBoundary;
  serverActions: string[];
  serverImports: string[];
  clientImports: string[];
}

export class RscPrimitive {
  verifyDirective(_path: string, code: string): RscBoundary {
    if (/['"]use client['"]/.test(code) || /['"]use client['"]/i.test(code)) return "client";
    if (/['"]use server['"]/.test(code) || /['"]use server['"]/i.test(code)) return "server";
    return "shared";
  }

  serializeFlight(record: unknown): string {
    return JSON.stringify(record);
  }

  async *streamFlight(record: unknown): AsyncGenerator<string> {
    const serialized = this.serializeFlight(record);
    const midpoint = Math.ceil(serialized.length / 2);
    yield serialized.slice(0, midpoint);
    yield serialized.slice(midpoint);
  }

  inspectSource(path: string, code: string): string {
    const directive = this.verifyDirective(path, code);
    if (directive === "server") {
      return '"use server"';
    }

    if (
      /from\s+["'][^"']*\.server(?:\.\w+)?["']/.test(code) ||
      /import[^;]*\.server\./.test(code)
    ) {
      return '"use server"';
    }

    return directive === "client" ? '"use client"' : '"shared"';
  }

  extractServerActions(code: string): string[] {
    const actions = new Set<string>();
    const patterns = [
      /export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g,
      /export\s+const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(/g,
    ];

    for (const pattern of patterns) {
      for (const match of code.matchAll(pattern)) {
        if (match[1]) actions.add(match[1]);
      }
    }

    return [...actions];
  }

  analyzeSource(path: string, code: string): RscSourceAnalysis {
    const serverImports = [
      ...code.matchAll(/(?:import|export)[^;\n]*?from\s+["']([^"']*\.server(?:\.\w+)*)["']/g),
    ]
      .map((match) => match[1])
      .filter((value): value is string => Boolean(value));
    const clientImports = [
      ...code.matchAll(/(?:import|export)[^;\n]*?from\s+["']([^"']*\.client(?:\.\w+)*)["']/g),
    ]
      .map((match) => match[1])
      .filter((value): value is string => Boolean(value));

    return {
      boundary: this.verifyDirective(path, code),
      serverActions: this.extractServerActions(code),
      serverImports,
      clientImports,
    };
  }

  boundaryDeclaration() {
    return {
      clientOnly: ["use client", "*.client.*"],
      serverOnly: ["use server", "*.server.*"],
      restartOnChange: [
        "*.server.*",
        "next.config.*",
        "app.config.*",
        "react-router.config.*",
        "waku.config.*",
      ],
      hotSwapSafe: ["*.tsx", "*.jsx", "src/routes/**", "app/**", "pages/**"],
    };
  }
}
