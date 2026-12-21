import { describe, expect, test } from "bun:test";
import { resolve, dirname } from "node:path";

const markdownFiles = [
  "README.md",
  "docs/README.md",
  "docs/GETTING_STARTED.md",
  "docs/QUICKSTART.md",
  "docs/CLI.md",
  "docs/CONFIGURATION.md",
  "docs/HMR.md",
  "docs/TASKS.md",
  "docs/TOPOLOGY.md",
  "docs/PLUGIN_AUTHORING.md",
  "docs/FRAMEWORK_PARITY.md",
  "docs/RSC.md",
  "docs/MIGRATION.md",
  "docs/REFERENCE.md",
  "docs/PERFORMANCE.md",
  "docs/TROUBLESHOOTING.md",
  "docs/TESTING.md",
  "docs/TEST_COVERAGE.md",
  "docs/BENCHMARKS.md",
];

function stripFragment(url: string): string {
  return url.split("#", 1)[0] ?? url;
}

describe("Documentation integrity", () => {
  test("all local Markdown links resolve", async () => {
    for (const file of markdownFiles) {
      const absolute = resolve(file);
      const source = await Bun.file(absolute).text();
      const links = [...source.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)].map((match) => match[1] ?? "");

      for (const link of links) {
        if (!link || /^[a-z]+:/i.test(link) || link.startsWith("#") || link.startsWith("mailto:"))
          continue;
        const target = stripFragment(link);
        if (!target) continue;
        const resolved = resolve(dirname(absolute), target);
        expect(await Bun.file(resolved).exists(), `${file} -> ${link}`).toBe(true);
      }
    }
  });

  test("docs index includes the primary guide and reference pages", async () => {
    const index = await Bun.file("docs/README.md").text();
    for (const page of [
      "GETTING_STARTED.md",
      "QUICKSTART.md",
      "CLI.md",
      "CONFIGURATION.md",
      "ARCHITECTURE.md",
      "HMR.md",
      "TASKS.md",
      "TOPOLOGY.md",
      "PERFORMANCE.md",
      "FRAMEWORK_PARITY.md",
      "RSC.md",
      "PLUGIN_AUTHORING.md",
      "MIGRATION.md",
      "REFERENCE.md",
      "TESTING.md",
      "TROUBLESHOOTING.md",
    ]) {
      expect(index).toContain(page);
    }
  });

  test("README links to installation and documentation entry points", async () => {
    const readme = await Bun.file("README.md").text();
    expect(readme).toContain("bun add @designersimage/forge");
    expect(readme).toContain("bunx github:jwheeler0424/forge");
    expect(readme).toContain("docs/FRAMEWORK_PARITY.md");
  });
});
