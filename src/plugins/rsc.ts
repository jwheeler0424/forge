export type RscBoundary = "client" | "server" | "shared";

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
