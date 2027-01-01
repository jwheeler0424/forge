import { expect, test } from "bun:test";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildTanStackStart } from "../../../src/plugins/tanstack-start-build.ts";

test("preloads a matched lazy route's shared static chunk but not the other lazy route", async () => {
  const root = await mkdtemp(join(import.meta.dir, ".native-route-static-preloads-test-"));
  try {
    await cp(join(import.meta.dir, "src"), join(root, "src"), { recursive: true });
    await rm(join(root, "src/server.ts"));
    await Bun.write(join(root, "package.json"), '{"type":"module"}');
    await Bun.write(
      join(root, "src/shared-heading.tsx"),
      'import "./shared.css"; export const Heading = ({ title }: { title: string }) => <h1 data-marker="forge-shared-heading">{title}</h1>;',
    );
    await Bun.write(join(root, "src/shared.css"), ".forge-shared { color: green; }");
    for (const route of ["reports", "exports"]) {
      await Bun.write(join(root, `src/routes/${route}.css`), `.forge-${route} { color: red; }`);
      await Bun.write(
        join(root, `src/routes/${route}.tsx`),
        `import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/${route}")({});`,
      );
      await Bun.write(
        join(root, `src/routes/${route}.lazy.tsx`),
        `import { createLazyFileRoute } from "@tanstack/react-router";
import { Heading } from "../shared-heading";
import "./${route}.css";
export const Route = createLazyFileRoute("/${route}")({ component: () => <Heading title="forge-lazy-${route}" /> });`,
      );
    }

    const { serverEntry } = await buildTanStackStart({ root, outdir: "dist" });
    const { default: handler } = await import(pathToFileURL(serverEntry).href);
    const origin = "http://localhost";
    const preloadUrls = async (path: string, pageMarker: string) => {
      const page = await handler.fetch(new Request(new URL(path, origin)), {
        responseLinkHeader: true,
      });
      expect(page.status).toBe(200);
      const html = await page.text();
      expect(html).toContain(pageMarker);
      const headers = page.headers.get("link") ?? "";
      return {
        scripts: [...headers.matchAll(/<([^>]+)>; rel=modulepreload/g)].map((match) => match[1]!),
        styles: [...headers.matchAll(/<([^>]+)>; rel=preload; as=style/g)].map(
          (match) => match[1]!,
        ),
        html,
      };
    };
    const home = await preloadUrls("/", "TanStack Start + Forge");
    for (const [route, sibling] of [
      ["reports", "exports"],
      ["exports", "reports"],
    ]) {
      const {
        scripts: links,
        styles,
        html,
      } = await preloadUrls(`/${route}`, `forge-lazy-${route}`);
      const routeScripts = await Promise.all(
        links
          .filter((url) => !home.scripts.includes(url))
          .map(async (url) => {
            const chunk = await handler.fetch(new Request(new URL(url, origin)));
            expect(chunk.status).toBe(200);
            return chunk.text();
          }),
      );
      expect(new Set(links).size).toBe(links.length);
      expect(routeScripts.some((source) => source.includes(`forge-lazy-${route}`))).toBe(true);
      expect(routeScripts.some((source) => source.includes("forge-shared-heading"))).toBe(true);
      expect(routeScripts.some((source) => source.includes(`forge-lazy-${sibling}`))).toBe(false);
      expect(new Set(styles).size).toBe(styles.length);
      const routeStyles = await Promise.all(
        styles
          .filter((url) => !home.styles.includes(url))
          .map(async (url) => {
            expect(html).toContain(`href="${url}"`);
            const response = await handler.fetch(new Request(new URL(url, origin)));
            expect(response.status).toBe(200);
            return response.text();
          }),
      );
      expect(routeStyles.some((source) => source.includes(`.forge-${route}`))).toBe(true);
      expect(routeStyles.some((source) => source.includes(".forge-shared"))).toBe(true);
      expect(routeStyles.some((source) => source.includes(`.forge-${sibling}`))).toBe(false);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
